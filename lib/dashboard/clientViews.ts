/**
 * The parts of building the dashboard that depend on the reader's browser,
 * applied to what /api/page-data/dashboard returns. Pure functions, so they
 * can be tested without a page.
 */

import { convertOccurrence, SCHOOL_TIMEZONE } from '@/lib/utils/timezone'
import type { CalendarDay } from '@/components/dashboard/MonthCalendar'
import type { MonthRaw, TodayData } from './dashboardServer'

/**
 * Consecutive days with a submission, counting back from today — or from
 * yesterday when nothing is in yet today, so a streak does not read 0 all
 * morning. Days are the reader's local days, as before.
 */
export function computeDayStreak(submittedAt: string[], now: Date = new Date()): number {
  if (submittedAt.length === 0) return 0
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const unique = [...new Set(submittedAt.map(s => {
    const d = new Date(s)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  }))].sort((a, b) => b - a)

  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const hasToday = unique.includes(today.getTime())
  const hasYesterday = unique.includes(yesterday.getTime())
  if (!hasToday && !hasYesterday) return 0

  // Step back by calendar day, not 24 hours, so a daylight-saving change does
  // not break the chain.
  const cursor = hasToday ? new Date(today) : new Date(yesterday)
  let streak = 0
  for (const t of unique) {
    if (t === cursor.getTime()) {
      streak++
      cursor.setDate(cursor.getDate() - 1)
    } else if (t < cursor.getTime()) {
      break
    }
  }
  return streak
}

/** First and last day of the month containing `month`, as YYYY-MM-DD. */
export function monthRange(month: Date): { from: string; to: string } {
  const y = month.getFullYear()
  const m = month.getMonth()
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n))
  return {
    from: `${y}-${pad(m + 1)}-01`,
    to: `${y}-${pad(m + 1)}-${pad(new Date(y, m + 1, 0).getDate())}`,
  }
}

/** Lay the month's sessions and problems onto days, in the reader's timezone. */
export function buildCalendarDays(
  raw: MonthRaw,
  range: { from: string; to: string },
  viewerTimezone: string,
): Record<string, CalendarDay> {
  const days: Record<string, CalendarDay> = {}
  const touch = (d: string) => (days[d] ||= { problems: [], classes: [] })

  for (const o of raw.occurrences as any[]) {
    // The clock the time was written on: the session's, then the class's, then the school's.
    const sourceZone = o.timezone ?? o.classes?.timezone ?? SCHOOL_TIMEZONE
    const local = convertOccurrence(o.occurrence_date, o.start_time, sourceZone, viewerTimezone)
    // A failed conversion keeps the stored day rather than dropping the class.
    const onDate = local?.date ?? o.occurrence_date
    if (onDate < range.from || onDate > range.to) continue
    const localEnd = convertOccurrence(o.occurrence_date, o.end_time, sourceZone, viewerTimezone)
    touch(onDate).classes.push({
      id: o.class_id,
      name: o.classes?.name ?? '',
      cancelled: o.status === 'cancelled',
      occurrenceId: o.id,
      seriesId: o.series_id ?? null,
      startTime: local?.time ?? o.start_time,
      endTime: localEnd?.time ?? o.end_time,
    })
  }

  for (const c of raw.problems) {
    const submitted = Object.prototype.hasOwnProperty.call(raw.marks, c.id)
    touch(c.challenge_date).problems.push({
      id: c.id,
      title: c.title ?? '',
      submitted,
      points: submitted ? raw.marks[c.id] : null,
      maxPoints: c.max_points ?? null,
    })
  }
  return days
}

export interface WelcomeChallenge {
  id: string
  title: string
  challenge_date: string
  submitted: boolean
  submissionId?: string
  hasNewTeacherComment?: boolean
}

/**
 * The welcome card's list: today's challenges, then up to ten older ones whose
 * teacher comment the reader has not opened yet. `seenAt` reads the time the
 * reader last opened a submission (localStorage on the page).
 */
export function welcomeChallenges(
  today: TodayData,
  seenAt: (submissionId: string) => string | null,
): WelcomeChallenge[] {
  const unread = (submissionId: string | undefined) => {
    if (!submissionId) return false
    const commentAt = today.latestTeacherCommentAt[submissionId]
    if (!commentAt) return false
    const seen = seenAt(submissionId)
    return !seen || new Date(commentAt) > new Date(seen)
  }

  const todays = today.challenges.filter(c => c.isToday)
  const past = today.challenges
    .filter(c => !c.isToday && unread(today.submissionByChallenge[c.id]))
    .slice(0, 10)

  return [...todays, ...past].map(c => {
    const submissionId = today.submissionByChallenge[c.id]
    return {
      id: c.id,
      title: c.title,
      challenge_date: c.challenge_date,
      submitted: !!submissionId,
      submissionId,
      hasNewTeacherComment: unread(submissionId),
    }
  })
}
