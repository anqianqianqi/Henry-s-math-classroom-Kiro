// lib/quiz/server.ts
// Reading and writing mock quizzes. The rules themselves are in ./core.ts.
//
// Every function here takes the SERVICE-ROLE client. The quiz tables are
// teacher-only under row-level security (see 20261222_mock_quizzes.sql), so
// the routes check who is asking first (lib/quiz/route.ts) and only then call
// in here. That is what keeps the answer key and the problems away from a
// student until their own clock is running.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { answerFormat } from './cover'
import type { AnswerFormat } from './cover'
import { cleanChoices, type Choices } from './aiCheck'
import {
  ACCENTS, ANY_TIME_CLOSES, NUMBER_TYPES, CHOICES, cleanAnswer, deadlineFor, inTime, markAttempt, problemStats, topicResults, windowState,
  type AnswerKind, type NumberType, type QuizKey, type Scoring, type WindowState, type ProblemStats, type TopicResult,
} from './core'

type Db = SupabaseClient<any>
type Row = Record<string, any>
type Lang = 'en' | 'zh'

export class QuizError extends Error {
  constructor(public code: string, public status = 400) { super(code) }
}

// ── Shapes sent to pages ────────────────────────────────────────────────

export interface QuizMeta {
  id: string
  title: string
  badge: string
  accent: string
  minutes: number
  problemCount: number
  scoring: Scoring
  /** Every student may start it any time, in a class or not (migration 20261225). */
  openToAll: boolean
}

export interface QuizProblemView {
  position: number
  answerKind: AnswerKind
  numberType: NumberType | null
  title: string
  description: string | null
  imageUrl: string | null
  henryproblem: unknown
  /** A–E text written for this quiz; null when the problem prints its own choices. */
  choices: Choices | null
}

export type AttemptStatus = 'none' | 'inProgress' | 'handedIn'

export interface StudentQuizListItem extends QuizMeta {
  opensAt: string
  closesAt: string
  state: WindowState
  attempt: AttemptStatus
  score: number | null
  maxScore: number
}

export interface StudentQuizView {
  quiz: QuizMeta
  opensAt: string
  closesAt: string
  state: WindowState
  attempt: AttemptStatus
  serverNow: string
  /** How the problems are answered, for the cover page's instructions. */
  format: AnswerFormat
  /** In progress only. */
  deadlineAt?: string
  problems?: QuizProblemView[]
  answers?: Record<number, { answer: string | null; flagged: boolean }>
}

export interface ScoreView {
  quiz: QuizMeta
  score: number
  maxScore: number
  right: number
  wrong: number
  blank: number
  autoClosed: boolean
  problems: (QuizProblemView & { given: string | null; correctAnswer: string; mark: 'right' | 'wrong' | 'blank'; tagIds: string[] })[]
  topics: (TopicResult & { name: string })[]
}

// ── Small reads ─────────────────────────────────────────────────────────


function meta(q: Row, problemCount: number): QuizMeta {
  return {
    id: q.id,
    title: q.title,
    badge: q.badge || '',
    accent: q.accent || 'blue',
    minutes: q.minutes,
    problemCount,
    scoring: { right: Number(q.points_right), blank: Number(q.points_blank), wrong: Number(q.points_wrong) },
    openToAll: !!q.open_to_all,
  }
}

/** The window an open-to-everyone quiz has: from when it was made, never closing. */
function openWindow(q: Row): Row {
  return { quiz_id: q.id, opens_at: q.created_at || new Date(0).toISOString(), closes_at: ANY_TIME_CLOSES }
}

/** Quizzes open to every student. Empty until migration 20261225 adds the column. */
async function openQuizzes(db: Db): Promise<Row[]> {
  const { data, error } = await db.from('quizzes').select('*').eq('open_to_all', true)
  if (error) return []
  return (data || []) as Row[]
}

async function loadQuiz(db: Db, quizId: string): Promise<Row> {
  const { data, error } = await db.from('quizzes').select('*').eq('id', quizId).maybeSingle()
  if (error) throw error
  if (!data) throw new QuizError('notFound', 404)
  return data
}

/** Postgres "column does not exist": the choices migration (20261224) has not run yet. */
const missingColumn = (error: any) => error?.code === '42703' || /choices/.test(error?.message || '') && /does not exist|schema cache/.test(error?.message || '')

type KeyRow = QuizKey & { bankId: string | null; choices: Choices | null }

async function loadKeys(db: Db, quizId: string): Promise<KeyRow[]> {
  const cols = 'position, bank_id, answer_kind, answer, number_type'
  let { data, error }: { data: Row[] | null; error: any } = await db.from('quiz_problems').select(`${cols}, choices`).eq('quiz_id', quizId).order('position')
  if (error && missingColumn(error)) ({ data, error } = await db.from('quiz_problems').select(cols).eq('quiz_id', quizId).order('position'))
  if (error) throw error
  return ((data || []) as Row[]).map(r => {
    const c = cleanChoices(r.choices)
    return {
      position: r.position,
      bankId: r.bank_id,
      answerKind: r.answer_kind,
      answer: r.answer,
      numberType: r.number_type,
      choices: c === 'invalid' ? null : c,
    }
  })
}

