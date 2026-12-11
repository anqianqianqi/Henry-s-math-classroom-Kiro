import { describe, it, expect, vi } from 'vitest'
import { fetchSalesCounts } from '../storeServer'

function fakeService(opts: { rpc?: { data: any; error: any }; counts?: Record<string, number> }) {
  const eq = vi.fn((_col: string, id: string) => Promise.resolve({ count: opts.counts?.[id] ?? 0 }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  const rpc = vi.fn(() => Promise.resolve(opts.rpc ?? { data: null, error: { code: 'PGRST202' } }))
  return { client: { rpc, from } as any, rpc, from, select }
}

describe('fetchSalesCounts', () => {
  it('asks nothing for an empty list', async () => {
    const s = fakeService({})
    expect(await fetchSalesCounts(s.client, [])).toEqual({})
    expect(s.rpc).not.toHaveBeenCalled()
  })

  it('uses the database function when it exists', async () => {
    const s = fakeService({ rpc: { data: [{ item_id: 'a', sold: '3' }, { item_id: 'b', sold: 1 }], error: null } })
    expect(await fetchSalesCounts(s.client, ['a', 'b', 'c'])).toEqual({ a: 3, b: 1 })
    expect(s.rpc).toHaveBeenCalledWith('shop_item_sales_counts', { p_item_ids: ['a', 'b', 'c'] })
    expect(s.from).not.toHaveBeenCalled()
  })

  it('falls back to count-only requests before the migration has run', async () => {
    const s = fakeService({ counts: { a: 2, b: 0 } })
    expect(await fetchSalesCounts(s.client, ['a', 'b'])).toEqual({ a: 2, b: 0 })
    // head: true means no purchase rows are downloaded
    expect(s.select).toHaveBeenCalledWith('id', { count: 'exact', head: true })
  })
})
