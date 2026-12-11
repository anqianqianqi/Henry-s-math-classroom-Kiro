import { describe, it, expect } from 'vitest'
import { buildCalendarDays, computeDayStreak, monthRange, welcomeChallenges } from '../clientViews'
import { shiftDate } from '../dashboardServer'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString()

describe('computeDayStreak', () => {
  const now = new Date(2026, 11, 11, 15)
  it('is 0 with no submissions', () => expect(computeDayStreak([], now)).toBe(0))
  it('counts consecutive days ending today', () => {
    expect(computeDayStreak([at(2026, 12, 11), at(2026, 12, 10), at(2026, 12, 10, 9), at(2026, 12, 9)], now)).toBe(3)
  })
  it('counts from yesterday when nothing is in today yet', () => {
    expect(computeDayStreak([at(2026, 12, 10), at(2026, 12, 9), at(2026, 12, 7)], now)).toBe(2)
  })
  it('is 0 when the last submission is older than yesterday', () => {
    expect(computeDayStreak([at(2026, 12, 8)], now)).toBe(0)
  })
})

describe('monthRange / shiftDate', () => {
  it('covers the whole month', () => {
    expect(monthRange(new Date(2026, 1, 1))).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })
  it('shifts across month ends', () => {
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('buildCalendarDays', () => {
  const range = { from: '2026-12-01', to: '2026-12-31' }
  it('moves an evening New York class to the next day in Shanghai and drops one that leaves the month', () => {
    const days = buildCalendarDays({
      occurrences: [
        { id: 'o1', class_id: 'c1', occurrence_date: '2026-12-10', start_time: '21:00:00', end_time: '22:00:00', status: 'scheduled', timezone: 'America/New_York', classes: { name: 'Algebra' } },
        { id: 'o2', class_id: 'c1', occurrence_date: '2026-12-31', start_time: '21:00:00', end_time: '22:00:00', status: 'cancelled', timezone: 'America/New_York', classes: { name: 'Algebra' } },
      ],
      problems: [],
      marks: {},
    }, range, 'Asia/Shanghai')
    expect(days['2026-12-11'].classes[0]).toMatchObject({ id: 'c1', name: 'Algebra', startTime: '10:00', occurrenceId: 'o1' })
    expect(Object.keys(days)).toEqual(['2026-12-11'])
  })
  it('keeps submitted-but-ungraded apart from not submitted', () => {
    const days = buildCalendarDays({
      occurrences: [],
      problems: [
        { id: 'p1', title: 'A', challenge_date: '2026-12-02', max_points: 10 },
        { id: 'p2', title: 'B', challenge_date: '2026-12-02', max_points: 10 },
        { id: 'p3', title: 'C', challenge_date: '2026-12-02', max_points: 10 },
      ],
      marks: { p1: 8, p2: null },
    }, range, 'America/New_York')
    expect(days['2026-12-02'].problems.map(p => [p.id, p.submitted, p.points])).toEqual([
      ['p1', true, 8], ['p2', true, null], ['p3', false, null],
    ])
  })
})

describe('welcomeChallenges', () => {
  const today = {
    challenges: [
      { id: 't1', title: 'Today', challenge_date: '2026-12-11', isToday: true },
      { id: 'old1', title: 'Old seen', challenge_date: '2026-12-01', isToday: false },
      { id: 'old2', title: 'Old unread', challenge_date: '2026-11-30', isToday: false },
    ],
    submissionByChallenge: { t1: 's1', old1: 's2', old2: 's3' },
    latestTeacherCommentAt: { s1: '2026-12-11T10:00:00Z', s2: '2026-12-01T10:00:00Z', s3: '2026-12-01T10:00:00Z' },
  }
  it("keeps today's and only the older ones with an unread teacher comment", () => {
    const seen: Record<string, string> = { s1: '2026-12-11T11:00:00Z', s2: '2026-12-02T00:00:00Z' }
    const list = welcomeChallenges(today, id => seen[id] ?? null)
    expect(list.map(c => [c.id, c.submitted, c.hasNewTeacherComment])).toEqual([
      ['t1', true, false],
      ['old2', true, true],
    ])
  })
})