async function loadBank(db: Db, ids: string[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>()
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.length === 0) return out
  const { data, error } = await db.from('challenge_bank')
    .select('id, title, description, image_url, henryproblem, tag_ids').in('id', unique)
  if (error) throw error
  for (const r of (data || []) as Row[]) out.set(r.id, r)
  return out
}

function problemView(key: KeyRow, bank: Map<string, Row>): QuizProblemView {
  const b = key.bankId ? bank.get(key.bankId) : null
  return {
    position: key.position,
    answerKind: key.answerKind,
    numberType: key.numberType,
    title: b?.title ?? '',
    description: b?.description ?? null,
    imageUrl: b?.image_url ?? null,
    henryproblem: b?.henryproblem ?? null,
    choices: key.answerKind === 'choice' ? key.choices : null,
  }
}

async function tagNames(db: Db, tagIds: string[], lang: Lang): Promise<Record<string, string>> {
  const ids = [...new Set(tagIds)]
  if (ids.length === 0) return {}
  const { data } = await db.from('challenge_tag_names').select('tag_id, name, language').in('tag_id', ids)
  const names: Record<string, string> = {}
  for (const r of (data || []) as Row[]) {
    if (!r.name) continue
    if (r.language === lang || !names[r.tag_id]) names[r.tag_id] = r.name
  }
  return names
}

/** The student's classes that have this quiz, latest closing first. */
async function studentWindow(db: Db, userId: string, quizId: string): Promise<Row> {
  const quiz = await loadQuiz(db, quizId)
  if (quiz.open_to_all) return openWindow(quiz)
  const { data: members } = await db.from('class_members').select('class_id').eq('user_id', userId)
  const classIds = [...new Set(((members || []) as Row[]).map(m => m.class_id))]
  if (classIds.length === 0) throw new QuizError('notFound', 404)
  const { data } = await db.from('quiz_classes').select('class_id, opens_at, closes_at')
    .eq('quiz_id', quizId).in('class_id', classIds).order('closes_at', { ascending: false })
  const row = ((data || []) as Row[])[0]
  if (!row) throw new QuizError('notFound', 404)
  return row
}

async function loadAttempt(db: Db, quizId: string, userId: string): Promise<Row | null> {
  const { data } = await db.from('quiz_attempts').select('*').eq('quiz_id', quizId).eq('user_id', userId).maybeSingle()
  return data ?? null
}

async function loadAnswers(db: Db, attemptIds: string[]): Promise<Row[]> {
  if (attemptIds.length === 0) return []
  const { data } = await db.from('quiz_answers').select('*').in('attempt_id', attemptIds)
  return (data || []) as Row[]
}

function attemptStatus(a: Row | null): AttemptStatus {
  if (!a) return 'none'
  return a.handed_in_at ? 'handedIn' : 'inProgress'
}

// ── Closing and marking ─────────────────────────────────────────────────

/** Mark an attempt and record it as handed in. `auto` = the clock did it. */
export async function closeAttempt(db: Db, attempt: Row, quiz: Row, auto: boolean, now = new Date()): Promise<Row> {
  const keys = await loadKeys(db, quiz.id)
  const answers = await loadAnswers(db, [attempt.id])
  const given: Record<number, string | null> = {}
  for (const a of answers) given[a.position] = a.answer
  const marked = markAttempt(keys, given, meta(quiz, keys.length).scoring)
  const handedAt = auto ? new Date(Math.min(now.getTime(), new Date(attempt.deadline_at).getTime())) : now
  const patch = {
    handed_in_at: attempt.handed_in_at ?? handedAt.toISOString(),
    auto_closed: attempt.handed_in_at ? attempt.auto_closed : auto,
    score: marked.score,
    right_count: marked.right,
    wrong_count: marked.wrong,
    blank_count: marked.blank,
  }
  const { data, error } = await db.from('quiz_attempts').update(patch).eq('id', attempt.id).select('*').single()
  if (error) throw error
  return data
}

/** Close the attempt if its time ran out. Returns it as it now stands. */
async function closeIfExpired(db: Db, attempt: Row | null, quiz: Row, now = new Date()): Promise<Row | null> {
  if (!attempt || attempt.handed_in_at) return attempt
  if (inTime(now, new Date(attempt.deadline_at))) return attempt
  return closeAttempt(db, attempt, quiz, true, now)
}

/** Every attempt whose time ran out, closed. For the daily cron; returns how many. */
export async function sweepExpired(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 10_000).toISOString()
  const { data } = await db.from('quiz_attempts').select('*').is('handed_in_at', null).lt('deadline_at', cutoff).limit(500)
  const rows = (data || []) as Row[]
  const quizzes = new Map<string, Row>()
  for (const a of rows) {
    if (!quizzes.has(a.quiz_id)) quizzes.set(a.quiz_id, await loadQuiz(db, a.quiz_id))
    await closeAttempt(db, a, quizzes.get(a.quiz_id)!, true, now)
  }
  return rows.length
}

// ── Student ─────────────────────────────────────────────────────────────

