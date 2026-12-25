import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeOptions } from './helpers/fakeSupabase'
import { noteLangs } from '@/lib/classNotes/shared'
import { loadClassNotes } from '@/lib/classNotes/load'

const ORIGINAL_ENV = { ...process.env }
const C1 = '11111111-1111-4111-8111-111111111111'
const S1 = '22222222-2222-4222-8222-222222222222'
const S2 = '33333333-3333-4333-8333-333333333333'
const N1 = '44444444-4444-4444-8444-444444444444'
const PDF = Buffer.from('%PDF-1.7 a note').toString('base64')
const SESSION = { id: S1, class_id: C1, occurrence_date: '2026-12-18' }
const NOTE = {
  id: N1, occurrence_id: S1, title: 'Congruent triangles', description: '全等三角形',
  file_url: `/api/class-notes/${N1}?langs=en`, file_size: 9, is_available: true,
}
const SEND = { sessionId: S1, lang: 'en', titleEn: 'Congruent triangles', titleZh: '全等三角形', pdf: PDF }

let fake: ReturnType<typeof fakeSupabase>
async function route(opts: FakeOptions = {}) {
  vi.resetModules()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  fake = fakeSupabase(opts)
  vi.doMock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => fake) }))
  return import('@/app/api/studio/class-notes/route')
}
const post = (body: unknown) => new NextRequest('http://localhost/api/studio/class-notes', {
  method: 'POST', headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const wrote = (op: string) => fake.calls.filter(c => c.table === 'session_materials' && c.op === op)

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
  vi.doUnmock('@supabase/supabase-js')
})

describe('the Studio shares a class note', () => {
  it('requires a teacher', async () => {
    const { POST } = await route({ roles: ['student'], rows: { class_occurrences: [SESSION] } })
    expect((await POST(post(SEND))).status).toBe(403)
    expect(fake.uploads).toHaveLength(0)
  })

  it('puts a new note on the session with both titles', async () => {
    const { POST } = await route({ rows: { class_occurrences: [SESSION] } })
    const res = await POST(post(SEND))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ classId: C1, langs: ['en'] })
    expect(fake.uploads[0]).toMatchObject({ bucket: 'session-materials', path: `${C1}/${S1}/class-note-${body.noteId}-en.pdf` })
    expect(wrote('insert')[0].payload).toMatchObject({
      id: body.noteId, occurrence_id: S1, class_id: C1, material_type: 'note', title: 'Congruent triangles', description: '全等三角形',
      file_url: `/api/class-notes/${body.noteId}?langs=en`, uploaded_by: 'teacher-1',
    })
  })

  it('adds the second language to the same note, so the class is told once', async () => {
    const { POST } = await route({ rows: { class_occurrences: [SESSION], session_materials: [NOTE] } })
    const body = await (await POST(post({ ...SEND, lang: 'zh', noteId: N1 }))).json()
    expect(body).toMatchObject({ noteId: N1, langs: ['en', 'zh'] })
    expect(wrote('insert')).toHaveLength(0)
    expect(wrote('update')[0].payload.file_url).toBe(`/api/class-notes/${N1}?langs=en,zh`)
  })

  it('drops a language that is no longer shared', async () => {
    const both = { ...NOTE, file_url: `/api/class-notes/${N1}?langs=en,zh` }
    const { POST } = await route({ rows: { class_occurrences: [SESSION], session_materials: [both] } })
    const body = await (await POST(post({ ...SEND, noteId: N1, langs: ['en'] }))).json()
    expect(body.langs).toEqual(['en'])
  })

  it('moves a note to another session and takes it off the first', async () => {
    const { POST } = await route({ rows: { class_occurrences: [{ ...SESSION, id: S2 }], session_materials: [NOTE] } })
    const body = await (await POST(post({ ...SEND, sessionId: S2, noteId: N1 }))).json()
    expect(body.noteId).not.toBe(N1)
    expect(wrote('insert')).toHaveLength(1)
    expect(wrote('delete')[0].filters).toContainEqual(['id', 'eq', N1])
  })

  it('refuses what is not a note, with a sentence', async () => {
    const { POST } = await route({ rows: { class_occurrences: [SESSION] } })
    for (const bad of [{ ...SEND, sessionId: 'x' }, { ...SEND, lang: 'fr' }, { ...SEND, pdf: 'aGVsbG8=' }, { ...SEND, titleEn: '', titleZh: '' }]) {
      const res = await POST(post(bad))
      expect(res.status).toBe(400)
      expect(typeof (await res.json()).error).toBe('string')
    }
    expect(fake.uploads).toHaveLength(0)
  })

  it('takes a note off the website with its files', async () => {
    const { DELETE } = await route({ rows: { class_occurrences: [SESSION], session_materials: [NOTE] } })
    const req = new NextRequest(`http://localhost/api/studio/class-notes?id=${N1}`, { method: 'DELETE', headers: { authorization: 'Bearer good-token' } })
    expect(await (await DELETE(req)).json()).toMatchObject({ removed: true })
    expect(fake.removed).toEqual([`${C1}/${S1}/class-note-${N1}-en.pdf`, `${C1}/${S1}/class-note-${N1}-zh.pdf`])
    expect(wrote('delete')).toHaveLength(1)
  })
})

describe('students read a class note', () => {
  const files = async () => {
    const f = fakeSupabase({ rows: { class_occurrences: [SESSION], session_materials: [NOTE] } })
    await f.storage.from('session-materials').upload(`${C1}/${S1}/class-note-${N1}-en.pdf`, Buffer.from('%PDF-'), {})
    return f as any
  }
  const read = async (opts: FakeOptions, lang: string | null) => {
    const { readNotePdf } = await import('@/lib/classNotes/server')
    return readNotePdf(fakeSupabase(opts) as any, await files(), 'u1', N1, lang)
  }

  it('opens for a student of the class, falling back to a language the note has', async () => {
    const note = await read({ roles: [], rows: { class_members: [{ id: 'm1' }] } }, 'zh')
    expect(note?.name).toBe('2026-12-18 Congruent triangles.pdf')
    expect(note?.bytes.byteLength).toBe(5)
  })
  it('opens for a teacher', async () => {
    expect(await read({ roles: ['teacher'] }, 'en')).not.toBeNull()
  })
  it('stays closed to a student of another class', async () => {
    expect(await read({ roles: ['student'] }, 'en')).toBeNull()
  })
})

describe('the class page', () => {
  it('lists shared notes newest first and leaves other materials out', async () => {
    const f = fakeSupabase({ rows: { session_materials: [
      NOTE,
      { ...NOTE, id: 'n2', occurrence_id: S2, description: null, file_url: `/api/class-notes/${N1}?langs=en,zh` },
      { ...NOTE, id: 'n3', file_url: 'https://example.com/handout.pdf' },
    ] } }) as any
    const notes = await loadClassNotes(f, [SESSION, { id: S2, occurrence_date: '2026-12-20' }])
    expect(notes.map(n => [n.id, n.date, n.titleZh, n.langs])).toEqual([
      ['n2', '2026-12-20', 'Congruent triangles', ['en', 'zh']],
      [N1, '2026-12-18', '全等三角形', ['en']],
    ])
  })
  it('reads languages only from a class note link', () => {
    expect(noteLangs(`/api/class-notes/${N1}?langs=zh,en`)).toEqual(['en', 'zh'])
    expect(noteLangs('https://pan.baidu.com/s/abc?langs=en')).toEqual([])
    expect(noteLangs(null)).toEqual([])
  })
})
