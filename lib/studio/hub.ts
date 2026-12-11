/**
 * Problem Studio as the class hub: the week's calendar, and changes to classes
 * and their timetables, made from the Studio's Classes tab.
 *
 * Reads go through readWeek, writes through changeClass. Timetable writes reuse
 * lib/classSchedule/operations, the same code the dashboard calendar uses, so
 * a session added in the Studio is numbered, generated and detached exactly as
 * one added on the site.
 *
 * In person or remote lives in columns added by
 * supabase/migrations/20261214_class_meeting_mode.sql. Until that has run,
 * reads leave the mode out and say meetingModeReady: false, and a write that
 * sets a mode is refused with a sentence that says what to run.
 */

import {
  addOneOff, createSeries, deleteOccurrence, deleteSeries, updateOccurrenceTime, updateSeries,
} from '@/lib/classSchedule/operations'
import { schoolDateString } from '@/lib/utils/timezone'
import { UUID, type StudioDb } from './auth'

export const MODES = ['in_person', 'remote'] as const
export type MeetingMode = (typeof MODES)[number]

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/
const DEFAULT_TIMEZONE = 'America/New_York'
const NEEDS_MIGRATION =
  'In person / remote needs the database update 20261214_class_meeting_mode.sql. Run it in the Supabase SQL editor, then try again.'

/** A change the Studio asked for that cannot be made; the message is for the teacher. */
export class HubError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

/** Postgres "undefined column", as PostgREST reports it. */
function missingColumn(error: any): boolean {
  return error?.code === '42703' || /meeting_(mode|url)/.test(String(error?.message ?? ''))
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Monday of the week holding `date`. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return addDays(date, -((day + 6) % 7))
}

const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : null)

/** Select with the meeting columns, or without them when the migration has not run. */
async function selectMaybeMeeting(
  run: (withMeeting: boolean) => PromiseLike<{ data: any; error: any }>,
): Promise<{ rows: any[]; ready: boolean }> {
  const first = await run(true)
  if (!first.error) return { rows: first.data || [], ready: true }
  if (!missingColumn(first.error)) throw first.error
  const second = await run(false)
  if (second.error) throw second.error
  return { rows: second.data || [], ready: false }
}

export interface WeekView {
  start: string
  end: string
  today: string
  meetingModeReady: boolean
  classes: Array<{
    id: string
    name: string
    location: string | null
    timezone: string
    mode: MeetingMode | null
    meetingUrl: string | null
    students: number
    series: Array<{ id: string; weekday: number; start: string | null; end: string | null; from: string; until: string | null }>
  }>
  sessions: Array<{
    id: string
    classId: string
    date: string
    start: string | null
    end: string | null
    number: number
    status: string
    topic: string | null
    mode: MeetingMode | null
    modeOverride: boolean
    inSeries: boolean
    problems: Array<{ id: string; title: string }>
    /** The recording link posted on this session, if any. */
    recording: string | null
  }>
}