export async function studentQuizList(db: Db, userId: string, now = new Date()): Promise<StudentQuizListItem[]> {
  const { data: members } = await db.from('class_members').select('class_id').eq('user_id', userId)
  const classIds = [...new Set(((members || []) as Row[]).map(m => m.class_id))]
  const { data: windows } = classIds.length
    ? await db.from('quiz_classes').select('quiz_id, opens_at, closes_at').in('class_id', classIds)
    : { data: [] as Row[] }
  const byQuiz = new Map<string, Row>()
  for (const w of (windows || []) as Row[]) {
    const prev = byQuiz.get(w.quiz_id)
    if (!prev || w.closes_at > prev.closes_at) byQuiz.set(w.quiz_id, w)
  }
  // Open to everyone wins over a class's dated window.
  for (const q of await openQuizzes(db)) byQuiz.set(q.id, openWindow(q))
  const quizIds = [...byQuiz.keys()]
  if (quizIds.length === 0) return []
  const [{ data: quizzes }, { data: counts }, { data: attempts }] = await Promise.all([
    db.from('quizzes').select('*').in('id', quizIds),
    db.from('quiz_problems').select('quiz_id').in('quiz_id', quizIds),
    db.from('quiz_attempts').select('*').eq('user_id', userId).in('quiz_id', quizIds),
  ])
  const countBy = new Map<string, number>()
  for (const c of (counts || []) as Row[]) countBy.set(c.quiz_id, (countBy.get(c.quiz_id) || 0) + 1)
  const attemptBy = new Map<string, Row>()
  for (const a of (attempts || []) as Row[]) attemptBy.set(a.quiz_id, a)

  const items: StudentQuizListItem[] = []
  for (const q of (quizzes || []) as Row[]) {
    const w = byQuiz.get(q.id)!
    let attempt = attemptBy.get(q.id) ?? null
    attempt = await closeIfExpired(db, attempt, q, now)
    const m = meta(q, countBy.get(q.id) || 0)
    const state = windowState(now, new Date(w.opens_at), new Date(w.closes_at))
    if (state === 'scheduled') continue // not shown until it opens
    items.push({
      ...m,
      opensAt: w.opens_at,
      closesAt: w.closes_at,
      state,
      attempt: attemptStatus(attempt),
      score: attempt?.handed_in_at ? Number(attempt.score) : null,
      maxScore: m.problemCount * m.scoring.right,
    })
  }
  // Open and not handed in first, then newest.
  const rank = (i: StudentQuizListItem) => (i.state === 'open' && i.attempt !== 'handedIn' ? 0 : 1)
  return items.sort((a, b) => rank(a) - rank(b) || b.closesAt.localeCompare(a.closesAt))
}

export async function studentQuizView(db: Db, userId: string, quizId: string, now = new Date()): Promise<StudentQuizView> {
  const quiz = await loadQuiz(db, quizId)
  const w = await studentWindow(db, userId, quizId)
  const keys = await loadKeys(db, quizId)
  const attempt = await closeIfExpired(db, await loadAttempt(db, quizId, userId), quiz, now)
  const state = windowState(now, new Date(w.opens_at), new Date(w.closes_at))
  if (state === 'scheduled') throw new QuizError('notFound', 404)
  const view: StudentQuizView = {
    quiz: meta(quiz, keys.length),
    opensAt: w.opens_at,
    closesAt: w.closes_at,
    state,
    attempt: attemptStatus(attempt),
    serverNow: now.toISOString(),
    format: answerFormat(keys),
  }
  if (attempt && !attempt.handed_in_at) {
    const bank = await loadBank(db, keys.map(k => k.bankId!).filter(Boolean))
    const answers = await loadAnswers(db, [attempt.id])
    view.deadlineAt = attempt.deadline_at
    view.problems = keys.map(k => problemView(k, bank))
    view.answers = {}
    for (const a of answers) view.answers[a.position] = { answer: a.answer, flagged: !!a.flagged }
  }
  return view
}

export async function startQuiz(db: Db, userId: string, quizId: string, now = new Date()): Promise<StudentQuizView> {
  const quiz = await loadQuiz(db, quizId)
  const w = await studentWindow(db, userId, quizId)
  if (windowState(now, new Date(w.opens_at), new Date(w.closes_at)) !== 'open') throw new QuizError('notOpen', 409)
  const existing = await loadAttempt(db, quizId, userId)
  if (!existing) {
    const deadline = deadlineFor(now, quiz.minutes, 0, new Date(w.closes_at))
    const { error } = await db.from('quiz_attempts').insert({
      quiz_id: quizId,
      user_id: userId,
      class_id: w.class_id,
      started_at: now.toISOString(),
      deadline_at: deadline.toISOString(),
    })
    // 23505: a second tab pressed Start at the same moment; the first one stands.
    if (error && error.code !== '23505') throw error
  }
  return studentQuizView(db, userId, quizId, now)
}

export interface SaveInput { position: number; answer?: unknown; flagged?: unknown; seconds?: unknown }

