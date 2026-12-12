import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeOptions } from './helpers/fakeSupabase'
import { weekStart } from '@/lib/studio/hub'

const ORIGINAL_ENV = { ...process.env }
let fake: ReturnType<typeof fakeSupabase>

const C1 = '11111111-1111-4111-8111-111111111111'
const S1 = '22222222-2222-4222-8222-222222222222'
const SER = '33333333-3333-4333-8333-333333333333'

async function load<T>(path: string, opts: FakeOptions = {}): Promise<T> {
  vi.resetModules()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  fake = fakeSupabase(opts)
  vi.doMock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => fake) }))
  return import(path) as Promise<T>
}

const week = (q = '') => new NextRequest(`http://localhost/api/studio/week${q}`, { headers: { authorization: 'Bearer good-token' } })
const post = (body: unknown) => new NextRequest('http://localhost/api/studio/classes', {
  method: 'POST', headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' }, body: JSON.stringify(body),
})

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
  vi.doUnmock('@supabase/supabase-js')
})

const ROWS = {
  classes: [{ id: C1, name: 'Algebra 1', location: null, timezone: 'America/New_York', meeting_mode: 'remote', meeting_url: 'https://zoom.us/j/1' }],
  class_occurrences: [
    { id: S1, class_id: C1, occurrence_date: '2026-12-14', start_time: '16:00:00', end_time: '17:00:00', session_number: 3, status: 'upcoming', topic: null, series_id: SER, meeting_mode: 'in_person' },
    { id: 's2', class_id: C1, occurrence_date: '2026-12-16', start_time: '16:00:00', end_time: '17:00:00', session_number: 4, status: 'upcoming', topic: 'Review', series_id: null, meeting_mode: null },
  ],
  class_schedule_series: [{ id: SER, class_id: C1, weekday: 1, start_time: '16:00:00', end_time: '17:00:00', effective_from: '2026-09-01', effective_until: null }],
  class_members: [{ class_id: C1, roles: { name: 'student' } }, { class_id: C1, roles: { name: 'student' } }, { class_id: C1, roles: { name: 'teacher' } }],
  daily_challenges: [{ id: 'ch1', title: 'Exponent 12', challenge_date: '2026-12-14' }],
  challenge_assignments: [{ challenge_id: 'ch1', class_id: C1 }],
}

describe('weekStart', () => {
  it('finds the Monday of the week', () => {
    expect(weekStart('2026-12-11')).toBe('2026-12-07') // Friday
    expect(weekStart('2026-12-13')).toBe('2026-12-07') // Sunday
    expect(weekStart('2026-12-14')).toBe('2026-12-14') // Monday
  })
})

