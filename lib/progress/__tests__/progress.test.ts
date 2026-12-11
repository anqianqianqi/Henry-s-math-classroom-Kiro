import { describe, it, expect } from 'vitest'
import { buildClassRows, buildProgress, masteryOf, weekStartOf, TREND_WEEKS } from '../progress'

const today = '2026-12-11' // a Friday; the week starts Sunday 2026-12-06
const p = (id: string, date: string, tags: string[] = ['alg'], max: number | null = 10) =>
  ({ id, title: id, challenge_date: date, maxPoints: max, tagIds: tags })
const names = { alg: 'Algebra', geo: 'Geometry' }

describe('weekStartOf', () => {
  it('is the Sunday of the week', () => {
    expect(weekStartOf('2026-12-11')).toBe('2026-12-06')
    expect(weekStartOf('2026-12-06')).toBe('2026-12-06')
  })
})

describe('masteryOf', () => {
  it('reads the levels', () => {
    expect(masteryOf(0, 0, null)).toBe('new')
    expect(masteryOf(2, 0, null)).toBe('practising')
    expect(masteryOf(3, 3, 50)).toBe('practising')
    expect(masteryOf(3, 3, 70)).toBe('gettingThere')
    expect(masteryOf(2, 2, 95)).toBe('gettingThere')
    expect(masteryOf(3, 3, 90)).toBe('secure')
  })
})

describe('buildProgress', () => {
  const problems = [
    p('a', '2026-12-07'), p('b', '2026-12-09', ['alg', 'geo']), p('c', '2026-12-11', ['geo']),
    p('old', '2026-11-02'), p('future', '2026-12-14'),
  ]
  const marks = { a: 10, b: 4, old: 8 }
  const out = buildProgress(problems, marks, names, today)

  it('counts the week and all time, ignoring the future', () => {
    expect(out.week).toEqual({ set: 3, handedIn: 2, fullMarks: 1 })
    expect(out.totals).toEqual({ set: 4, handedIn: 3, avgPct: Math.round((100 + 40 + 80) / 3) })
  })

  it('has one trend point per week, oldest first, with gaps for unmarked weeks', () => {
    expect(out.trend).toHaveLength(TREND_WEEKS)
    expect(out.trend.at(-1)).toMatchObject({ weekStart: '2026-12-06', set: 3, handedIn: 2, avgPct: 70 })
    expect(out.trend.at(-2)).toMatchObject({ set: 0, avgPct: null })
    expect(out.trend.find(w => w.weekStart === '2026-11-01')).toMatchObject({ set: 1, avgPct: 80 })
  })

  it('levels topics, weakest first', () => {
    expect(out.topics.map(tp => [tp.name, tp.mastery, tp.avgPct])).toEqual([
      ['Geometry', 'practising', 40],
      ['Algebra', 'gettingThere', 73],
    ])
  })

  it('lists part-marked work to fix, newest first', () => {
    expect(out.toFix.map(f => [f.id, f.points, f.maxPoints])).toEqual([['b', 4, 10], ['old', 8, 10]])
  })

  it('skips tags with no name', () => {
    const r = buildProgress([p('x', today, ['ghost'])], { x: 10 }, names, today)
    expect(r.topics).toEqual([])
  })
})

describe('buildClassRows', () => {
  it('puts the students who missed the most first', () => {
    const problems = [p('a', '2026-12-07'), p('b', '2026-12-09')]
    const rows = buildClassRows(
      [{ id: 's1', name: 'Amy' }, { id: 's2', name: 'Bo' }],
      problems,
      { s1: { a: 10, b: 10 }, s2: { a: 3 } },
      names,
      today,
    )
    expect(rows.map(r => r.name)).toEqual(['Bo', 'Amy'])
    expect(rows[0]).toMatchObject({ week: { set: 2, handedIn: 1 }, recent: { set: 2, missing: 1, avgPct: 30 }, weakTopics: ['Algebra'] })
  })
})