export async function saveAnswer(db: Db, userId: string, quizId: string, input: SaveInput, now = new Date()): Promise<{ saved: true }> {
  const quiz = await loadQuiz(db, quizId)
  const attempt = await loadAttempt(db, quizId, userId)
  if (!attempt) throw new QuizError('notStarted', 409)
  if (attempt.handed_in_at) throw new QuizError('handedIn', 409)
  if (!inTime(now, new Date(attempt.deadline_at))) {
    await closeAttempt(db, attempt, quiz, true, now)
    throw new QuizError('timeUp', 409)
  }
  const keys = await loadKeys(db, quizId)
  const key = keys.find(k => k.position === Number(input.position))
  if (!key) throw new QuizError('badPosition')

  const { data: prev } = await db.from('quiz_answers').select('*')
    .eq('attempt_id', attempt.id).eq('position', key.position).maybeSingle()
  const row: Row = {
    attempt_id: attempt.id,
    position: key.position,
    answer: prev?.answer ?? null,
    flagged: prev?.flagged ?? false,
    seconds_spent: prev?.seconds_spent ?? 0,
    saved_at: now.toISOString(),
  }
  if (input.answer !== undefined) {
    const clean = cleanAnswer(input.answer, key.answerKind, key.numberType)
    if (clean === 'invalid') throw new QuizError('badAnswer')
    row.answer = clean
  }
  if (input.flagged !== undefined) row.flagged = !!input.flagged
  const secs = Number(input.seconds)
  // Time on this problem since the last save, capped so one stuck tab cannot skew the average.
  if (Number.isFinite(secs) && secs > 0) row.seconds_spent += Math.min(Math.round(secs), 900)
  const { error } = await db.from('quiz_answers').upsert(row, { onConflict: 'attempt_id,position' })
  if (error) throw error
  return { saved: true }
}

export async function handIn(db: Db, userId: string, quizId: string, now = new Date()): Promise<{ handedIn: true }> {
  const quiz = await loadQuiz(db, quizId)
  const attempt = await loadAttempt(db, quizId, userId)
  if (!attempt) throw new QuizError('notStarted', 409)
  if (!attempt.handed_in_at) {
    const late = !inTime(now, new Date(attempt.deadline_at))
    await closeAttempt(db, attempt, quiz, late, now)
  }
  return { handedIn: true }
}

async function buildScore(db: Db, quiz: Row, attempt: Row, lang: Lang): Promise<ScoreView> {
  const keys = await loadKeys(db, quiz.id)
  const bank = await loadBank(db, keys.map(k => k.bankId!).filter(Boolean))
  const answers = await loadAnswers(db, [attempt.id])
  const given: Record<number, string | null> = {}
  for (const a of answers) given[a.position] = a.answer
  const m = meta(quiz, keys.length)
  const marked = markAttempt(keys, given, m.scoring)
  const tags: Record<number, string[]> = {}
  for (const k of keys) tags[k.position] = (k.bankId && bank.get(k.bankId)?.tag_ids) || []
  const topics = topicResults(keys, tags, marked.each)
  const names = await tagNames(db, topics.map(t => t.tagId), lang)
  return {
    quiz: m,
    score: marked.score,
    maxScore: marked.maxScore,
    right: marked.right,
    wrong: marked.wrong,
    blank: marked.blank,
    autoClosed: !!attempt.auto_closed,
    problems: keys.map(k => ({
      ...problemView(k, bank),
      given: given[k.position] ?? null,
      correctAnswer: k.answer,
      mark: marked.each[k.position],
      tagIds: tags[k.position],
    })),
    topics: topics.filter(t => names[t.tagId]).map(t => ({ ...t, name: names[t.tagId] })),
  }
}

/** The student's own result. Only after they handed in (or the clock did). */
export async function studentScore(db: Db, userId: string, quizId: string, lang: Lang, now = new Date()): Promise<ScoreView> {
  const quiz = await loadQuiz(db, quizId)
  await studentWindow(db, userId, quizId)
  const attempt = await closeIfExpired(db, await loadAttempt(db, quizId, userId), quiz, now)
  if (!attempt || !attempt.handed_in_at) throw new QuizError('notHandedIn', 409)
  return buildScore(db, quiz, attempt, lang)
}

// ── Teacher ─────────────────────────────────────────────────────────────

export interface TeacherQuizListItem extends QuizMeta {
  classes: { classId: string; name: string; opensAt: string; closesAt: string; state: WindowState }[]
  handedIn: number
  started: number
  avgScore: number | null
  updatedAt: string
}

export async function teacherQuizList(db: Db, now = new Date()): Promise<TeacherQuizListItem[]> {
  const { data: quizzes } = await db.from('quizzes').select('*').order('updated_at', { ascending: false }).limit(300)
  const rows = (quizzes || []) as Row[]
  const ids = rows.map(q => q.id)
  if (ids.length === 0) return []
  const [{ data: probs }, { data: windows }, { data: attempts }] = await Promise.all([
    db.from('quiz_problems').select('quiz_id').in('quiz_id', ids),
    db.from('quiz_classes').select('*').in('quiz_id', ids),
    db.from('quiz_attempts').select('quiz_id, handed_in_at, score').in('quiz_id', ids),
  ])
  const classIds = [...new Set(((windows || []) as Row[]).map(w => w.class_id))]
  const { data: classes } = classIds.length
    ? await db.from('classes').select('id, name').in('id', classIds)
    : { data: [] as Row[] }
  const className = new Map(((classes || []) as Row[]).map(c => [c.id, c.name]))
  return rows.map(q => {
    const count = ((probs || []) as Row[]).filter(p => p.quiz_id === q.id).length
    const mine = ((attempts || []) as Row[]).filter(a => a.quiz_id === q.id)
    const done = mine.filter(a => a.handed_in_at)
    return {
      ...meta(q, count),
      classes: ((windows || []) as Row[]).filter(w => w.quiz_id === q.id).map(w => ({
        classId: w.class_id,
        name: className.get(w.class_id) || '',
        opensAt: w.opens_at,
        closesAt: w.closes_at,
        state: windowState(now, new Date(w.opens_at), new Date(w.closes_at)),
      })),
      handedIn: done.length,
      started: mine.length,
      avgScore: done.length ? Math.round((done.reduce((s, a) => s + Number(a.score || 0), 0) / done.length) * 10) / 10 : null,
      updatedAt: q.updated_at,
    }
  })
}

