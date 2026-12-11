// lib/progress/progress.ts
// What the Progress page says about a student, worked out from their problems
// and marks. Pure, so every number is tested without a database
// (see __tests__/progress.test.ts); progressServer.ts fetches the rows.
//
// The old Study Curve showed a bar per topic. It answered "what is my average
// in Algebra" but not "am I getting better" or "what should I do about it".
// This adds the week, a trend over weeks, a level per topic that a child can
// read at a glance, and the work that is waiting to be fixed.

import { DEFAULT_MAX_POINTS, problemStatus } from '@/lib/classSchedule/problemStatus'

export const TREND_WEEKS = 10

export interface ProgressProblem {
  id: string
  title: string
  challenge_date: string
  maxPoints: number | null
  tagIds: string[]
}

/** challenge_id → points; present-with-null = handed in, not marked. */
export type Marks = Record<string, number | null>

export type Mastery = 'new' | 'practising' | 'gettingThere' | 'secure'

export interface TopicProgress {
  tagId: string
  name: string
  assigned: number
  handedIn: number
  graded: number
  avgPct: number | null
  mastery: Mastery
}

export interface TrendPoint {
  /** Sunday, YYYY-MM-DD. */
  weekStart: string
  set: number
  handedIn: number
  /** Average mark of the week's graded work, or null if none was graded. */
  avgPct: number | null
}

export interface FixItem {
  id: string
  title: string
  challenge_date: string
  points: number
  maxPoints: number
}

export interface ProgressSummary {
  week: { set: number; handedIn: number; fullMarks: number }
  trend: TrendPoint[]
  topics: TopicProgress[]
  toFix: FixItem[]
  totals: { set: number; handedIn: number; avgPct: number | null }
}

/** Sunday of the week holding `date`, like the calendar. */
export function weekStartOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - d.getUTCDay())
  return d.toISOString().slice(0, 10)
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const pct = (points: number, max: number) => Math.round((points / max) * 100)

/**
 * A topic's level, in words a student can act on.
 *   new           nothing handed in yet
 *   practising    average under 65%, or marked work still to come
 *   gettingThere  65–84%, or 85%+ on fewer than 3 marked problems
 *   secure        85%+ over at least 3 marked problems
 */
export function masteryOf(handedIn: number, graded: number, avgPct: number | null): Mastery {
  if (handedIn === 0) return 'new'
  if (avgPct === null || avgPct < 65) return 'practising'
  if (avgPct >= 85 && graded >= 3) return 'secure'
  return 'gettingThere'
}

