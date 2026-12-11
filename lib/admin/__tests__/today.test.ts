import { describe, expect, it } from 'vitest'
import { findScheduleGaps, shortDayLabel } from '../today'

const dates = ['2026-12-14', '2026-12-15', '2026-12-16']
const classes = [
  { id: 'a', name: 'Algebra' },
  { id: 'b', name: 'Geometry' },
]

describe('findScheduleGaps', () => {
  it('lists the days each class has nothing assigned', () => {
    const challengeDates = new Map([
      ['c1', '2026-12-14'],
      ['c2', '2026-12-15'],
    ])
    const gaps = findScheduleGaps(dates, classes, [
      { class_id: 'a', challenge_id: 'c1' },
      { class_id: 'a', challenge_id: 'c2' },
      { class_id: 'b', challenge_id: 'c2' },
    ], challengeDates)
    expect(gaps).toEqual([
      { classId: 'a', className: 'Algebra', dates: ['2026-12-16'] },
      { classId: 'b', className: 'Geometry', dates: ['2026-12-14', '2026-12-16'] },
    ])
  })

  it('leaves out a class that is fully covered', () => {
    const challengeDates = new Map(dates.map((d, i) => [`c${i}`, d]))
    const gaps = findScheduleGaps(dates, [classes[0]],
      dates.map((_, i) => ({ class_id: 'a', challenge_id: `c${i}` })), challengeDates)
    expect(gaps).toEqual([])
  })

  it('ignores assignments to challenges outside the window', () => {
    const gaps = findScheduleGaps(dates, [classes[0]],
      [{ class_id: 'a', challenge_id: 'old' }], new Map())
    expect(gaps[0].dates).toEqual(dates)
  })
})

describe('shortDayLabel', () => {
  it('keeps the school date whatever the viewer zone', () => {
    expect(shortDayLabel('2026-12-14', 'en')).toMatch(/Mon/)
    expect(shortDayLabel('2026-12-14', 'zh')).toMatch(/周一/)
  })
})