export interface TeacherStudentRow {
  userId: string
  name: string
  classId: string
  status: AttemptStatus
  attemptId: string | null
  startedAt: string | null
  deadlineAt: string | null
  handedInAt: string | null
  autoClosed: boolean
  extraMinutes: number
  score: number | null
  right: number | null
  blank: number | null
  minutesUsed: number | null
  /** Handed in only: what they gave per problem, and seconds spent on it. */
  answers: Record<number, { answer: string | null; seconds: number }>
}

export interface TeacherQuizDetail {
  quiz: QuizMeta & { templateId: string | null; studioKey: string | null }
  problems: (QuizProblemView & { bankId: string | null; answer: string; tagIds: string[] })[]
  classes: { classId: string; name: string; opensAt: string; closesAt: string; state: WindowState }[]
  students: TeacherStudentRow[]
  stats: ProblemStats[]
  topics: (TopicResult & { name: string })[]
  serverNow: string
}

function personName(p: Row | undefined): string {
  if (!p) return ''
  const full = [p.first_name, p.last_name].filter(Boolean).join(' ')
  return p.nickname || full || p.full_name || p.email || ''
}

export async function teacherQuizDetail(db: Db, quizId: string, lang: Lang, now = new Date()): Promise<TeacherQuizDetail> {
  const quiz = await loadQuiz(db, quizId)
  const keys = await loadKeys(db, quizId)
  const bank = await loadBank(db, keys.map(k => k.bankId!).filter(Boolean))
  const { data: windows } = await db.from('quiz_classes').select('*').eq('quiz_id', quizId)
  const wins = (windows || []) as Row[]
  const classIds = wins.map(w => w.class_id)
  const [{ data: classes }, { data: members }, { data: attemptRows }, { data: studentRole }] = await Promise.all([
    classIds.length ? db.from('classes').select('id, name').in('id', classIds) : Promise.resolve({ data: [] as Row[] }),
    classIds.length ? db.from('class_members').select('class_id, user_id, role_id').in('class_id', classIds) : Promise.resolve({ data: [] as Row[] }),
    db.from('quiz_attempts').select('*').eq('quiz_id', quizId),
    db.from('roles').select('id').eq('name', 'student').maybeSingle(),
  ])
  const className = new Map(((classes || []) as Row[]).map(c => [c.id, c.name]))

  // Close anyone whose clock ran out, so Live and Results agree with the students.
  const attempts: Row[] = []
  for (const a of (attemptRows || []) as Row[]) attempts.push((await closeIfExpired(db, a, quiz, now))!)
  const attemptBy = new Map(attempts.map(a => [a.user_id, a]))

  const studentRoleId = (studentRole as Row | null)?.id
  const roster = new Map<string, string>()
  for (const m of (members || []) as Row[]) {
    if (studentRoleId && m.role_id !== studentRoleId) continue
    if (!roster.has(m.user_id)) roster.set(m.user_id, m.class_id)
  }
  for (const a of attempts) if (!roster.has(a.user_id)) roster.set(a.user_id, a.class_id)
  const userIds = [...roster.keys()]
  const { data: profiles } = userIds.length
    ? await db.from('profiles').select('id, nickname, first_name, last_name, full_name, email').in('id', userIds)
    : { data: [] as Row[] }
  const profile = new Map(((profiles || []) as Row[]).map(p => [p.id, p]))

  const answers = await loadAnswers(db, attempts.map(a => a.id))
  const answersBy = new Map<string, Record<number, { answer: string | null; seconds: number }>>()
  for (const a of answers) {
    const map = answersBy.get(a.attempt_id) || {}
    map[a.position] = { answer: a.answer, seconds: a.seconds_spent || 0 }
    answersBy.set(a.attempt_id, map)
  }

  const students: TeacherStudentRow[] = userIds.map(uid => {
    const a = attemptBy.get(uid)
    const used = a?.handed_in_at
      ? Math.max(1, Math.round((new Date(a.handed_in_at).getTime() - new Date(a.started_at).getTime()) / 60000))
      : null
    return {
      userId: uid,
      name: personName(profile.get(uid)),
      classId: roster.get(uid)!,
      status: attemptStatus(a ?? null),
      attemptId: a?.id ?? null,
      startedAt: a?.started_at ?? null,
      deadlineAt: a?.deadline_at ?? null,
      handedInAt: a?.handed_in_at ?? null,
      autoClosed: !!a?.auto_closed,
      extraMinutes: a?.extra_minutes ?? 0,
      score: a?.handed_in_at ? Number(a.score) : null,
      right: a?.handed_in_at ? a.right_count : null,
      blank: a?.handed_in_at ? a.blank_count : null,
      minutesUsed: used,
      answers: a?.handed_in_at ? answersBy.get(a.id) || {} : {},
    }
  }).sort((x, y) => (y.score ?? -1) - (x.score ?? -1) || x.name.localeCompare(y.name))

  const stats = problemStats(keys, attempts.map(a => ({
    userId: a.user_id,
    handedIn: !!a.handed_in_at,
    answers: answersBy.get(a.id) || {},
  })))

  // Class topics: every handed-in answer counted against its problem's tags.
  const tags: Record<number, string[]> = {}
  for (const k of keys) tags[k.position] = (k.bankId && bank.get(k.bankId)?.tag_ids) || []
  const totals = new Map<string, { right: number; total: number }>()
  for (const s of stats) {
    for (const tag of tags[s.position] || []) {
      const t = totals.get(tag) ?? { right: 0, total: 0 }
      t.right += s.right
      t.total += s.takers
      totals.set(tag, t)
    }
  }
  const names = await tagNames(db, [...totals.keys(), ...Object.values(tags).flat()], lang)
  const topics = [...totals.entries()].filter(([id, t]) => t.total > 0 && names[id]).map(([tagId, t]) => {
    const pct = Math.round((t.right / t.total) * 100)
    return { tagId, name: names[tagId], right: t.right, total: t.total, pct, level: (pct >= 80 ? 'strong' : pct >= 50 ? 'ok' : 'needsWork') as TopicResult['level'] }
  }).sort((a, b) => a.pct - b.pct)

  return {
    quiz: { ...meta(quiz, keys.length), templateId: quiz.template_id, studioKey: quiz.studio_key },
    problems: keys.map(k => ({ ...problemView(k, bank), bankId: k.bankId, answer: k.answer, tagIds: tags[k.position] })),
    classes: wins.map(w => ({
      classId: w.class_id,
      name: className.get(w.class_id) || '',
      opensAt: w.opens_at,
      closesAt: w.closes_at,
      state: windowState(now, new Date(w.opens_at), new Date(w.closes_at)),
    })),
    students,
    stats,
    topics,
    serverNow: now.toISOString(),
  }
}