/** Every active class, and the seven days from `start`: sessions, their problems, students. */
export async function readWeek(supabase: StudioDb, start: string, today = schoolDateString()): Promise<WeekView> {
  if (!DATE.test(start)) throw new HubError('start must be YYYY-MM-DD.')
  const end = addDays(start, 6)

  const classesRead = await selectMaybeMeeting(withMeeting => supabase
    .from('classes')
    .select(`id, name, location, timezone${withMeeting ? ', meeting_mode, meeting_url' : ''}`)
    .eq('is_active', true)
    .order('name', { ascending: true }))
  const classes = classesRead.rows
  const ids = classes.map((c: any) => c.id)
  const view: WeekView = { start, end, today, meetingModeReady: classesRead.ready, classes: [], sessions: [] }
  if (ids.length === 0) return view

  const [sessionsRead, seriesRes, membersRes, challengesRes] = await Promise.all([
    selectMaybeMeeting(withMeeting => supabase
      .from('class_occurrences')
      .select(`id, class_id, occurrence_date, start_time, end_time, session_number, status, topic, series_id${withMeeting ? ', meeting_mode' : ''}`)
      .in('class_id', ids)
      .gte('occurrence_date', start)
      .lte('occurrence_date', end)
      .order('occurrence_date', { ascending: true })
      .order('start_time', { ascending: true })),
    supabase
      .from('class_schedule_series')
      .select('id, class_id, weekday, start_time, end_time, effective_from, effective_until')
      .in('class_id', ids)
      .order('weekday', { ascending: true }),
    supabase
      .from('class_members')
      .select('class_id, roles:role_id(name)')
      .in('class_id', ids),
    supabase
      .from('daily_challenges')
      .select('id, title, challenge_date')
      .eq('is_hidden', false)
      .gte('challenge_date', start)
      .lte('challenge_date', end),
  ])
  for (const res of [seriesRes, membersRes, challengesRes]) if (res.error) throw res.error

  // Which problems each class has on each date.
  const challenges = (challengesRes.data as any[]) || []
  const problemsAt = new Map<string, Array<{ id: string; title: string }>>()
  if (challenges.length > 0) {
    const { data: links, error } = await supabase
      .from('challenge_assignments')
      .select('challenge_id, class_id')
      .in('challenge_id', challenges.map(c => c.id))
    if (error) throw error
    const byId = new Map(challenges.map(c => [c.id, c]))
    for (const link of (links as any[]) || []) {
      const challenge = byId.get(link.challenge_id)
      if (!challenge) continue
      const key = `${link.class_id}|${challenge.challenge_date}`
      const list = problemsAt.get(key) || []
      list.push({ id: challenge.id, title: challenge.title ?? '' })
      problemsAt.set(key, list)
    }
  }

  // Recording links already posted on this week's sessions.
  const recordingAt = new Map<string, string>()
  const sessionIds = sessionsRead.rows.map((r: any) => r.id)
  if (sessionIds.length > 0) {
    const { data: recordings, error } = await supabase
      .from('session_materials')
      .select('occurrence_id, file_url')
      .in('occurrence_id', sessionIds)
      .eq('material_type', 'recording')
    if (error) throw error
    for (const r of (recordings as any[]) || []) recordingAt.set(r.occurrence_id, r.file_url)
  }

  const students = new Map<string, number>()
  for (const m of (membersRes.data as any[]) || []) {
    const role = Array.isArray(m.roles) ? m.roles[0]?.name : m.roles?.name
    if (role === 'student') students.set(m.class_id, (students.get(m.class_id) || 0) + 1)
  }
  const seriesByClass = new Map<string, WeekView['classes'][number]['series']>()
  for (const s of (seriesRes.data as any[]) || []) {
    const list = seriesByClass.get(s.class_id) || []
    list.push({ id: s.id, weekday: s.weekday, start: hhmm(s.start_time), end: hhmm(s.end_time), from: s.effective_from, until: s.effective_until })
    seriesByClass.set(s.class_id, list)
  }

  const classMode = new Map<string, MeetingMode | null>()
  for (const c of classes) {
    classMode.set(c.id, c.meeting_mode ?? null)
    view.classes.push({
      id: c.id,
      name: c.name,
      location: c.location ?? null,
      timezone: c.timezone || DEFAULT_TIMEZONE,
      mode: c.meeting_mode ?? null,
      meetingUrl: c.meeting_url ?? null,
      students: students.get(c.id) || 0,
      series: seriesByClass.get(c.id) || [],
    })
  }
  for (const s of sessionsRead.rows) {
    view.sessions.push({
      id: s.id,
      classId: s.class_id,
      date: s.occurrence_date,
      start: hhmm(s.start_time),
      end: hhmm(s.end_time),
      number: s.session_number,
      status: s.status,
      topic: s.topic ?? null,
      mode: s.meeting_mode ?? classMode.get(s.class_id) ?? null,
      modeOverride: s.meeting_mode != null,
      inSeries: s.series_id != null,
      problems: problemsAt.get(`${s.class_id}|${s.occurrence_date}`) || [],
      recording: recordingAt.get(s.id) ?? null,
    })
  }
  return view
}

