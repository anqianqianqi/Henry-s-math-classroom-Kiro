// lib/dashboard/todo.ts
// The student's "Do next" list: one ordered answer to "what should I work on?"
//
// Before this, what a student owed was spread across the welcome card's list
// (today only, plus commented work), the calendar (colour marks in a month
// grid) and the bubble-room tile. Each was right, but none said which to do
// first. The order here is the teacher's: fix what was marked down, then do
// today's set, then catch up on what was missed.
//
// Pure, so the order is tested without a database (see __tests__/todo.test.ts).

import { DEFAULT_MAX_POINTS, problemStatus } from '@/lib/classSchedule/problemStatus'

/** How far back a missed problem still shows. Older work stays on the calendar. */
export const TODO_LOOKBACK_DAYS = 14

/** At most this many rows, so the list stays a short to-do and not a backlog. */
export const TODO_LIMIT = 8

export type TodoKind = 'fix' | 'today' | 'late'

export interface TodoItem {
  kind: TodoKind
  id: string
  title: string
  challenge_date: string
  /** Fix rows only: the mark given and out of how many. */
  points?: number
  maxPoints?: number
  /** Fix rows only: the start of the teacher's newest comment, so the fix looks doable before opening. */
  note?: string
}

export interface TodoProblem {
  id: string
  title: string | null
  challenge_date: string
  max_points: number | null
}

const KIND_ORDER: Record<TodoKind, number> = { fix: 0, today: 1, late: 2 }

/**
 * @param problems assigned problems dated in the look-back window, up to today
 * @param marks    challenge_id → points; present-with-null = handed in, not marked
 * @param today    the school's date, YYYY-MM-DD
 */
export function buildTodo(
  problems: TodoProblem[],
  marks: Record<string, number | null>,
  today: string,
): TodoItem[] {
  const items: TodoItem[] = []
  const seen = new Set<string>()
  for (const p of problems) {
    if (seen.has(p.id) || p.challenge_date > today) continue
    seen.add(p.id)
    const submitted = Object.prototype.hasOwnProperty.call(marks, p.id)
    const status = problemStatus({ submitted, points: submitted ? marks[p.id] : null, maxPoints: p.max_points })
    const base = { id: p.id, title: p.title ?? '', challenge_date: p.challenge_date }
    if (status === 'partial') {
      items.push({ ...base, kind: 'fix', points: marks[p.id] as number, maxPoints: p.max_points ?? DEFAULT_MAX_POINTS })
    } else if (status === 'todo') {
      items.push({ ...base, kind: p.challenge_date === today ? 'today' : 'late' })
    }
  }
  items.sort((a, b) =>
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    // Newest first inside a group: last week's miss matters more than last month's.
    || b.challenge_date.localeCompare(a.challenge_date)
    || a.title.localeCompare(b.title))
  return items.slice(0, TODO_LIMIT)
}

export interface WeekSummary {
  /** Problems set so far this week (Sunday to today). */
  set: number
  handedIn: number
  fullMarks: number
}

/** The school week so far, Sunday first like the calendar. */
export function buildWeek(
  problems: TodoProblem[],
  marks: Record<string, number | null>,
  today: string,
): WeekSummary {
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - d.getUTCDay())
  const weekStart = d.toISOString().slice(0, 10)
  const week: WeekSummary = { set: 0, handedIn: 0, fullMarks: 0 }
  const seen = new Set<string>()
  for (const p of problems) {
    if (seen.has(p.id) || p.challenge_date < weekStart || p.challenge_date > today) continue
    seen.add(p.id)
    week.set++
    const submitted = Object.prototype.hasOwnProperty.call(marks, p.id)
    if (submitted) week.handedIn++
    if (problemStatus({ submitted, points: submitted ? marks[p.id] : null, maxPoints: p.max_points }) === 'done') week.fullMarks++
  }
  return week
}

/** The first line of a comment, plain and short enough for one row. */
export function commentPreview(content: string | null | undefined, max = 90): string | undefined {
  if (!content) return undefined
  const line = content.replace(/<[^>]*>/g, ' ').split(/\r?\n/).map(l => l.trim()).find(Boolean)
  if (!line) return undefined
  const plain = line.replace(/\s+/g, ' ')
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain
}
