// lib/quiz/core.ts
// The rules of a mock quiz, with no database: what counts as an answer, when
// time is up, how a quiz is scored, and the statistics the teacher and the
// student see afterwards. Pure, so every rule is tested on its own
// (lib/__tests__/quizCore.test.ts); lib/quiz/server.ts does the reading and
// writing.

export const CHOICES = ['A', 'B', 'C', 'D', 'E'] as const
export type Choice = typeof CHOICES[number]

export type AnswerKind = 'choice' | 'number'
/**
 * How a number answer is typed.
 *   integer   a whole number, may be negative
 *   aime      a whole number from 0 to 999, as on the AIME
 *   decimal   a whole number or a decimal, like 2.5
 *   fraction  a whole number or a fraction, like 3/4 or -7/2
 * Equal values always count: 2/4 matches 1/2, and 0.50 matches 0.5.
 */
export type NumberType = 'integer' | 'aime' | 'decimal' | 'fraction'
export const NUMBER_TYPES: NumberType[] = ['integer', 'aime', 'decimal', 'fraction']

export const ACCENTS = ['blue', 'red', 'green', 'purple', 'orange', 'teal'] as const
export type Accent = typeof ACCENTS[number]

/** Seconds after the deadline a save is still taken, for a slow network. */
export const GRACE_SECONDS = 5

export interface Scoring { right: number; blank: number; wrong: number }

export interface QuizKey {
  position: number
  answerKind: AnswerKind
  answer: string
  numberType: NumberType | null
}

const SHAPES: Record<NumberType, RegExp> = {
  integer: /^-?\d+$/,
  aime: /^\d{1,3}$/,
  decimal: /^-?(\d+\.?\d*|\.\d+)$/,
  fraction: /^-?\d+(\/\d+)?$/,
}

/** Trimmed, with a typographic minus and spaces taken out. */
function tidy(raw: string): string {
  return raw.trim().replace(/[−–]/g, '-').replace(/\s+/g, '')
}

/** True when `raw` is a well-formed answer of this number type. */
export function isValidNumber(raw: string, type: NumberType): boolean {
  const s = tidy(raw)
  if (!SHAPES[type].test(s)) return false
  if (type === 'aime') return Number(s) <= 999
  if (type === 'fraction' && s.includes('/')) return Number(s.split('/')[1]) !== 0
  return true
}

// BigInt(…) rather than 0n literals: tsconfig targets ES2015.
const ZERO = BigInt(0)
const ONE = BigInt(1)
const TEN = BigInt(10)

function gcd(a: bigint, b: bigint): bigint {
  a = a < ZERO ? -a : a
  b = b < ZERO ? -b : b
  while (b !== ZERO) [a, b] = [b, a % b]
  return a
}

/**
 * The value of a number as "p/q" in lowest terms, or null when it is not a
 * number at all. Works for every type, so a teacher's 0.5 and a student's 1/2
 * compare equal whatever the type says.
 */
export function canonicalNumber(raw: string): string | null {
  const s = tidy(raw)
  let num: bigint
  let den: bigint
  if (/^-?\d+\/\d+$/.test(s)) {
    const [a, b] = s.split('/')
    num = BigInt(a)
    den = BigInt(b)
    if (den === ZERO) return null
  } else if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) {
    const negative = s.startsWith('-')
    const body = negative ? s.slice(1) : s
    const [whole, frac = ''] = body.split('.')
    den = ONE
    for (let i = 0; i < frac.length; i++) den *= TEN
    num = BigInt((whole || '0') + frac) * (negative ? -ONE : ONE)
  } else {
    return null
  }
  const g = gcd(num, den) || ONE
  num /= g
  den /= g
  if (num === ZERO) return '0/1'
  return `${num}/${den}`
}

/** A student's answer as stored: 'A'..'E', a typed number, or null for blank. */
export function cleanAnswer(raw: unknown, kind: AnswerKind, type: NumberType | null): string | null | 'invalid' {
  if (raw == null) return null
  if (typeof raw !== 'string') return 'invalid'
  const s = tidy(raw)
  if (!s) return null
  if (kind === 'choice') {
    const up = s.toUpperCase()
    return (CHOICES as readonly string[]).includes(up) ? up : 'invalid'
  }
  return isValidNumber(s, type || 'fraction') ? s : 'invalid'
}

export function isCorrect(given: string | null | undefined, key: QuizKey): boolean {
  if (given == null || given === '') return false
  if (key.answerKind === 'choice') return given.toUpperCase() === key.answer.toUpperCase()
  const a = canonicalNumber(given)
  return a != null && a === canonicalNumber(key.answer)
}

/** When an attempt started now must end: the time limit, cut short by the window close. */
export function deadlineFor(startedAt: Date, minutes: number, extraMinutes: number, closesAt: Date): Date {
  const byClock = startedAt.getTime() + (minutes + extraMinutes) * 60_000
  return new Date(Math.min(byClock, closesAt.getTime()))
}

/** Whether a save made at `now` is still in time. */
export function inTime(now: Date, deadline: Date): boolean {
  return now.getTime() <= deadline.getTime() + GRACE_SECONDS * 1000
}

export interface Marked {
  right: number
  wrong: number
  blank: number
  score: number
  maxScore: number
  /** position → right / wrong / blank */
  each: Record<number, 'right' | 'wrong' | 'blank'>
}