describe('GET /api/studio/week', () => {
  it('requires a teacher', async () => {
    const { GET } = await load<any>('@/app/api/studio/week/route', { roles: ['student'] })
    expect((await GET(week())).status).toBe(403)
  })

  it('returns classes, weekly times and the week\'s sessions with their problems', async () => {
    const { GET } = await load<any>('@/app/api/studio/week/route', { rows: ROWS })
    const res = await GET(week('?start=2026-12-16'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.start).toBe('2026-12-14')
    expect(body.end).toBe('2026-12-20')
    expect(body.meetingModeReady).toBe(true)
    expect(body.classes[0]).toMatchObject({
      id: C1, mode: 'remote', meetingUrl: 'https://zoom.us/j/1', students: 2,
      series: [{ id: SER, weekday: 1, start: '16:00', end: '17:00', from: '2026-09-01', until: null }],
    })
    expect(body.sessions[0]).toMatchObject({ id: S1, mode: 'in_person', modeOverride: true, inSeries: true, problems: [{ id: 'ch1', title: 'Exponent 12' }] })
    expect(body.sessions[1]).toMatchObject({ mode: 'remote', modeOverride: false, inSeries: false, problems: [], topic: 'Review' })
    const sessions = fake.calls.find(c => c.table === 'class_occurrences')!
    expect(sessions.filters).toContainEqual(['occurrence_date', 'gte', '2026-12-14'])
    expect(sessions.filters).toContainEqual(['occurrence_date', 'lte', '2026-12-20'])
  })

  it('still works before the meeting-mode migration has run', async () => {
    const { GET } = await load<any>('@/app/api/studio/week/route', { rows: ROWS, missingColumns: ['meeting_mode'] })
    const body = await (await GET(week('?start=2026-12-14'))).json()
    expect(body.meetingModeReady).toBe(false)
    expect(body.classes).toHaveLength(1)
    expect(body.sessions).toHaveLength(2)
  })

  it('refuses a malformed start', async () => {
    const { GET } = await load<any>('@/app/api/studio/week/route', { rows: ROWS })
    expect((await GET(week('?start=next-week'))).status).toBe(400)
  })
})

describe('POST /api/studio/classes', () => {
  it('creates a class with its mode, and makes the caller its teacher', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { roles: [{ id: 'role-teacher' }] } })
    const res = await POST(post({ action: 'create', name: '  Geometry ', mode: 'remote', meetingUrl: 'https://zoom.us/j/9' }))
    expect(res.status).toBe(200)
    const insert = fake.calls.find(c => c.table === 'classes' && c.op === 'insert')!
    expect(insert.payload).toMatchObject({ name: 'Geometry', meeting_mode: 'remote', meeting_url: 'https://zoom.us/j/9', created_by: 'teacher-1', is_active: true })
    const role = fake.calls.find(c => c.table === 'user_roles' && c.op === 'insert')!
    expect(role.payload).toMatchObject({ user_id: 'teacher-1', role_id: 'role-teacher' })
  })

  it('says what to run when the mode columns are missing', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS, missingColumns: ['meeting_mode'] })
    const res = await POST(post({ action: 'update', classId: C1, mode: 'in_person' }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/20261214_class_meeting_mode/)
  })

  it('switches one session to in person without touching its time', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    const res = await POST(post({ action: 'update-session', sessionId: S1, mode: 'in_person' }))
    expect(res.status).toBe(200)
    const update = fake.calls.find(c => c.table === 'class_occurrences' && c.op === 'update')!
    expect(update.payload).toMatchObject({ meeting_mode: 'in_person' })
    expect(update.payload).not.toHaveProperty('series_id')
  })

  it('adds a weekly time and generates sessions from it', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    const res = await POST(post({ action: 'add-weekly', classId: C1, weekday: 3, start: '18:00', end: '19:30' }))
    expect(res.status).toBe(200)
    const series = fake.calls.find(c => c.table === 'class_schedule_series' && c.op === 'insert')!
    expect(series.payload).toMatchObject({ class_id: C1, weekday: 3, start_time: '18:00:00', end_time: '19:30:00', timezone: 'America/New_York' })
  })

  it('posts a recording link on a session once', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    const res = await POST(post({ action: 'add-recording', sessionId: S1, url: 'https://pan.baidu.com/s/abc?pwd=1234', title: 'Algebra 1 - Class 3' }))
    expect(res.status).toBe(200)
    const insert = fake.calls.find(c => c.table === 'session_materials' && c.op === 'insert')!
    expect(insert.payload).toMatchObject({ occurrence_id: S1, class_id: C1, material_type: 'recording', file_url: 'https://pan.baidu.com/s/abc?pwd=1234', title: 'Algebra 1 - Class 3', uploaded_by: 'teacher-1' })

    const again = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, session_materials: [{ id: 'm1' }] } })
    const body = await (await again.POST(post({ action: 'add-recording', sessionId: S1, url: 'https://pan.baidu.com/s/abc?pwd=1234' }))).json()
    expect(body.alreadyPosted).toBe(true)
    expect(fake.calls.some(c => c.table === 'session_materials' && c.op === 'insert')).toBe(false)
  })

  it('refuses bad input with a sentence', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    for (const body of [
      { action: 'create', name: '' },
      { action: 'update', classId: 'nope', name: 'x' },
      { action: 'add-weekly', classId: C1, weekday: 9, start: '18:00', end: '19:00' },
      { action: 'add-session', classId: C1, date: '2026-12-20', start: '19:00', end: '18:00' },
      { action: 'update', classId: C1, mode: 'hybrid' },
      { action: 'add-recording', sessionId: S1, url: '' },
      { action: 'explode' },
    ]) {
      const res = await POST(post(body))
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(typeof (await res.json()).error).toBe('string')
    }
  })
})