// ── Saving a quiz (site and Studio) ─────────────────────────────────────

export interface QuizInput {
  title: string
  templateId?: string | null
  badge?: string
  accent?: string
  minutes?: number
  scoring?: Partial<Scoring>
  /** choices: A–E text for the quiz; undefined keeps what the quiz had for that problem (the Studio never sends it). */
  problems: { bankId: string; answerKind?: AnswerKind; answer: string; numberType?: NumberType | null; choices?: Choices | null }[]
  classes: { classId: string; opensAt: string; closesAt: string }[]
  studioKey?: string | null
  /** undefined keeps what the quiz had. */
  openToAll?: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Checks a quiz before saving. Returns a sentence code for the first problem found. */
export function validateQuizInput(input: any): QuizInput | string {
  if (!input || typeof input !== 'object') return 'badBody'
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  if (!title) return 'noTitle'
  if (!Array.isArray(input.problems) || input.problems.length === 0) return 'noProblems'
  if (input.problems.length > 100) return 'tooManyProblems'
  const problems: QuizInput['problems'] = []
  for (const p of input.problems) {
    if (!p || typeof p.bankId !== 'string' || !UUID.test(p.bankId)) return 'badProblem'
    const kind: AnswerKind = p.answerKind === 'number' ? 'number' : 'choice'
    const type: NumberType | null = kind === 'number'
      ? (NUMBER_TYPES.includes(p.numberType) ? p.numberType : 'fraction')
      : null
    const answer = cleanAnswer(typeof p.answer === 'number' ? String(p.answer) : p.answer, kind, type)
    // A blank answer is allowed in a draft (no classes yet), so the AI check can fill it in later.
    if (answer === 'invalid') return 'missingAnswer'
    let choices: Choices | null | undefined
    if (p.choices !== undefined) {
      const c = cleanChoices(p.choices)
      if (c === 'invalid') return 'badChoices'
      choices = kind === 'choice' ? c : null
    }
    problems.push({ bankId: p.bankId, answerKind: kind, answer: answer ?? '', numberType: type, ...(choices !== undefined ? { choices } : {}) })
  }
  const classes: QuizInput['classes'] = []
  for (const c of Array.isArray(input.classes) ? input.classes : []) {
    if (!c || typeof c.classId !== 'string' || !UUID.test(c.classId)) return 'badClass'
    const o = new Date(c.opensAt)
    const cl = new Date(c.closesAt)
    if (isNaN(o.getTime()) || isNaN(cl.getTime()) || cl <= o) return 'badWindow'
    classes.push({ classId: c.classId, opensAt: o.toISOString(), closesAt: cl.toISOString() })
  }
  const minutes = input.minutes == null ? undefined : Number(input.minutes)
  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 600)) return 'badMinutes'
  const templateId = typeof input.templateId === 'string' && UUID.test(input.templateId) ? input.templateId : null
  return {
    title,
    templateId,
    badge: typeof input.badge === 'string' ? input.badge.slice(0, 40) : undefined,
    accent: (ACCENTS as readonly string[]).includes(input.accent) ? input.accent : undefined,
    minutes,
    scoring: input.scoring && typeof input.scoring === 'object' ? {
      right: numOr(input.scoring.right), blank: numOr(input.scoring.blank), wrong: numOr(input.scoring.wrong),
    } : undefined,
    problems,
    classes,
    studioKey: typeof input.studioKey === 'string' && input.studioKey.trim() ? input.studioKey.trim().slice(0, 200) : null,
    ...(typeof input.openToAll === 'boolean' ? { openToAll: input.openToAll } : {}),
  }
}

