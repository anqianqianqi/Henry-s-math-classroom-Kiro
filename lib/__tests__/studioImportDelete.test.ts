import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeSupabase, type FakeOptions } from './helpers/fakeSupabase'

const ORIGINAL_ENV = { ...process.env }
let fake: ReturnType<typeof fakeSupabase>
const ID = '44444444-4444-4444-8444-444444444444'

async function load(opts: FakeOptions = {}) {
  vi.resetModules()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  fake = fakeSupabase(opts)
  vi.doMock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => fake) }))
  return import('@/app/api/studio/import/route')
}

const del = (id: string, token = 'good-token') => new NextRequest(`http://localhost/api/studio/import?id=${id}`, {
  method: 'DELETE', headers: { authorization: `Bearer ${token}` },
})

afterEach(() => {
  process.env = { ...ORIGINAL_ENV }
  vi.doUnmock('@supabase/supabase-js')
})

describe('DELETE /api/studio/import', () => {
  it('removes a problem that came from the Studio', async () => {
    const { DELETE } = await load({ bankRows: [{ id: ID, henryproblem: { source_basename: 'Exponent 12' } }] })
    const res = await DELETE(del(ID))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ deleted: true, id: ID })
    const removal = fake.calls.find(c => c.table === 'challenge_bank' && c.op === 'delete')!
    expect(removal.filters).toContainEqual(['id', 'eq', ID])
  })

  it('refuses a problem typed on the site', async () => {
    const { DELETE } = await load({ bankRows: [{ id: ID, henryproblem: null }] })
    const res = await DELETE(del(ID))
    expect(res.status).toBe(403)
    expect(fake.calls.some(c => c.op === 'delete')).toBe(false)
  })

  it('treats a row that is already gone as done', async () => {
    const { DELETE } = await load({ bankRows: [] })
    const res = await DELETE(del(ID))
    expect(res.status).toBe(200)
    expect((await res.json()).alreadyGone).toBe(true)
  })

  it('needs a teacher and a valid id', async () => {
    const { DELETE } = await load({ roles: ['student'] })
    expect((await DELETE(del(ID))).status).toBe(403)
    const again = await load()
    expect((await again.DELETE(del('nope'))).status).toBe(400)
  })
})