describe('class students from the Studio', () => {
  const U1 = '44444444-4444-4444-8444-444444444444'
  const STUDENT_ROLE = '55555555-5555-4555-8555-555555555555'

  it('lists the class\'s students, not its teachers, by name', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, class_members: [
      { user_id: 'u2', roles: { name: 'student' }, profiles: { full_name: 'Zoe', email: 'z@x.com' } },
      { user_id: 'u1', roles: { name: 'student' }, profiles: { full_name: 'Amy', email: 'a@x.com' } },
      { user_id: 't1', roles: { name: 'teacher' }, profiles: { full_name: 'Henry', email: 'h@x.com' } },
    ] } })
    const body = await (await POST(post({ action: 'roster', classId: C1 }))).json()
    expect(body.students).toEqual([{ id: 'u1', name: 'Amy', email: 'a@x.com' }, { id: 'u2', name: 'Zoe', email: 'z@x.com' }])
  })

  it('finds accounts by name or email, ignoring filter characters', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, profiles: [{ id: U1, full_name: 'Amy Li', email: 'amy@x.com' }] } })
    const body = await (await POST(post({ action: 'find-people', query: 'am,y)' }))).json()
    expect(body.people).toEqual([{ id: U1, name: 'Amy Li', email: 'amy@x.com' }])
    const or = fake.calls.find(c => c.table === 'profiles')!.filters.find(f => f[1] === 'or')!
    expect(or[2]).toBe('full_name.ilike.%am y%,email.ilike.%am y%')

    const short = await (await POST(post({ action: 'find-people', query: 'a' }))).json()
    expect(short.people).toEqual([])
  })

  it('adds a student once', async () => {
    const rows = { ...ROWS, class_members: [], profiles: [{ id: U1 }], roles: [{ id: STUDENT_ROLE }] }
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows })
    expect((await POST(post({ action: 'add-student', classId: C1, userId: U1 }))).status).toBe(200)
    const insert = fake.calls.find(c => c.table === 'class_members' && c.op === 'insert')!
    expect(insert.payload).toEqual({ class_id: C1, user_id: U1, role_id: STUDENT_ROLE })

    const again = await load<any>('@/app/api/studio/classes/route', { rows: { ...rows, class_members: [{ id: 'm1' }] } })
    const body = await (await again.POST(post({ action: 'add-student', classId: C1, userId: U1 }))).json()
    expect(body.alreadyIn).toBe(true)
    expect(fake.calls.some(c => c.table === 'class_members' && c.op === 'insert')).toBe(false)
  })

  it('removes only the student membership', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, roles: [{ id: STUDENT_ROLE }] } })
    expect((await POST(post({ action: 'remove-student', classId: C1, userId: U1 }))).status).toBe(200)
    const del = fake.calls.find(c => c.table === 'class_members' && c.op === 'delete')!
    expect(del.filters).toEqual([['class_id', 'eq', C1], ['user_id', 'eq', U1], ['role_id', 'eq', STUDENT_ROLE]])
  })

  it('refuses a bad account id', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    expect((await POST(post({ action: 'add-student', classId: C1, userId: 'nope' }))).status).toBe(400)
  })
})

describe('one class in full for the Studio class page', () => {
  it('returns the class, students, times, sessions with problems and recordings', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: {
      ...ROWS,
      class_members: [{ user_id: 'u1', roles: { name: 'student' }, profiles: { full_name: 'Amy', email: 'a@x.com' } }],
      session_materials: [{ occurrence_id: S1, file_url: 'https://pan.baidu.com/s/abc' }],
    } })
    const res = await POST(post({ action: 'detail', classId: C1 }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.class).toMatchObject({ id: C1, name: 'Algebra 1', mode: 'remote', meetingUrl: 'https://zoom.us/j/1', students: 1 })
    expect(body.class.series).toEqual([{ id: SER, weekday: 1, start: '16:00', end: '17:00', from: '2026-09-01', until: null }])
    expect(body.students).toEqual([{ id: 'u1', name: 'Amy', email: 'a@x.com' }])
    const first = body.upcoming.find((x: any) => x.id === S1)
    expect(first).toMatchObject({ date: '2026-12-14', mode: 'in_person', modeOverride: true, recording: 'https://pan.baidu.com/s/abc', problems: [{ id: 'ch1', title: 'Exponent 12' }] })
    const past = fake.calls.find(c => c.table === 'class_occurrences' && c.filters.some(f => f[1] === 'lt'))!
    expect(past.filters).toContainEqual(['class_id', 'eq', C1])
  })

  it('reads a long-running class\'s problems in small batches', async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ challenge_id: `ch${i}`, class_id: C1 }))
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, challenge_assignments: many } })
    expect((await POST(post({ action: 'detail', classId: C1 }))).status).toBe(200)
    const reads = fake.calls.filter(c => c.table === 'daily_challenges')
    expect(reads.map(r => (r.filters.find(f => f[0] === 'id')![2] as string[]).length)).toEqual([100, 100, 50])
  })

  it('says what went wrong when the database refuses', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS, failures: { class_schedule_series: { select: 'permission denied' } } })
    const res = await POST(post({ action: 'detail', classId: C1 }))
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('permission denied')
  })

  it('says when the class is gone', async () => {
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: { ...ROWS, classes: [] } })
    expect((await POST(post({ action: 'detail', classId: C1 }))).status).toBe(404)
  })
})

describe('the hub acts with the service role for a signed-in teacher', () => {
  it('posts a recording through the service client when the site has one', async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
    const { POST } = await load<any>('@/app/api/studio/classes/route', { rows: ROWS })
    const { createClient } = await import('@supabase/supabase-js') as any
    expect((await POST(post({ action: 'add-recording', sessionId: S1, url: 'https://pan.baidu.com/s/abc' }))).status).toBe(200)
    expect(createClient.mock.calls.some((c: any[]) => c[1] === 'service-key')).toBe(true)
  })
})