function numOr(v: unknown): number | undefined {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? undefined : n
}

/**
 * Create or update a quiz. `quizId` updates that one; otherwise a matching
 * studioKey updates the Studio's earlier upload; otherwise a new quiz.
 * Settings not given come from the template. When answers change after
 * students handed in, everyone is marked again.
 */
export async function saveQuiz(db: Db, userId: string, input: QuizInput, quizId?: string | null): Promise<{ id: string; created: boolean }> {
  let existing: Row | null = null
  if (quizId) existing = await loadQuiz(db, quizId)
  else if (input.studioKey) {
    const { data } = await db.from('quizzes').select('*').eq('studio_key', input.studioKey).maybeSingle()
    existing = data ?? null
  }
  // A blank answer keeps the one the quiz already has for that problem (set on the
  // website, perhaps by the AI check); a class can only get a quiz with every answer.
  const oldKeys = existing ? await loadKeys(db, existing.id) : []
  const oldBy = new Map(oldKeys.filter(k => k.bankId).map(k => [k.bankId!, k]))
  const merged = input.problems.map(p => {
    const old = oldBy.get(p.bankId)
    if (p.answer || !old?.answer) return p
    return { ...p, answerKind: old.answerKind, answer: old.answer, numberType: old.numberType,
      ...(p.choices === undefined && old.choices ? { choices: old.choices } : {}) }
  })
  const openToAll = input.openToAll ?? !!(existing as Row | null)?.open_to_all
  if ((input.classes.length || openToAll) && merged.some(p => !p.answer)) throw new QuizError('missingAnswer', 400)

  let template: Row | null = null
  if (input.templateId) {
    const { data } = await db.from('quiz_templates').select('*').eq('id', input.templateId).maybeSingle()
    template = data ?? null
  }
  const base = existing ?? {}
  const row: Row = {
    title: input.title,
    template_id: input.templateId ?? (base as Row).template_id ?? null,
    badge: input.badge ?? template?.badge ?? (base as Row).badge ?? '',
    accent: input.accent ?? template?.accent ?? (base as Row).accent ?? 'blue',
    minutes: input.minutes ?? template?.minutes ?? (base as Row).minutes ?? 40,
    points_right: input.scoring?.right ?? template?.points_right ?? (base as Row).points_right ?? 1,
    points_blank: input.scoring?.blank ?? template?.points_blank ?? (base as Row).points_blank ?? 0,
    points_wrong: input.scoring?.wrong ?? template?.points_wrong ?? (base as Row).points_wrong ?? 0,
    studio_key: input.studioKey ?? (base as Row).studio_key ?? null,
    updated_at: new Date().toISOString(),
  }
  // Only written when it is on or changing, so saving works before migration 20261225.
  if (openToAll || (existing as Row | null)?.open_to_all) row.open_to_all = openToAll

  // Open to everyone needs migration 20261225; say so rather than fail with a database error.
  const noOpenColumn = (error: any) => 'open_to_all' in row && (error?.code === '42703' || error?.code === 'PGRST204'
    || /open_to_all/.test(error?.message || ''))
  let id: string
  if (existing) {
    id = existing.id
    const { error } = await db.from('quizzes').update(row).eq('id', id)
    if (error) throw noOpenColumn(error) ? new QuizError('needsOpenSql', 409) : error
  } else {
    const { data, error } = await db.from('quizzes').insert({ ...row, created_by: userId }).select('id').single()
    if (error) throw noOpenColumn(error) ? new QuizError('needsOpenSql', 409) : error
    id = data.id
  }

  // Problems: replace the list. Choices not sent are kept from the old list, by problem.
  const oldChoices = new Map<string, Choices>()
  for (const k of oldKeys) if (k.bankId && k.choices) oldChoices.set(k.bankId, k.choices)
  const rows = merged.map((p, i) => {
    const choices = p.choices !== undefined ? p.choices : (p.answerKind || 'choice') === 'choice' ? oldChoices.get(p.bankId) ?? null : null
    return {
      quiz_id: id,
      position: i + 1,
      bank_id: p.bankId,
      answer_kind: p.answerKind || 'choice',
      answer: p.answer,
      number_type: p.numberType ?? null,
      ...(choices ? { choices } : {}),
    }
  })
  const { error: delErr } = await db.from('quiz_problems').delete().eq('quiz_id', id)
  if (delErr) throw delErr
  const { error: insErr } = await db.from('quiz_problems').insert(rows)
  if (insErr) {
    if (!missingColumn(insErr)) throw insErr
    // Choices need migration 20261224; save the rest so the quiz is not left empty, then say so.
    const { error: retry } = await db.from('quiz_problems').insert(rows.map(({ choices: _c, ...r }: Row) => r))
    if (retry) throw retry
    throw new QuizError('needsChoicesSql', 409)
  }

  // Classes: replace the list.
  const { error: delC } = await db.from('quiz_classes').delete().eq('quiz_id', id)
  if (delC) throw delC
  if (input.classes.length) {
    const { error } = await db.from('quiz_classes').insert(input.classes.map(c => ({
      quiz_id: id, class_id: c.classId, opens_at: c.opensAt, closes_at: c.closesAt,
    })))
    if (error) throw error
  }

  if (existing) await remarkQuiz(db, id)
  return { id, created: !existing }
}

