import { describe, it, expect, vi } from 'vitest'
import { bankUsedForClass, publishBankProblem, PublishError } from '../challenges/publish'

function fakeClient(rpc: (name: string, args: any) => { data: any; error: any }) {
  return { rpc: vi.fn(async (name: string, args: any) => rpc(name, args)) } as any
}

describe('publishBankProblem', () => {
  it('publishes in one database call and returns the new id', async () => {
    const client = fakeClient(() => ({ data: 'new-id', error: null }))
    const id = await publishBankProblem(client, {
      bankId: 'b1', date: '2026-12-14', classIds: ['c1'], replacePrevious: true,
    })
    expect(id).toBe('new-id')
    expect(client.rpc).toHaveBeenCalledTimes(1)
    expect(client.rpc).toHaveBeenCalledWith('publish_bank_problem', {
      p_bank_id: 'b1', p_date: '2026-12-14', p_class_ids: ['c1'], p_student_ids: [], p_replace_previous: true,
    })
  })

  it('turns database errors into sentences for a person', async () => {
    const client = fakeClient(() => ({ data: null, error: { code: 'P0001', message: 'bank_item_not_found' } }))
    await expect(publishBankProblem(client, { bankId: 'b1', date: '2026-12-14' }))
      .rejects.toThrow(new PublishError('That problem is no longer in the bank.'))
  })

  it('does not fall back on an ordinary failure', async () => {
    const client = fakeClient(() => ({ data: null, error: { code: '42501', message: 'permission denied' } }))
    await expect(publishBankProblem(client, { bankId: 'b1', date: '2026-12-14' })).rejects.toThrow('permission denied')
  })
})

describe('bankUsedForClass', () => {
  it('collects the ids the function returns', async () => {
    const client = fakeClient(() => ({ data: ['a', 'b', 'a'], error: null }))
    expect([...(await bankUsedForClass(client, 'c1'))].sort()).toEqual(['a', 'b'])
  })

  it('treats an unexpected failure as nothing used rather than breaking the picker', async () => {
    const client = fakeClient(() => ({ data: null, error: { code: '500', message: 'boom' } }))
    expect((await bankUsedForClass(client, 'c1')).size).toBe(0)
  })
})