export function markAttempt(keys: QuizKey[], answers: Record<number, string | null | undefined>, scoring: Scoring): Marked {
  const out: Marked = { right: 0, wrong: 0, blank: 0, score: 0, maxScore: 0, each: {} }
  for (const key of keys) {
    const given = answers[key.position]
    let mark: 'right' | 'wrong' | 'blank'
    if (given == null || given === '') mark = 'blank'
    else mark = isCorrect(given, key) ? 'right' : 'wrong'
    out[mark]++
    out.each[key.position] = mark
  }
  out.score = round2(out.right * scoring.right + out.blank * scoring.blank + out.wrong * scoring.wrong)
  out.maxScore = round2(keys.length * scoring.right)
  return out
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

// ── Statistics ──────────────────────────────────────────────────────────

export interface AttemptForStats {
  userId: string
  handedIn: boolean
  answers: Record<number, { answer: string | null; seconds: number }>
}

export interface ProblemStats {
  position: number
  /** Handed-in attempts counted. */
  takers: number
  right: number
  pctRight: number | null
  /** Choice: A..E and blank. Number: each distinct value given (by value), and blank. */
  split: { answer: string; count: number; correct: boolean }[]
  /** The answer most often given that is wrong, or null. */
  topWrong: string | null
  avgSeconds: number | null
  /** userId lists per answer, for "who picked what". */
  who: Record<string, string[]>
}

export const BLANK = '-'

export function problemStats(keys: QuizKey[], attempts: AttemptForStats[]): ProblemStats[] {
  const done = attempts.filter(a => a.handedIn)
  return keys.map(key => {
    const counts = new Map<string, { label: string; count: number; correct: boolean }>()
    const who: Record<string, string[]> = {}
    let right = 0
    let seconds = 0
    let timed = 0
    if (key.answerKind === 'choice') {
      for (const c of CHOICES) counts.set(c, { label: c, count: 0, correct: c === key.answer.toUpperCase() })
    }
    for (const a of done) {
      const entry = a.answers[key.position]
      const given = entry?.answer ?? null
      if (entry && entry.seconds > 0) { seconds += entry.seconds; timed++ }
      const ok = isCorrect(given, key)
      if (ok) right++
      let id: string
      let label: string
      if (given == null || given === '') { id = BLANK; label = BLANK }
      else if (key.answerKind === 'choice') { id = given.toUpperCase(); label = id }
      else { id = canonicalNumber(given) ?? given; label = given }
      const slot = counts.get(id) ?? { label, count: 0, correct: ok }
      slot.count++
      counts.set(id, slot)
      ;(who[slot.label] ||= []).push(a.userId)
    }
    if (!counts.has(BLANK)) counts.set(BLANK, { label: BLANK, count: 0, correct: false })
    const split = [...counts.values()].map(c => ({ answer: c.label, count: c.count, correct: c.correct }))
    if (key.answerKind === 'number') {
      split.sort((x, y) => Number(y.correct) - Number(x.correct) || (x.answer === BLANK ? 1 : 0) - (y.answer === BLANK ? 1 : 0) || y.count - x.count)
    }
    const wrongs = split.filter(s => !s.correct && s.answer !== BLANK && s.count > 0).sort((x, y) => y.count - x.count)
    return {
      position: key.position,
      takers: done.length,
      right,
      pctRight: done.length ? Math.round((right / done.length) * 100) : null,
      split,
      topWrong: wrongs[0]?.answer ?? null,
      avgSeconds: timed ? Math.round(seconds / timed) : null,
      who,
    }
  })
}

export interface TopicResult {
  tagId: string
  right: number
  total: number
  pct: number
  level: 'needsWork' | 'ok' | 'strong'
}

/**
 * Right out of total per topic (a problem with several tags counts in each),
 * weakest first. Problems with no tags are left out.
 */
export function topicResults(
  keys: QuizKey[],
  tagsByPosition: Record<number, string[]>,
  marks: Record<number, 'right' | 'wrong' | 'blank'>,
): TopicResult[] {
  const byTag = new Map<string, { right: number; total: number }>()
  for (const key of keys) {
    for (const tag of tagsByPosition[key.position] || []) {
      const t = byTag.get(tag) ?? { right: 0, total: 0 }
      t.total++
      if (marks[key.position] === 'right') t.right++
      byTag.set(tag, t)
    }
  }
  return [...byTag.entries()]
    .map(([tagId, t]) => {
      const pct = Math.round((t.right / t.total) * 100)
      const level: TopicResult['level'] = pct >= 80 ? 'strong' : pct >= 50 ? 'ok' : 'needsWork'
      return { tagId, right: t.right, total: t.total, pct, level }
    })
    .sort((a, b) => a.pct - b.pct || b.total - a.total || a.tagId.localeCompare(b.tagId))
}

/** Where a quiz stands for a class at `now`. */
export type WindowState = 'scheduled' | 'open' | 'closed'
export function windowState(now: Date, opensAt: Date, closesAt: Date): WindowState {
  if (now < opensAt) return 'scheduled'
  if (now >= closesAt) return 'closed'
  return 'open'
}

// ── Open any time ───────────────────────────────────────────────────────

/**
 * A class window that never closes: students start the quiz whenever they
 * like, and their own clock runs from their Start. Stored as an ordinary
 * window ending in 2099, so no column or migration is needed.
 */
export const ANY_TIME_CLOSES = '2099-12-31T23:59:00.000Z'

export function isAnyTime(closesAt: string | Date | null | undefined): boolean {
  if (!closesAt) return false
  const d = new Date(closesAt)
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2099
}