/** Mark every handed-in attempt again, after a fixed answer key or a scoring change. */
export async function remarkQuiz(db: Db, quizId: string): Promise<void> {
  const quiz = await loadQuiz(db, quizId)
  const { data } = await db.from('quiz_attempts').select('*').eq('quiz_id', quizId).not('handed_in_at', 'is', null)
  for (const a of (data || []) as Row[]) await closeAttempt(db, a, quiz, !!a.auto_closed)
}

export async function deleteQuiz(db: Db, quizId: string): Promise<void> {
  const { error } = await db.from('quizzes').delete().eq('id', quizId)
  if (error) throw error
}

/** Give one student more time. Reopens an auto-closed attempt if the new deadline is still ahead. */
export async function addTime(db: Db, attemptId: string, minutes: number, now = new Date()): Promise<void> {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) throw new QuizError('badMinutes')
  const { data: a } = await db.from('quiz_attempts').select('*').eq('id', attemptId).maybeSingle()
  if (!a) throw new QuizError('notFound', 404)
  const quiz = await loadQuiz(db, a.quiz_id)
  const { data: w } = await db.from('quiz_classes').select('closes_at')
    .eq('quiz_id', a.quiz_id).eq('class_id', a.class_id).maybeSingle()
  const extra = (a.extra_minutes || 0) + minutes
  // A teacher's extra time may run past the window close.
  const closes = new Date(Math.max(new Date(w?.closes_at ?? a.deadline_at).getTime(), new Date(a.started_at).getTime() + (quiz.minutes + extra) * 60000))
  const deadline = deadlineFor(new Date(a.started_at), quiz.minutes, extra, closes)
  const patch: Row = { extra_minutes: extra, deadline_at: deadline.toISOString() }
  if (a.handed_in_at && a.auto_closed && deadline > now) {
    Object.assign(patch, { handed_in_at: null, auto_closed: false, score: null, right_count: null, wrong_count: null, blank_count: null })
  }
  const { error } = await db.from('quiz_attempts').update(patch).eq('id', attemptId)
  if (error) throw error
}

/** Remove a student's attempt and answers so they can start again. */
export async function resetAttempt(db: Db, attemptId: string): Promise<void> {
  const { error } = await db.from('quiz_attempts').delete().eq('id', attemptId)
  if (error) throw error
}

// ── Templates ───────────────────────────────────────────────────────────

export interface QuizTemplate {
  id: string
  name: string
  badge: string
  accent: string
  problemCount: number
  minutes: number
  scoring: Scoring
  answerKind: AnswerKind
  numberType: NumberType | null
  isBuiltin: boolean
}

function templateOut(r: Row): QuizTemplate {
  return {
    id: r.id,
    name: r.name,
    badge: r.badge || '',
    accent: r.accent || 'blue',
    problemCount: r.problem_count,
    minutes: r.minutes,
    scoring: { right: Number(r.points_right), blank: Number(r.points_blank), wrong: Number(r.points_wrong) },
    answerKind: r.answer_kind,
    numberType: r.number_type,
    isBuiltin: !!r.is_builtin,
  }
}

export async function listTemplates(db: Db): Promise<QuizTemplate[]> {
  const { data, error } = await db.from('quiz_templates').select('*').order('is_builtin', { ascending: false }).order('name')
  if (error) throw error
  return ((data || []) as Row[]).map(templateOut)
}

export function validateTemplate(input: any): Row | string {
  if (!input || typeof input !== 'object') return 'badBody'
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : ''
  if (!name) return 'noTitle'
  const count = Number(input.problemCount)
  const minutes = Number(input.minutes)
  if (!Number.isInteger(count) || count < 1 || count > 100) return 'badCount'
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) return 'badMinutes'
  const s = input.scoring || {}
  const right = Number(s.right)
  const blank = Number(s.blank ?? 0)
  const wrong = Number(s.wrong ?? 0)
  if (![right, blank, wrong].every(Number.isFinite) || right <= 0) return 'badScoring'
  const kind: AnswerKind = input.answerKind === 'number' ? 'number' : 'choice'
  return {
    name,
    badge: typeof input.badge === 'string' ? input.badge.trim().slice(0, 40) : '',
    accent: (ACCENTS as readonly string[]).includes(input.accent) ? input.accent : 'blue',
    problem_count: count,
    minutes,
    points_right: right,
    points_blank: blank,
    points_wrong: wrong,
    answer_kind: kind,
    number_type: kind === 'number' ? (NUMBER_TYPES.includes(input.numberType) ? input.numberType : 'integer') : null,
  }
}

export async function saveTemplate(db: Db, userId: string, row: Row, id?: string | null): Promise<QuizTemplate> {
  const now = new Date().toISOString()
  const q = id
    ? db.from('quiz_templates').update({ ...row, updated_at: now }).eq('id', id).select('*').single()
    : db.from('quiz_templates').insert({ ...row, created_by: userId }).select('*').single()
  const { data, error } = await q
  if (error) throw error
  return templateOut(data)
}

export async function deleteTemplate(db: Db, id: string): Promise<void> {
  const { error } = await db.from('quiz_templates').delete().eq('id', id)
  if (error) throw error
}

export { CHOICES }
