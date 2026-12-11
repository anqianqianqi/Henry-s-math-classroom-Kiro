// lib/dashboard/dashboardServer.ts
// Server-side loading for /dashboard, so the page makes one request
// (/api/page-data/dashboard) instead of about thirty from the browser.
//
// The queries are the ones the page used to run itself, moved here unchanged
// and run with the signed-in reader's own client: row-level security decides
// exactly what it decided before. What changes is where the round trips happen.
// From the browser each one crossed to the US and back (from China, a few
// hundred milliseconds each, and many ran one after another); from here they
// are a few milliseconds each, next to the database.
//
// Anything that depends on the reader's browser stays in the page: which
// comments they have already seen (localStorage), the day streak (their local
// midnight), and which day a class lands on (their timezone setting).

import type { SupabaseClient } from '@supabase/supabase-js'
import { schoolDateString } from '@/lib/utils/timezone'
import { buildTodo, buildWeek, commentPreview, TODO_LOOKBACK_DAYS, type TodoItem, type WeekSummary } from '@/lib/dashboard/todo'

type Db = SupabaseClient<any>
type Row = Record<string, any>

/** Swallows a rejected optional read, the way `.catch(() => ({ data: null }))` did in the page. */
const optional = <T,>(p: PromiseLike<T>): Promise<T | { data: null }> =>
  Promise.resolve(p).catch(() => ({ data: null }))

// ─────────────────────────────────────────────────────────────────────────────
// Shapes returned to the page
// ─────────────────────────────────────────────────────────────────────────────

export interface DashboardStats {
  classesCount: number
  challengesCount: number
  pendingRequests: number
  totalScore: number
  spendableBalance: number
  taScore: number
  taBalance: number
}

export interface PetRoom {
  bgUrl: string | null
  frameUrl: string | null
  frameSlot: Row | null
  animZones: any[]
  userPhotoUrl: string | null
}

/** One challenge on the welcome card, before the page decides whether its comment is unread. */
export interface TodayChallengeRow {
  id: string
  title: string
  challenge_date: string
  /** True for today's challenges; false for older ones carried only because a teacher commented. */
  isToday: boolean
}

export interface TodayData {
  challenges: TodayChallengeRow[]
  /** challenge_id → the reader's submission id. */
  submissionByChallenge: Record<string, string>
  /** submission id → newest teacher comment time. */
  latestTeacherCommentAt: Record<string, string>
}

export interface MonthRaw {
  occurrences: Row[]
  problems: { id: string; title: string; challenge_date: string; max_points: number | null }[]
  /** challenge_id → points; present-with-null means submitted, not graded. */
  marks: Record<string, number | null>
}

export interface DashboardData {
  user: { id: string; email: string | null }
  profile: Row | null
  isTeacher: boolean
  isAdmin: boolean
  paletteId: string | null
  /** Students only; null for teachers, whose page does not show the student tiles. */
  stats: DashboardStats | null
  /** submitted_at of every challenge submission, newest first, for the streak. */
  submissionTimes: string[]
  openBubbles: number
  petRoom: PetRoom | null
  today: TodayData
  /** Students only: what to work on next, in order. Empty for teachers. */
  todo: TodoItem[]
  /** Students only: this week so far, for the progress bar over Do next. */
  week: WeekSummary | null
  /** null for teachers: their calendar carries no problems. */
  assignedChallengeIds: string[] | null
  month: MonthRaw
  classes: { id: string; name: string }[]
}

// ─────────────────────────────────────────────────────────────────────────────
// Roles
// ─────────────────────────────────────────────────────────────────────────────

export async function loadRoles(db: Db, userId: string): Promise<{ isTeacher: boolean; isAdmin: boolean }> {
  const { data: userRoles } = await db.from('user_roles').select('role_id').eq('user_id', userId).is('class_id', null)
  if (!userRoles || userRoles.length === 0) return { isTeacher: false, isAdmin: false }
  const { data: roleData } = await db.from('roles').select('name').in('id', userRoles.map((r: Row) => r.role_id))
  const teacher = roleData?.some((r: Row) => r.name === 'teacher') || false
  const admin = roleData?.some((r: Row) => r.name === 'administrator') || false
  return { isTeacher: teacher || admin, isAdmin: admin }
}