// ── Changes ────────────────────────────────────────────────────────────────

function text(value: unknown, field: string, max = 200): string {
  const s = typeof value === 'string' ? value.trim() : ''
  if (!s) throw new HubError(`${field} is required.`)
  if (s.length > max) throw new HubError(`${field} is too long.`)
  return s
}

function optionalText(value: unknown, max = 500): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const s = String(value).trim()
  if (s.length > max) throw new HubError('A value is too long.')
  return s || null
}

function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HubError(`${field} is not a valid id.`)
  return value
}

function mode(value: unknown, allowNull: boolean): MeetingMode | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') {
    if (allowNull) return null
    throw new HubError('mode must be in_person or remote.')
  }
  if (!MODES.includes(value as MeetingMode)) throw new HubError('mode must be in_person or remote.')
  return value as MeetingMode
}

function time(value: unknown, field: string): string {
  if (typeof value !== 'string' || !TIME.test(value)) throw new HubError(`${field} must be HH:MM.`)
  return value.slice(0, 5)
}

function date(value: unknown, field: string): string {
  if (typeof value !== 'string' || !DATE.test(value)) throw new HubError(`${field} must be YYYY-MM-DD.`)
  return value
}

function times(body: any): { start: string; end: string } {
  const start = time(body.start, 'start')
  const end = time(body.end, 'end')
  if (end <= start) throw new HubError('The end time must be after the start time.')
  return { start, end }
}

function meetingLink(value: unknown): string | null | undefined {
  const url = optionalText(value, 1000)
  if (url && !/^https?:\/\//i.test(url) && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    throw new HubError('The meeting link must start with https:// (or the app link Zoom or VooV gives you).')
  }
  return url
}

async function classRow(supabase: StudioDb, classId: string): Promise<{ id: string; timezone: string }> {
  const { data, error } = await supabase.from('classes').select('id, timezone').eq('id', classId).maybeSingle()
  if (error) throw error
  if (!data) throw new HubError('That class no longer exists on the website.', 404)
  return { id: (data as any).id, timezone: (data as any).timezone || DEFAULT_TIMEZONE }
}

async function sessionRow(supabase: StudioDb, sessionId: string): Promise<{ id: string; class_id: string }> {
  const { data, error } = await supabase.from('class_occurrences').select('id, class_id').eq('id', sessionId).maybeSingle()
  if (error) throw error
  if (!data) throw new HubError('That session no longer exists on the website.', 404)
  return data as any
}

