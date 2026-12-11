import { describe, it, expect } from 'vitest'
import { buildTodo, buildWeek, commentPreview, TODO_LIMIT } from '../todo'

const today = '2026-12-11'
const p = (id: string, date: string, max: number | null = 10) => ({ id, title: id.toUpperCase(), challenge_date: date, max_points: max })

describe('buildTodo', () => {
  it('puts marked-down work first, then today, then missed work newest first', () => {
    const items = buildTodo(
      [p('late-old', '2026-12-01'), p('today', today), p('fix', '2026-12-05'), p('late-new', '2026-12-09')],
      { fix: 6 },
      today,
    )
    expect(items.map(i => `${i.kind}:${i.id}`)).toEqual(['fix:fix', 'today:today', 'late:late-new', 'late:late-old'])
    expect(items[0]).toMatchObject({ points: 6, maxPoints: 10 })
  })

  it('leaves out full marks, work waiting for marking, and future problems', () => {
    const items = buildTodo(
      [p('done', '2026-12-10'), p('waiting', '2026-12-10'), p('bonus', '2026-12-10'), p('future', '2026-12-12')],
      { done: 10, waiting: null, bonus: 12 },
      today,
    )
    expect(items).toEqual([])
  })

  it('treats a zero as marked, and a missing max as 100', () => {
    const items = buildTodo([p('zero', '2026-12-10', null)], { zero: 0 }, today)
    expect(items).toEqual([{ kind: 'fix', id: 'zero', title: 'ZERO', challenge_date: '2026-12-10', points: 0, maxPoints: 100 }])
  })

  it('keeps the list short and ignores duplicate rows', () => {
    const many = Array.from({ length: 20 }, (_, i) => p(`x${i}`, '2026-12-10'))
    expect(buildTodo([...many, ...many], {}, today)).toHaveLength(TODO_LIMIT)
  })
})

describe('buildWeek', () => {
  it('counts Sunday to today: set, handed in, full marks', () => {
    // 2026-12-11 is a Friday, so the week starts Sunday 2026-12-06.
    const week = buildWeek(
      [p('sat', '2026-12-05'), p('sun', '2026-12-06'), p('wed', '2026-12-09'), p('fri', today), p('next', '2026-12-12')],
      { sun: 10, wed: 4 },
      today,
    )
    expect(week).toEqual({ set: 3, handedIn: 2, fullMarks: 1 })
  })
})

describe('commentPreview', () => {
  it('takes the first non-empty line, without tags', () => {
    expect(commentPreview('\n<p>Check step 2 — the sign flips.</p>\nThen redo 3.')).toBe('Check step 2 — the sign flips.')
  })
  it('shortens long lines and skips empty comments', () => {
    expect(commentPreview('a'.repeat(200), 10)).toBe('aaaaaaaaa…')
    expect(commentPreview('  ')).toBeUndefined()
    expect(commentPreview(null)).toBeUndefined()
  })
})
