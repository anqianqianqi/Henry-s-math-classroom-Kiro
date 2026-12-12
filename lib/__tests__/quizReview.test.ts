import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import blueprintJson from '@/lib/quiz/blueprints.json'
import { reviewQuiz, suggestOrder, targetLevels, testForTemplate, trendSummary, type Blueprint, type ReviewItem } from '@/lib/quiz/review'
import { familiesOf, levelFor, normalizeTopics, problemText, reviewRecords } from '@/lib/quiz/reviewServer'

const blueprint = blueprintJson as unknown as Blueprint

const FAMS = ['alg', 'geo', 'alg', 'nt', 'cp', 'geo', 'alg', 'cp', 'geo', 'alg', 'nt', 'geo', 'cp', 'alg', 'geo', 'nt', 'alg', 'cp', 'geo', 'alg', 'geo', 'cp', 'alg', 'nt', 'geo']
const good = (): ReviewItem[] => {
  const levels = targetLevels(blueprint.tests.AMC10, 25)
  return FAMS.map((f, i) => ({ key: `p${i}`, name: `P${i}`, level: levels[i], families: [f] }))
}

describe('blueprints', () => {
  it('cover every position and can add up to the test length', () => {
    for (const [id, spec] of Object.entries(blueprint.tests)) {
      let next = 1
      for (const [first, last] of spec.levels) { expect(first, id).toBe(next); next = last + 1 }
      expect(next).toBe(spec.count + 1)
      const lo = Object.values(spec.ranges).reduce((s, r) => s + r[0], 0)
      const hi = Object.values(spec.ranges).reduce((s, r) => s + r[1], 0)
      expect(lo <= spec.count && hi >= spec.count, id).toBe(true)
    }
  })
  it('match the seeded templates', () => {
    expect(testForTemplate({ name: 'AMC 8', problemCount: 25 })).toBe('AMC8')
    expect(testForTemplate({ name: 'AMC 10/12', problemCount: 25 })).toBe('AMC10')
    expect(testForTemplate({ name: 'AIME-style', badge: 'AIME', problemCount: 15 })).toBe('AIME')
  })
})

describe('reviewQuiz', () => {
  it('passes a quiz that follows the blueprint', () => {
    expect(reviewQuiz({ blueprint, test: 'AMC10', items: good() }).issues).toBe(0)
  })
  it('flags a hard problem early, suggests moving it and an easier swap', () => {
    const items = good()
    items[1] = { ...items[1], level: 5 }
    const library = [{ key: 'easy', name: 'Easy', level: 1, families: ['geo'] }]
    const r = reviewQuiz({ blueprint, test: 'AMC10', items, library })
    expect(r.order.changed).toBe(true)
    expect(r.order.suggested.indexOf('p1')).toBeGreaterThan(20)
    expect(r.ease[0].hardest.key).toBe('p1')
    expect(r.ease[0].swaps.map((c: ReviewItem) => c.key)).toEqual(['easy'])
  })
  it('reports a missing topic with ideas from outside the quiz', () => {
    const items = good().map(x => ({ ...x, families: x.families[0] === 'nt' ? ['alg'] : x.families }))
    const r = reviewQuiz({ blueprint, test: 'AMC10', items, library: [{ key: 'nt', name: 'Divisors', level: 3, families: ['nt'] }] })
    const nt = r.topics.find((x: any) => x.family === 'nt')
    expect(nt.status).toBe('missing')
    expect(nt.ideas.map((c: ReviewItem) => c.key)).toEqual(['nt'])
  })
  it('spreads topics when ordering equal levels', () => {
    const flat = ['geo', 'geo', 'geo', 'alg'].map((f, i) => ({ key: `q${i}`, level: 2, families: [f] }))
    expect(suggestOrder(flat, [2, 2, 2, 2])).toEqual(['q0', 'q1', 'q3', 'q2'])
  })
})

describe('trendSummary', () => {
  it('compares the last 3 years with the last 10', () => {
    const papers = [
      { test: 'AMC10', year: 2026, paper: 'A', counts: { alg: 10, geo: 5, nt: 5, cp: 5 } },
      { test: 'AMC10', year: 2020, paper: 'A', counts: { alg: 5, geo: 10, nt: 5, cp: 5 } },
    ]
    const t = trendSummary({ blueprint, test: 'AMC10', papers })
    const alg = t.families.find((f: any) => f.family === 'alg')
    expect([alg.short, alg.long, alg.trend]).toEqual([10, 7.5, 'up'])
  })
})

describe('reviewServer helpers', () => {
  it('levels contest problems by test and number', () => {
    expect(levelFor('AMC10', 14)).toBe(3)
    expect(levelFor('AHSME', 25)).toBe(5)
    expect(levelFor('AIME', 12)).toBe(6)
    expect(levelFor('USAMO', 1)).toBeNull()
  })
  it('keeps only known topics and maps them to families', () => {
    expect(normalizeTopics(['circles', 'Nonsense', 'Counting'])).toEqual(['Circles', 'Counting'])
    expect(familiesOf(['Circles', 'Counting', 'Triangles'])).toEqual(['geo', 'cp'])
    expect(problemText({ problem: { english: '  How   many? ' } })).toBe('How many?')
  })
})

describe('reviewRecords', () => {
  function fakeDb(review: any[] | null) {
    const upserts: any[] = []
    const bank = [
      { id: 'b1', title: 'Plain', updated_at: 't1', henryproblem: { problem: { english: 'Count the ways.' } } },
      { id: 'b2', title: '2019 AMC 10A #14', updated_at: 't1', henryproblem: { problem: { english: 'x', contest: { test: 'AMC10', number: 14, topics: ['Circles'] } } } },
    ]
    const table = (name: string) => {
      const q: any = {
        select: () => q, in: () => Promise.resolve({ data: bank }), limit: () => Promise.resolve(
          review ? { data: review, error: null } : { data: null, error: { code: '42P01', message: 'relation "challenge_review" does not exist' } }),
        upsert: (rows: any[]) => { upserts.push(...rows); return Promise.resolve({ error: null }) },
      }
      return name === 'challenge_bank' || name === 'challenge_review' ? q : q
    }
    return { db: { from: table } as any, upserts }
  }

  it('rates contest problems without the model and estimates the rest once', async () => {
    const { db, upserts } = fakeDb([])
    const estimate = vi.fn(async () => ({ topics: ['Counting'], level: 2 }))
    const r = await reviewRecords(db, ['b1', 'b2'], estimate)
    expect(estimate).toHaveBeenCalledTimes(1)
    expect(r.records.map(x => [x.bankId, x.level, x.source, x.families])).toEqual([['b1', 2, 'estimate', ['cp']], ['b2', 3, 'contest', ['geo']]])
    expect(upserts).toHaveLength(2)
  })
  it('keeps the teacher level and still works before the migration', async () => {
    const kept = await reviewRecords(fakeDb([{ bank_id: 'b1', topics: ['Counting'], level: 5, source: 'henry', revision: 'old' }]).db, ['b1'], vi.fn())
    expect(kept.records[0]).toMatchObject({ level: 5, source: 'henry' })
    const noTable = await reviewRecords(fakeDb(null).db, ['b1'], async () => ({ topics: ['Counting'], level: 2 }))
    expect(noTable.saved).toBe(false)
    expect(noTable.records[0].level).toBe(2)
  })
})