async function seriesRow(supabase: StudioDb, seriesId: string): Promise<any> {
  const { data, error } = await supabase
    .from('class_schedule_series')
    .select('id, class_id, weekday, start_time, end_time, effective_from, effective_until')
    .eq('id', seriesId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new HubError('That weekly time no longer exists on the website.', 404)
  return data
}

/** A write that names a meeting column, refused plainly if the migration has not run. */
async function writeMeeting(run: () => PromiseLike<{ data: any; error: any }>): Promise<any> {
  const { data, error } = await run()
  if (error) {
    if (missingColumn(error)) throw new HubError(NEEDS_MIGRATION, 409)
    throw error
  }
  return data
}


/** The id of a role by name ('student', 'teacher'). */
async function roleId(supabase: StudioDb, name: string): Promise<string> {
  const { data, error } = await supabase.from('roles').select('id').eq('name', name).maybeSingle()
  if (error) throw error
  if (!data) throw new HubError(`The website has no ${name} role.`, 500)
  return (data as any).id
}

/** Words for a name/email search, with the characters PostgREST filters treat specially removed. */
function searchWords(value: unknown): string {
  return (typeof value === 'string' ? value : '').replace(/[%*,()\\:"']/g, ' ').trim().slice(0, 60)
}

export interface Person { id: string; name: string; email: string }

function person(row: any): Person {
  const p = Array.isArray(row?.profiles) ? row.profiles[0] : row?.profiles ?? row
  return { id: row.user_id ?? row.id, name: p?.full_name || p?.email || '', email: p?.email || '' }
}

async function classStudents(supabase: StudioDb, classId: string): Promise<Person[]> {
  const { data, error } = await supabase
    .from('class_members')
    .select('user_id, roles:role_id(name), profiles:user_id(full_name, email)')
    .eq('class_id', classId)
  if (error) throw error
  return ((data as any[]) || [])
    .filter(m => (Array.isArray(m.roles) ? m.roles[0]?.name : m.roles?.name) === 'student')
    .map(person)
    .sort((a, b) => a.name.localeCompare(b.name))
}


const UPCOMING_SESSIONS = 8
const PAST_SESSIONS = 30
/** Ids per .in() filter, to keep each request URL well under PostgREST's limit. */
const ID_BATCH = 100

export interface ClassView {
  today: string
  meetingModeReady: boolean
  class: WeekView['classes'][number]
  students: Person[]
  /** The next sessions from today, soonest first. */
  upcoming: WeekView['sessions']
  /** Earlier sessions, latest first, each with its recording link if one was posted. */
  past: WeekView['sessions']
}

/** One class in full, for the Studio's class page: students, times, sessions, recordings. */
export async function readClass(supabase: StudioDb, classId: string, today = schoolDateString()): Promise<ClassView> {
  const classRead = await selectMaybeMeeting(withMeeting => supabase
    .from('classes')
    .select(`id, name, location, timezone${withMeeting ? ', meeting_mode, meeting_url' : ''}`)
    .eq('id', classId))
  const c = classRead.rows[0]
  if (!c) throw new HubError('That class no longer exists on the website.', 404)

  const sessionColumns = (withMeeting: boolean) =>
    `id, class_id, occurrence_date, start_time, end_time, session_number, status, topic, series_id${withMeeting ? ', meeting_mode' : ''}`
  const [upcomingRead, pastRead, seriesRes, students] = await Promise.all([
    selectMaybeMeeting(withMeeting => supabase
      .from('class_occurrences').select(sessionColumns(withMeeting))
      .eq('class_id', classId).gte('occurrence_date', today)
      .order('occurrence_date', { ascending: true }).order('start_time', { ascending: true })
      .limit(UPCOMING_SESSIONS)),
    selectMaybeMeeting(withMeeting => supabase
      .from('class_occurrences').select(sessionColumns(withMeeting))
      .eq('class_id', classId).lt('occurrence_date', today)
      .order('occurrence_date', { ascending: false }).order('start_time', { ascending: false })
      .limit(PAST_SESSIONS)),
    supabase
      .from('class_schedule_series')
      .select('id, class_id, weekday, start_time, end_time, effective_from, effective_until')
      .eq('class_id', classId)
      .order('weekday', { ascending: true }),
    classStudents(supabase, classId),
  ])
  if (seriesRes.error) throw seriesRes.error

  const rows = [...upcomingRead.rows, ...pastRead.rows]
  const dates = rows.map((r: any) => r.occurrence_date).sort()
  // This class's problems on those dates. The class's assignments come first and
  // the problems are then read in small batches, so a long-running class never
  // builds a request URL too long for the database.
  const problemsAt = new Map<string, Array<{ id: string; title: string }>>()
  if (dates.length > 0) {
    const { data: links, error: linkError } = await supabase
      .from('challenge_assignments')
      .select('challenge_id')
      .eq('class_id', classId)
    if (linkError) throw linkError
    const ids = Array.from(new Set(((links as any[]) || []).map(l => l.challenge_id).filter(Boolean)))
    const batches: string[][] = []
    for (let i = 0; i < ids.length; i += ID_BATCH) batches.push(ids.slice(i, i + ID_BATCH))
    const reads = await Promise.all(batches.map(batch => supabase
      .from('daily_challenges')
      .select('id, title, challenge_date')
      .eq('is_hidden', false)
      .gte('challenge_date', dates[0])
      .lte('challenge_date', dates[dates.length - 1])
      .in('id', batch)))
    for (const read of reads) {
      if (read.error) throw read.error
      for (const ch of (read.data as any[]) || []) {
        const at = problemsAt.get(ch.challenge_date) || []
        at.push({ id: ch.id, title: ch.title ?? '' })
        problemsAt.set(ch.challenge_date, at)
      }
    }
  }
  const recordingAt = new Map<string, string>()
  if (rows.length > 0) {
    const { data: recordings, error } = await supabase
      .from('session_materials')
      .select('occurrence_id, file_url')
      .in('occurrence_id', rows.map((r: any) => r.id))
      .eq('material_type', 'recording')
    if (error) throw error
    for (const r of (recordings as any[]) || []) recordingAt.set(r.occurrence_id, r.file_url)
  }

  const mode = (c.meeting_mode ?? null) as MeetingMode | null
  const session = (s: any): WeekView['sessions'][number] => ({
    id: s.id,
    classId: s.class_id,
    date: s.occurrence_date,
    start: hhmm(s.start_time),
    end: hhmm(s.end_time),
    number: s.session_number,
    status: s.status,
    topic: s.topic ?? null,
    mode: s.meeting_mode ?? mode,
    modeOverride: s.meeting_mode != null,
    inSeries: s.series_id != null,
    problems: problemsAt.get(s.occurrence_date) || [],
    recording: recordingAt.get(s.id) ?? null,
  })
  return {
    today,
    meetingModeReady: classRead.ready,
    class: {
      id: c.id,
      name: c.name,
      location: c.location ?? null,
      timezone: c.timezone || DEFAULT_TIMEZONE,
      mode,
      meetingUrl: c.meeting_url ?? null,
      students: students.length,
      series: ((seriesRes.data as any[]) || []).map(x => ({
        id: x.id, weekday: x.weekday, start: hhmm(x.start_time), end: hhmm(x.end_time), from: x.effective_from, until: x.effective_until,
      })),
    },
    students,
    upcoming: upcomingRead.rows.map(session),
    past: pastRead.rows.map(session),
  }
}

export type HubChange = { action: string; [key: string]: unknown }

/** Apply one change from the Studio. Returns what the Studio shows or needs next. */
export async function changeClass(
  supabase: StudioDb, userId: string, body: HubChange, today = schoolDateString(),
): Promise<Record<string, unknown>> {
  switch (body?.action) {
    case 'create': {
      const name = text(body.name, 'name')
      const meeting = mode(body.mode, true)
      const meetingUrl = meetingLink(body.meetingUrl)
      const { data: profile } = await supabase.from('profiles').select('timezone').eq('id', userId).maybeSingle()
      const row: Record<string, unknown> = {
        name,
        description: optionalText(body.description) ?? null,
        location: optionalText(body.location) ?? null,
        timezone: (profile as any)?.timezone || DEFAULT_TIMEZONE,
        start_date: today,
        created_by: userId,
        is_active: true,
      }
      if (meeting !== undefined && meeting !== null) row.meeting_mode = meeting
      if (meetingUrl) row.meeting_url = meetingUrl
      const created = await writeMeeting(() => supabase.from('classes').insert(row).select('id').single())
      const classId = (created as any).id
      // The creator teaches it, as when a class is made on the site.
      const { data: teacherRole } = await supabase.from('roles').select('id').eq('name', 'teacher').maybeSingle()
      if (teacherRole) {
        await supabase.from('user_roles').insert({ user_id: userId, role_id: (teacherRole as any).id, class_id: classId })
      }
      return { classId }
    }

    case 'update': {
      const classId = id(body.classId, 'classId')
      await classRow(supabase, classId)
      const patch: Record<string, unknown> = {}
      if (body.name !== undefined) patch.name = text(body.name, 'name')
      const description = optionalText(body.description)
      if (description !== undefined) patch.description = description
      const location = optionalText(body.location)
      if (location !== undefined) patch.location = location
      if (body.active !== undefined) patch.is_active = Boolean(body.active)
      const meeting = mode(body.mode, true)
      if (meeting !== undefined) patch.meeting_mode = meeting
      const meetingUrl = meetingLink(body.meetingUrl)
      if (meetingUrl !== undefined) patch.meeting_url = meetingUrl
      if (Object.keys(patch).length === 0) throw new HubError('Nothing to change.')
      patch.updated_at = new Date().toISOString()
      await writeMeeting(() => supabase.from('classes').update(patch).eq('id', classId).select('id').single())
      return { classId }
    }

    case 'add-weekly': {
      const classId = id(body.classId, 'classId')
      const cls = await classRow(supabase, classId)
      const weekday = Number(body.weekday)
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new HubError('weekday must be 0 (Sunday) to 6.')
      const { start, end } = times(body)
      const from = body.from == null || body.from === '' ? today : date(body.from, 'from')
      const until = body.until == null || body.until === '' ? null : date(body.until, 'until')
      if (until && until < from) throw new HubError('The last date must be on or after the first.')
      const added = await createSeries(supabase, {
        class_id: classId, weekday, start_time: start, end_time: end, effective_from: from, effective_until: until,
      }, userId, today, cls.timezone)
      return { classId, sessionsAdded: added }
    }

    case 'update-weekly': {
      const series = await seriesRow(supabase, id(body.seriesId, 'seriesId'))
      const cls = await classRow(supabase, series.class_id)
      const weekday = body.weekday === undefined ? series.weekday : Number(body.weekday)
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new HubError('weekday must be 0 (Sunday) to 6.')
      const { start, end } = times({
        start: body.start ?? String(series.start_time).slice(0, 5),
        end: body.end ?? String(series.end_time).slice(0, 5),
      })
      const until = body.until === undefined ? series.effective_until
        : body.until === null || body.until === '' ? null : date(body.until, 'until')
      const added = await updateSeries(supabase, series.id, {
        class_id: series.class_id, weekday, start_time: start, end_time: end,
        effective_from: series.effective_from, effective_until: until,
      }, today, cls.timezone)
      return { classId: series.class_id, sessionsAdded: added }
    }

    case 'delete-weekly': {
      const series = await seriesRow(supabase, id(body.seriesId, 'seriesId'))
      await deleteSeries(supabase, series.id, series.class_id, today)
      return { classId: series.class_id }
    }

    case 'add-session': {
      const classId = id(body.classId, 'classId')
      const cls = await classRow(supabase, classId)
      const day = date(body.date, 'date')
      const { start, end } = times(body)
      await addOneOff(supabase, classId, day, start, end, cls.timezone)
      const meeting = mode(body.mode, true)
      if (meeting) {
        // The new row is the class's session on that day at that time.
        await writeMeeting(() => supabase
          .from('class_occurrences')
          .update({ meeting_mode: meeting })
          .eq('class_id', classId)
          .eq('occurrence_date', day)
          .eq('start_time', `${start}:00`))
      }
      return { classId }
    }

    case 'update-session': {
      const session = await sessionRow(supabase, id(body.sessionId, 'sessionId'))
      const cls = await classRow(supabase, session.class_id)
      if (body.start !== undefined || body.end !== undefined) {
        const { start, end } = times(body)
        await updateOccurrenceTime(supabase, session.id, session.class_id, start, end, cls.timezone)
      }
      const patch: Record<string, unknown> = {}
      const meeting = mode(body.mode, true)
      if (meeting !== undefined) patch.meeting_mode = meeting
      if (body.status !== undefined) {
        if (!['upcoming', 'completed', 'cancelled'].includes(String(body.status))) {
          throw new HubError('status must be upcoming, completed or cancelled.')
        }
        patch.status = body.status
      }
      if (body.topic !== undefined) patch.topic = optionalText(body.topic) ?? null
      if (Object.keys(patch).length > 0) {
        patch.updated_at = new Date().toISOString()
        await writeMeeting(() => supabase.from('class_occurrences').update(patch).eq('id', session.id).select('id').single())
      }
      return { classId: session.class_id }
    }

    case 'delete-session': {
      const session = await sessionRow(supabase, id(body.sessionId, 'sessionId'))
      await deleteOccurrence(supabase, session.id, session.class_id)
      return { classId: session.class_id }
    }

    case 'add-recording': {
      // Phase 8: after class the Studio files the recording into the class's
      // Baidu folder and posts that folder's shared link on the session, so
      // students see "Recording" under it. Posting the same link twice is a no-op.
      const session = await sessionRow(supabase, id(body.sessionId, 'sessionId'))
      const url = meetingLink(body.url)
      if (!url) throw new HubError('url is required.')
      const title = optionalText(body.title, 200) || 'Class recording'
      const { data: existing, error: readError } = await supabase
        .from('session_materials')
        .select('id')
        .eq('occurrence_id', session.id)
        .eq('material_type', 'recording')
        .eq('file_url', url)
        .limit(1)
      if (readError) throw readError
      if (((existing as any[]) || []).length > 0) return { classId: session.class_id, materialId: (existing as any[])[0].id, alreadyPosted: true }
      const { data: material, error } = await supabase
        .from('session_materials')
        .insert({
          occurrence_id: session.id,
          class_id: session.class_id,
          uploaded_by: userId,
          title,
          description: optionalText(body.description, 500) ?? null,
          file_url: url,
          file_type: 'text/uri-list',
          file_size: 0,
          material_type: 'recording',
          is_available: true,
        })
        .select('id')
        .single()
      if (error) throw error
      return { classId: session.class_id, materialId: (material as any).id }
    }

    case 'detail': {
      // Everything the Studio's class page shows, in one request.
      return { ...(await readClass(supabase, id(body.classId, 'classId'), today)) }
    }

    case 'roster': {
      // The class's students, for the class dialog's Students list.
      const classId = id(body.classId, 'classId')
      await classRow(supabase, classId)
      return { classId, students: await classStudents(supabase, classId) }
    }

    case 'find-people': {
      // Accounts to add, by name or email. Two letters at least, 20 at most.
      const words = searchWords(body.query)
      if (words.length < 2) return { people: [] }
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .or(`full_name.ilike.%${words}%,email.ilike.%${words}%`)
        .order('full_name', { ascending: true })
        .limit(20)
      if (error) throw error
      return { people: ((data as any[]) || []).map(person) }
    }

    case 'add-student': {
      const classId = id(body.classId, 'classId')
      const userId = id(body.userId, 'userId')
      await classRow(supabase, classId)
      const { data: profile, error: profileError } = await supabase
        .from('profiles').select('id').eq('id', userId).maybeSingle()
      if (profileError) throw profileError
      if (!profile) throw new HubError('That account no longer exists on the website.', 404)
      const { data: existing, error: readError } = await supabase
        .from('class_members').select('id').eq('class_id', classId).eq('user_id', userId).maybeSingle()
      if (readError) throw readError
      if (existing) return { classId, alreadyIn: true }
      const { error } = await supabase
        .from('class_members')
        .insert({ class_id: classId, user_id: userId, role_id: await roleId(supabase, 'student') })
      if (error) throw error
      return { classId }
    }

    case 'remove-student': {
      // Only the student membership goes; a teacher of the class stays.
      const classId = id(body.classId, 'classId')
      const userId = id(body.userId, 'userId')
      await classRow(supabase, classId)
      const { error } = await supabase
        .from('class_members')
        .delete()
        .eq('class_id', classId)
        .eq('user_id', userId)
        .eq('role_id', await roleId(supabase, 'student'))
      if (error) throw error
      return { classId }
    }

    default:
      throw new HubError('Unknown action.')
  }
}

export { weekStart as mondayOf }
