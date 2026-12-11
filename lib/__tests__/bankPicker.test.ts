import { describe, expect, it } from 'vitest'
import { matchesSearch, usedDatesByBank, type BankItem } from '@/components/challenges/BankPicker'

const item = (over: Partial<BankItem> = {}): BankItem => ({
  id: 'b1', title: 'Exponent 12', description: 'Simplify 2^3 · 2^4', tag_ids: ['t1'], image_url: null, source: 'Exponent 12', ...over,
})

describe('matchesSearch', () => {
  it('matches title, description and tag names, ignoring case', () => {
    const tags = { t1: 'Algebra' }
    expect(matchesSearch(item(), '', tags)).toBe(true)
    expect(matchesSearch(item(), 'exponent', tags)).toBe(true)
    expect(matchesSearch(item(), '2^4', tags)).toBe(true)
    expect(matchesSearch(item(), 'ALGEB', tags)).toBe(true)
    expect(matchesSearch(item(), 'geometry', tags)).toBe(false)
  })
})

describe('usedDatesByBank', () => {
  it('groups visible dates per bank problem, newest first, once each', () => {
    const used = usedDatesByBank([
      { daily_challenges: { source_bank_id: 'b1', challenge_date: '2026-11-02', is_hidden: false } },
      { daily_challenges: [{ source_bank_id: 'b1', challenge_date: '2026-12-01', is_hidden: false }] },
      { daily_challenges: { source_bank_id: 'b1', challenge_date: '2026-12-01', is_hidden: false } },
      { daily_challenges: { source_bank_id: 'b2', challenge_date: '2026-12-03', is_hidden: true } },
      { daily_challenges: { source_bank_id: null, challenge_date: '2026-12-04', is_hidden: false } },
      { daily_challenges: null },
    ])
    expect(used.get('b1')).toEqual(['2026-12-01', '2026-11-02'])
    expect(used.has('b2')).toBe(false)
    expect(used.size).toBe(1)
  })
})
