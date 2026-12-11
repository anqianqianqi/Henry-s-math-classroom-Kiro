import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeOptions } from './helpers/fakeSupabase'

const ORIGINAL_ENV = { ...process.env }
let fake: ReturnType<typeof fakeSupabase>

async function load(opts: FakeOptions = {}) {
  vi.resetModules()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  fake = fakeSupabase(opts)
  vi.doMock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => fake) }))
  return import('@/app/api/studio/classes/route')
}

function get(token: string | null = 'good-token') {
  const headers: Record<string, string> = {}
  if (token) headers.authorization = `Bearer ${token}`
  return new NextRequest('http://localhost/api/studio/classes', { method: 'GET', headers })
}

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
  vi.doUnmock('@supabase/supabase-js')
})

describe('GET /api/studio/classes', () => {
  it('requires a teacher', async () => {
    const { GET } = await load({ roles: ['student'] })
    expect((await GET(get())).status).toBe(403)
    expect((await GET(get(null))).status).toBe(401)
  })

  it('lists active classes with their upcoming sessions, capped per class', async () => {
    const sessions = Array.from({ length: 10 }, (_, i) => ({
      id: `s${i}`, class_id: 'c1', occurrence_date: `2026-12-${String(12 + i).padStart(2, '0')}`,
      start_time: '19:00:00', end_time: '20:00:00', session_number: i + 1, status: 'upcoming',
    }))
    const { GET } = await load({
      rows: {
        classes: [{ id: 'c1', name: '高中數學', location: null }, { id: 'c2', name: 'Geometry', location: 'Zoom' }],
        class_occurrences: sessions,
      },
    })

    const res = await GET(get())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.classes.map((c: any) => c.id)).toEqual(['c1', 'c2'])
    expect(body.classes[0].sessions).toHaveLength(8)
    expect(body.classes[0].sessions[0]).toEqual({
      id: 's0', date: '2026-12-12', start: '19:00:00', end: '20:00:00', number: 1, status: 'upcoming',
    })
    expect(body.classes[1]).toEqual({ id: 'c2', name: 'Geometry', location: 'Zoom', sessions: [] })
    const active = fake.calls.find(c => c.table === 'classes')!
    expect(active.filters).toContainEqual(['is_active', 'eq', true])
  })
})