export function buildProgress(
  problems: ProgressProblem[],
  marks: Marks,
  tagNames: Record<string, string>,
  today: string,
): ProgressSummary {
  const seen = new Set<string>()
  const due = problems.filter(p => {
    if (seen.has(p.id) || p.challenge_date > today) return false
    seen.add(p.id)
    return true
  })

  const thisWeek = weekStartOf(today)
  const firstWeek = addDays(thisWeek, -7 * (TREND_WEEKS - 1))
  const trend: TrendPoint[] = Array.from({ length: TREND_WEEKS }, (_, i) => ({
    weekStart: addDays(firstWeek, 7 * i), set: 0, handedIn: 0, avgPct: null,
  }))
  const trendSums = trend.map(() => ({ sum: 0, n: 0 }))

  const week = { set: 0, handedIn: 0, fullMarks: 0 }
  const totals = { set: 0, handedIn: 0, sum: 0, n: 0 }
  const topics = new Map<string, { assigned: number; handedIn: number; graded: number; sum: number }>()
  const toFix: FixItem[] = []

  for (const p of due) {
    const submitted = Object.prototype.hasOwnProperty.call(marks, p.id)
    const points = submitted ? marks[p.id] : null
    const max = p.maxPoints ?? DEFAULT_MAX_POINTS
    const status = problemStatus({ submitted, points, maxPoints: p.maxPoints })
    const scored = typeof points === 'number' && max > 0 ? pct(points, max) : null

    totals.set++
    if (submitted) totals.handedIn++
    if (scored !== null) { totals.sum += scored; totals.n++ }

    if (p.challenge_date >= thisWeek) {
      week.set++
      if (submitted) week.handedIn++
      if (status === 'done') week.fullMarks++
    }

    if (p.challenge_date >= firstWeek) {
      const i = Math.floor((Date.parse(`${weekStartOf(p.challenge_date)}T12:00:00Z`) - Date.parse(`${firstWeek}T12:00:00Z`)) / (7 * 864e5))
      const slot = trend[i]
      if (slot) {
        slot.set++
        if (submitted) slot.handedIn++
        if (scored !== null) { trendSums[i].sum += Math.min(scored, 100); trendSums[i].n++ }
      }
    }

    if (status === 'partial') {
      toFix.push({ id: p.id, title: p.title, challenge_date: p.challenge_date, points: points as number, maxPoints: max })
    }

    for (const tagId of new Set(p.tagIds)) {
      if (!tagNames[tagId]) continue
      const t = topics.get(tagId) ?? { assigned: 0, handedIn: 0, graded: 0, sum: 0 }
      t.assigned++
      if (submitted) t.handedIn++
      if (scored !== null) { t.graded++; t.sum += Math.min(scored, 100) }
      topics.set(tagId, t)
    }
  }

  trend.forEach((slot, i) => {
    slot.avgPct = trendSums[i].n > 0 ? Math.round(trendSums[i].sum / trendSums[i].n) : null
  })

  const MASTERY_ORDER: Record<Mastery, number> = { practising: 0, gettingThere: 1, new: 2, secure: 3 }
  const topicList: TopicProgress[] = [...topics.entries()].map(([tagId, t]) => {
    const avgPct = t.graded > 0 ? Math.round(t.sum / t.graded) : null
    return {
      tagId, name: tagNames[tagId], assigned: t.assigned, handedIn: t.handedIn, graded: t.graded,
      avgPct, mastery: masteryOf(t.handedIn, t.graded, avgPct),
    }
  }).sort((a, b) =>
    // Work to do first: the weakest topics lead, secure ones settle at the end.
    MASTERY_ORDER[a.mastery] - MASTERY_ORDER[b.mastery]
    || (a.avgPct ?? 101) - (b.avgPct ?? 101)
    || b.assigned - a.assigned
    || a.name.localeCompare(b.name))

  toFix.sort((a, b) => b.challenge_date.localeCompare(a.challenge_date))

  return {
    week,
    trend,
    topics: topicList,
    toFix,
    totals: { set: totals.set, handedIn: totals.handedIn, avgPct: totals.n > 0 ? Math.round(totals.sum / totals.n) : null },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// The class view: one row per student, those who need a look first
// ─────────────────────────────────────────────────────────────────────────────

/** How many weeks the class view looks back over. */
export const CLASS_WEEKS = 4

export interface StudentRow {
  studentId: string
  name: string
  week: { set: number; handedIn: number }
  /** Over the last CLASS_WEEKS weeks. */
  recent: { set: number; missing: number; avgPct: number | null }
  /** Topics under 65% in that window, weakest first, at most 3. */
  weakTopics: string[]
}

export function buildClassRows(
  students: { id: string; name: string }[],
  problems: ProgressProblem[],
  marksByStudent: Record<string, Marks>,
  tagNames: Record<string, string>,
  today: string,
): StudentRow[] {
  const since = addDays(weekStartOf(today), -7 * (CLASS_WEEKS - 1))
  const recent = problems.filter(p => p.challenge_date >= since && p.challenge_date <= today)
  const rows = students.map(s => {
    const summary = buildProgress(recent, marksByStudent[s.id] ?? {}, tagNames, today)
    return {
      studentId: s.id,
      name: s.name,
      week: { set: summary.week.set, handedIn: summary.week.handedIn },
      recent: {
        set: summary.totals.set,
        missing: summary.totals.set - summary.totals.handedIn,
        avgPct: summary.totals.avgPct,
      },
      weakTopics: summary.topics
        .filter(t => t.avgPct !== null && t.avgPct < 65)
        .sort((a, b) => (a.avgPct ?? 0) - (b.avgPct ?? 0))
        .slice(0, 3)
        .map(t => t.name),
    }
  })
  // Most missed work first, then lowest average; students with nothing marked
  // yet sit above those doing well, since nobody has looked at them.
  return rows.sort((a, b) =>
    b.recent.missing - a.recent.missing
    || (a.recent.avgPct ?? 50) - (b.recent.avgPct ?? 50)
    || a.name.localeCompare(b.name))
}
