/**
 * What a student's pages say, worked out from the shared shapes
 * (lib/widgets/contracts.ts). No page, no fetch and no clock in here: `now` is
 * always passed in, so every rule is tested as it is used.
 */

import { isOn, type Land, type LandClass, type Result, type SkillLevel, type Student, type Work } from '@/lib/widgets/contracts'

/** Where one homework stands for one student. */
export type WorkState = 'todo' | 'late' | 'started' | 'waiting' | 'returned'

export interface MyWork { work: Work; result: Result | null; state: WorkState }

export interface LandSession { id: string; class: LandClass; startsAt: string; endsAt: string }

const ms = (time: string | null) => (time ? Date.parse(time) : NaN)

/** YYYY-MM-DD on the land's own calendar. */
export function dayOf(time: string | number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(typeof time === 'number' ? time : Date.parse(time))
}

export function myClasses(land: Land, student: Student, now: number): LandClass[] {
  const mine = new Set(student.joined
    .filter(j => j.land === land.id && !(ms(j.from) > now) && !(ms(j.until) <= now))
    .map(j => j.class))
  return land.classes.filter(c => c.active && mine.has(c.id))
}

/** Every lesson of these classes, oldest first. */
export function sessionsOf(classes: LandClass[]): LandSession[] {
  return classes
    .flatMap(c => c.sessions.map(s => ({ ...s, class: c })))
    .sort((a, b) => ms(a.startsAt) - ms(b.startsAt))
}

/** The lesson going on now or the next one. */
export const nextSession = (sessions: LandSession[], now: number) =>
  sessions.find(s => ms(s.endsAt) > now) ?? null

export function stateOf(work: Work, result: Result | null, now: number): WorkState {
  if (result?.status === 'returned') return 'returned'
  if (result && result.status !== 'started') return 'waiting'
  if (ms(work.dueAt) < now) return 'late'
  return result ? 'started' : 'todo'
}

/**
 * This student's homework, newest first.
 *
 * A widget that is off gives no new work, but what was handed in stays, and a
 * started piece stays when its widget says it may be finished.
 */
export function myWork(
  land: Land, student: Student, work: Work[], results: Result[], now: number,
  canFinish: (widget: string) => boolean = () => false,
): MyWork[] {
  const classes = new Set(myClasses(land, student, now).map(c => c.id))
  return work
    .filter(w => w.land === land.id && classes.has(w.class)
      && (w.status === 'open' || w.status === 'closed')
      && !(ms(w.opensAt) > now)
      && (w.students === null || w.students.includes(student.id)))
    .map(w => {
      const result = results.find(r => r.work === w.id && r.student === student.id) ?? null
      return { work: w, result, state: stateOf(w, result, now) }
    })
    .filter(m => m.state === 'waiting' || m.state === 'returned'
      || (m.work.status === 'open'
        && (isOn(land, m.work.widget) || (m.result !== null && canFinish(m.work.widget)))))
    .sort((a, b) => ms(b.work.assignedAt) - ms(a.work.assignedAt))
}

export const isToDo = (m: MyWork) => m.state === 'todo' || m.state === 'late' || m.state === 'started'

/** One ordered answer to "what should I do?": the earliest due first. */
export const doNext = (mine: MyWork[]) =>
  mine.filter(isToDo).sort((a, b) => (ms(a.work.dueAt) || Infinity) - (ms(b.work.dueAt) || Infinity))

/** The newest homework the teacher gave back, if it came back in the last week. */
export function justReturned(mine: MyWork[], now: number): MyWork | null {
  return mine
    .filter(m => m.state === 'returned' && now - ms(m.result!.returnedAt) < 7 * 86400e3)
    .sort((a, b) => ms(b.result!.returnedAt) - ms(a.result!.returnedAt))[0] ?? null
}

export interface WeekDay { day: string; noon: number; sessions: LandSession[]; due: MyWork[] }

/** Sunday to Saturday around `now`, on the land's calendar. */
export function weekOf(land: Land, sessions: LandSession[], mine: MyWork[], now: number): WeekDay[] {
  const noon = Date.parse(`${dayOf(now, land.timeZone)}T12:00:00Z`)
  const sunday = noon - new Date(noon).getUTCDay() * 86400e3
  return Array.from({ length: 7 }, (_, i) => {
    const at = sunday + i * 86400e3
    const day = new Date(at).toISOString().slice(0, 10)
    return {
      day,
      noon: at,
      sessions: sessions.filter(s => dayOf(s.startsAt, land.timeZone) === day),
      due: mine.filter(m => m.work.dueAt && dayOf(m.work.dueAt, land.timeZone) === day),
    }
  })
}

export interface SkillRow { mine: MyWork; levels: Record<string, SkillLevel> }

/** Homework that came back with skill levels, newest first. Levels are never averaged. */
export function skillRows(mine: MyWork[]): SkillRow[] {
  return mine.flatMap(m => m.state === 'returned' && m.result?.score?.kind === 'skills'
    ? [{ mine: m, levels: m.result.score.levels }] : [])
}

/** The skill that needed the most help last time, or null when all were done alone. */
export function practiseNext(land: Land, rows: SkillRow[]) {
  const latest = rows[0]?.levels
  if (!latest) return null
  const known = land.skills.filter(s => latest[s.id] && latest[s.id] < 3)
  return known.sort((a, b) => latest[a.id] - latest[b.id])[0] ?? null
}

const ORDER: Result['status'][] = ['started', 'handed-in', 'graded', 'returned']

/** Put one line into the list. A result only moves forward; an older step is ignored. */
export function saveResult(results: Result[], next: Result): Result[] {
  const old = results.find(r => r.work === next.work && r.student === next.student)
  if (old && ORDER.indexOf(next.status) < ORDER.indexOf(old.status)) return results
  return [...results.filter(r => r !== old), next]
}

/**
 * The line to save after a student does something, or null when nothing changes.
 *
 * The widget only says what happened. Who did it, when, and whether it was late
 * are decided here, the same way for every form of homework.
 */
export function nextResult(
  { work, result }: MyWork, student: string, action: string, payload: object, now: number,
): Result | null {
  const time = new Date(now).toISOString()
  const line: Result = result ?? {
    work: work.id, student, land: work.land, status: 'started', late: false, attempts: 1,
    startedAt: time, handedInAt: null, gradedAt: null, returnedAt: null,
    seconds: null, score: null, facts: {}, detail: null,
  }
  if (action === 'started') return result ? null : line
  if (action !== 'done') throw { error: 'not-supported' }
  const { seconds = null, score = null, facts = {} } = payload as Partial<Result>
  const again = line.status !== 'started'
  return {
    ...line, seconds, score, facts, handedInAt: time,
    status: again ? line.status : 'handed-in',
    attempts: line.attempts + (again ? 1 : 0),
    late: again ? line.late : ms(work.dueAt) < now,
  }
}