// ─────────────────────────────────────────────────────────────────────────────
// Assigned challenges (class + individual), shared by stats, today and month
// ─────────────────────────────────────────────────────────────────────────────

export async function loadAssignedChallengeIds(db: Db, classIds: string[], userId: string) {
  const [classAssignments, individual] = await Promise.all([
    classIds.length > 0
      ? db.from('challenge_assignments').select('challenge_id').in('class_id', classIds)
      : Promise.resolve({ data: [] as Row[] }),
    db.from('challenge_student_assignments').select('challenge_id').eq('student_id', userId),
  ])
  const classAssigned = ((classAssignments as any).data || []).map((a: Row) => a.challenge_id)
  const individualIds = ((individual as any).data || []).map((a: Row) => a.challenge_id)
  return {
    classAssigned: [...new Set<string>(classAssigned)],
    all: [...new Set<string>([...classAssigned, ...individualIds])],
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Student stats
// ─────────────────────────────────────────────────────────────────────────────

async function loadStudentStats(
  db: Db,
  userId: string,
  classIds: string[],
  classAssignedIds: string[],
): Promise<{ stats: DashboardStats; submissionTimes: string[] }> {
  const today = schoolDateString()
  const [submissionsForStreak, walletResult, visible] = await Promise.all([
    db.from('challenge_submissions').select('submitted_at').eq('user_id', userId).order('submitted_at', { ascending: false }),
    optional(db.from('student_wallets').select('total_earned, spendable_balance, ta_earned, ta_balance').eq('user_id', userId).single()),
    // Same count as before: challenges assigned through the student's classes, dated today or earlier.
    classAssignedIds.length > 0
      ? db.from('daily_challenges').select('id').in('id', classAssignedIds).lte('challenge_date', today)
      : Promise.resolve({ data: [] as Row[] }),
  ])

  let totalScore = 0
  let spendableBalance = 0
  let taScore = 0
  let taBalance = 0
  const wallet = (walletResult as any)?.data
  if (wallet) {
    totalScore = wallet.total_earned ?? 0
    spendableBalance = wallet.spendable_balance ?? 0
    taScore = wallet.ta_earned ?? 0
    taBalance = wallet.ta_balance ?? 0
  } else {
    // Wallet not created yet (or table missing): sum graded submissions.
    const { data: graded } = await db
      .from('challenge_submissions').select('points').eq('user_id', userId).not('points', 'is', null)
    totalScore = graded?.reduce((sum: number, s: Row) => sum + (s.points || 0), 0) || 0
    spendableBalance = totalScore
  }

  return {
    stats: {
      classesCount: classIds.length,
      challengesCount: ((visible as any).data || []).length,
      pendingRequests: 0,
      totalScore,
      spendableBalance,
      taScore,
      taBalance,
    },
    submissionTimes: ((submissionsForStreak as any).data || []).map((s: Row) => s.submitted_at),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Today's challenges (welcome card)
// ─────────────────────────────────────────────────────────────────────────────

async function loadTeacherToday(db: Db): Promise<TodayData> {
  const { data } = await db
    .from('daily_challenges').select('id, title, challenge_date')
    .eq('challenge_date', schoolDateString())
    .order('created_at', { ascending: false })
  return {
    challenges: (data || []).map((c: Row) => ({ id: c.id, title: c.title, challenge_date: c.challenge_date, isToday: true })),
    submissionByChallenge: {},
    latestTeacherCommentAt: {},
  }
}

async function loadTeacherUserIds(db: Db): Promise<string[]> {
  try {
    const { data: roles } = await db.from('roles').select('id').in('name', ['teacher', 'administrator'])
    const ids = (roles || []).map((r: Row) => r.id)
    if (ids.length === 0) return []
    const { data: rows } = await db.from('user_roles').select('user_id').in('role_id', ids).is('class_id', null)
    return [...new Set<string>((rows || []).map((r: Row) => r.user_id))]
  } catch {
    return []
  }
}

async function loadStudentToday(db: Db, userId: string, assignedIds: string[]): Promise<TodayData> {
  const empty: TodayData = { challenges: [], submissionByChallenge: {}, latestTeacherCommentAt: {} }
  if (assignedIds.length === 0) return empty
  const today = schoolDateString()

  const [submissionsResult, todayResult, teacherUserIds] = await Promise.all([
    db.from('challenge_submissions').select('id, challenge_id').in('challenge_id', assignedIds).eq('user_id', userId),
    db.from('daily_challenges').select('id, title, challenge_date').in('id', assignedIds).eq('challenge_date', today).order('created_at', { ascending: false }),
    loadTeacherUserIds(db),
  ])
  const submissions = (submissionsResult.data || []) as Row[]
  // Unchanged from before: with no submissions at all, the card stays empty.
  if (submissions.length === 0) return empty

  const submissionByChallenge: Record<string, string> = {}
  for (const s of submissions) submissionByChallenge[s.challenge_id] = s.id

  const latestTeacherCommentAt: Record<string, string> = {}
  if (teacherUserIds.length > 0) {
    const { data: comments } = await db
      .from('submission_comments').select('submission_id, created_at')
      .in('submission_id', submissions.map(s => s.id)).in('user_id', teacherUserIds)
      .order('created_at', { ascending: false })
    for (const c of (comments || []) as Row[]) {
      if (!latestTeacherCommentAt[c.submission_id]) latestTeacherCommentAt[c.submission_id] = c.created_at
    }
  }

  const todayRows = (todayResult.data || []) as Row[]
  const todayIds = new Set(todayRows.map(c => c.id))

  // Older challenges with any teacher comment. Whether the reader has seen it
  // lives in their browser, so the page filters these down and keeps ten.
  const commented = submissions
    .filter(s => latestTeacherCommentAt[s.id] && !todayIds.has(s.challenge_id))
    .map(s => s.challenge_id)
  let past: Row[] = []
  if (commented.length > 0) {
    const { data } = await db
      .from('daily_challenges').select('id, title, challenge_date')
      .in('id', commented).order('challenge_date', { ascending: false })
    past = data || []
  }

  return {
    challenges: [
      ...todayRows.map(c => ({ id: c.id, title: c.title, challenge_date: c.challenge_date, isToday: true })),
      ...past.map(c => ({ id: c.id, title: c.title, challenge_date: c.challenge_date, isToday: false })),
    ],
    submissionByChallenge,
    latestTeacherCommentAt,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Do next (student home)
// ─────────────────────────────────────────────────────────────────────────────

/** Assigned problems from the last two weeks up to today, with the reader's marks. See todo.ts. */
async function loadStudentTodo(db: Db, userId: string, assignedIds: string[]): Promise<{ todo: TodoItem[]; week: WeekSummary | null }> {
  if (assignedIds.length === 0) return { todo: [], week: null }
  const today = schoolDateString()
  try {
    const { data: problems } = await db
      .from('daily_challenges').select('id, title, challenge_date, max_points')
      .in('id', assignedIds)
      .gte('challenge_date', shiftDate(today, -TODO_LOOKBACK_DAYS))
      .lte('challenge_date', today)
    const rows = (problems || []) as Row[]
    if (rows.length === 0) return { todo: [], week: null }
    const { data: subs } = await db
      .from('challenge_submissions').select('id, challenge_id, points')
      .eq('user_id', userId).in('challenge_id', rows.map(r => r.id))
    const marks: Record<string, number | null> = {}
    const submissionOf: Record<string, string> = {}
    for (const s of (subs || []) as Row[]) {
      marks[s.challenge_id] = s.points ?? null
      if (s.id) submissionOf[s.challenge_id] = s.id
    }
    const todo = buildTodo(rows as any, marks, today)

    // The newest comment by someone else (the teacher) on each Fix row.
    const fixSubs = todo.filter(i => i.kind === 'fix' && submissionOf[i.id]).map(i => submissionOf[i.id])
    if (fixSubs.length > 0) {
      const { data: comments } = await db
        .from('submission_comments').select('submission_id, content, created_at')
        .in('submission_id', fixSubs).neq('user_id', userId)
        .order('created_at', { ascending: false })
      const newest: Record<string, string> = {}
      for (const c of (comments || []) as Row[]) {
        if (!newest[c.submission_id] && c.content) newest[c.submission_id] = c.content
      }
      for (const item of todo) {
        const note = item.kind === 'fix' ? commentPreview(newest[submissionOf[item.id]]) : undefined
        if (note) item.note = note
      }
    }
    return { todo, week: buildWeek(rows as any, marks, today) }
  } catch {
    // The list is a convenience: the calendar still shows everything.
    return { todo: [], week: null }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Calendar month
// ─────────────────────────────────────────────────────────────────────────────

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n))

/** YYYY-MM-DD shifted by whole days, in plain calendar arithmetic. */
export function shiftDate(s: string, days: number): string {
  const d = new Date(`${s}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}

export async function loadMonth(
  db: Db,
  opts: { userId: string; isTeacher: boolean; classIds: string[] | null; assignedIds: string[] | null; from: string; to: string },
): Promise<MonthRaw> {
  const { userId, isTeacher, classIds, assignedIds, from, to } = opts

  // Sessions are fetched a day wider on each side: a class stored on the 31st
  // in New York can be on the 1st for a reader in Shanghai. The page converts
  // and drops what falls outside the month.
  const occPromise = (async () => {
    if (!isTeacher && classIds && classIds.length === 0) return [] as Row[]
    let q = db
      .from('class_occurrences')
      .select('id, class_id, occurrence_date, status, series_id, start_time, end_time, timezone, classes:class_id(name, timezone)')
      .gte('occurrence_date', shiftDate(from, -1))
      .lte('occurrence_date', shiftDate(to, 1))
      .order('start_time', { ascending: true })
    if (!isTeacher && classIds) q = q.in('class_id', classIds)
    const { data } = await q
    return (data || []) as Row[]
  })()

  const problemsPromise = (async () => {
    if (isTeacher || !assignedIds || assignedIds.length === 0) {
      return { problems: [] as MonthRaw['problems'], marks: {} as MonthRaw['marks'] }
    }
    const { data: challenges } = await db
      .from('daily_challenges').select('id, title, challenge_date, max_points')
      .in('id', assignedIds).gte('challenge_date', from).lte('challenge_date', to)
    const problems = ((challenges || []) as Row[]).map(c => ({
      id: c.id, title: c.title ?? '', challenge_date: c.challenge_date, max_points: c.max_points ?? null,
    }))
    const marks: Record<string, number | null> = {}
    if (problems.length > 0) {
      const { data: subs } = await db
        .from('challenge_submissions').select('challenge_id, points')
        .eq('user_id', userId).in('challenge_id', problems.map(p => p.id))
      for (const s of (subs || []) as Row[]) marks[s.challenge_id] = s.points ?? null
    }
    return { problems, marks }
  })()

  const [occurrences, { problems, marks }] = await Promise.all([occPromise, problemsPromise])
  return { occurrences, problems, marks }
}

// ─────────────────────────────────────────────────────────────────────────────
// Pet room, open questions, class list
// ─────────────────────────────────────────────────────────────────────────────

async function loadPetRoom(db: Db, userId: string): Promise<PetRoom | null> {
  try {
    const { data: userRoom } = await db
      .from('user_pet_room').select('background_id, selected_photo_url').eq('user_id', userId).maybeSingle()
    let bgId = userRoom?.background_id ?? null
    if (!bgId) {
      const { data: def } = await db
        .from('pet_room_backgrounds').select('id').eq('is_default', true).eq('is_active', true).maybeSingle()
      bgId = def?.id ?? null
    }
    const room: PetRoom = { bgUrl: null, frameUrl: null, frameSlot: null, animZones: [], userPhotoUrl: userRoom?.selected_photo_url ?? null }
    if (bgId) {
      const [{ data: bg }, anim] = await Promise.all([
        db.from('pet_room_backgrounds').select('image_url, is_active, frame_overlay_url, frame_slot').eq('id', bgId).maybeSingle(),
        // Separate so a database without the column still gets the room.
        optional(db.from('pet_room_backgrounds').select('animation_zones').eq('id', bgId).maybeSingle()),
      ])
      if (bg?.image_url && bg.is_active) {
        room.bgUrl = bg.image_url
        room.frameUrl = bg.frame_overlay_url ?? null
        room.frameSlot = bg.frame_slot ?? null
        room.animZones = (anim as any)?.data?.animation_zones ?? []
      }
    }
    return room
  } catch {
    return null // pet room tables may not exist
  }
}

async function countOpenBubbles(db: Db, userId: string): Promise<number> {
  try {
    const { count } = await db
      .from('bubble_room_questions').select('*', { count: 'exact', head: true })
      .eq('user_id', userId).is('resolved_at', null).gt('expires_at', new Date().toISOString())
    return count ?? 0
  } catch {
    return 0
  }
}

/** Same rule as printableClasses in lib/problemSet/viewer.ts. */
async function loadClasses(db: Db, isTeacher: boolean, classIds: string[] | null) {
  if (isTeacher) {
    const { data } = await db.from('classes').select('id, name').order('name', { ascending: true })
    return (data ?? []) as { id: string; name: string }[]
  }
  if (!classIds || classIds.length === 0) return []
  const { data } = await db.from('classes').select('id, name').in('id', classIds).order('name', { ascending: true })
  return (data ?? []) as { id: string; name: string }[]
}

// ─────────────────────────────────────────────────────────────────────────────
// Everything
// ─────────────────────────────────────────────────────────────────────────────

export async function loadDashboard(
  db: Db,
  user: { id: string; email?: string | null },
  range: { from: string; to: string },
): Promise<DashboardData> {
  const userId = user.id

  // Round 1: who is this, and which classes are they in. Membership is read
  // once here; the page used to ask for it four separate times.
  const [profileResult, roles, paletteResult, membershipsResult] = await Promise.all([
    db.from('profiles').select('*').eq('id', userId).single(),
    loadRoles(db, userId),
    optional(db.from('user_book_skin_preferences').select('dashboard_palette').eq('user_id', userId).maybeSingle()),
    db.from('class_members').select('class_id').eq('user_id', userId),
  ])
  const { isTeacher, isAdmin } = roles
  const classIds = [...new Set<string>(((membershipsResult.data || []) as Row[]).map(m => m.class_id).filter(Boolean))]

  const base = {
    user: { id: userId, email: user.email ?? null },
    profile: profileResult.data ?? null,
    isTeacher,
    isAdmin,
    paletteId: (paletteResult as any)?.data?.dashboard_palette ?? null,
  }

  if (isTeacher) {
    const [today, month, classes] = await Promise.all([
      loadTeacherToday(db),
      loadMonth(db, { userId, isTeacher, classIds: null, assignedIds: null, ...range }),
      loadClasses(db, true, null),
    ])
    return {
      ...base, stats: null, submissionTimes: [], openBubbles: 0, petRoom: null,
      today, todo: [], week: null, assignedChallengeIds: null, month, classes,
    }
  }

  // Round 2: everything for a student, side by side.
  const assigned = await loadAssignedChallengeIds(db, classIds, userId)
  const [statsResult, today, todoResult, month, petRoom, openBubbles, classes] = await Promise.all([
    loadStudentStats(db, userId, classIds, assigned.classAssigned),
    loadStudentToday(db, userId, assigned.all),
    loadStudentTodo(db, userId, assigned.all),
    loadMonth(db, { userId, isTeacher, classIds, assignedIds: assigned.all, ...range }),
    loadPetRoom(db, userId),
    countOpenBubbles(db, userId),
    loadClasses(db, false, classIds),
  ])

  return {
    ...base,
    stats: statsResult.stats,
    submissionTimes: statsResult.submissionTimes,
    openBubbles,
    petRoom,
    today,
    todo: todoResult.todo,
    week: todoResult.week,
    assignedChallengeIds: assigned.all,
    month,
    classes,
  }
}

/** Just one month, for when the reader steps the calendar. */
export async function loadDashboardMonth(
  db: Db,
  userId: string,
  range: { from: string; to: string },
): Promise<MonthRaw> {
  const [{ isTeacher }, memberships] = await Promise.all([
    loadRoles(db, userId),
    db.from('class_members').select('class_id').eq('user_id', userId),
  ])
  if (isTeacher) return loadMonth(db, { userId, isTeacher, classIds: null, assignedIds: null, ...range })
  const classIds = [...new Set<string>(((memberships.data || []) as Row[]).map(m => m.class_id).filter(Boolean))]
  const assigned = await loadAssignedChallengeIds(db, classIds, userId)
  return loadMonth(db, { userId, isTeacher, classIds, assignedIds: assigned.all, ...range })
}
