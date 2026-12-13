/**
 * AI answer check and trap choices for the quiz builder. Pure parts only:
 * the prompt, cleaning the model's reply, comparing it with the teacher's
 * answer, and turning a correct value plus trap values into A–E choices.
 *
 * The model solves each problem on its own, without seeing the teacher's
 * answer, so agreement means something. When it disagrees it solves once more;
 * two matching disagreements are a strong hint the key is wrong.
 */

import { CHOICES, canonicalNumber, type AnswerKind, type Choice, type NumberType } from './core'

export type Choices = Record<Choice, string>

/** What the model returns for one solve. */
export interface Solve {
  /** False when the problem cannot be solved as written (missing info, contradiction, unreadable). */
  solvable: boolean
  /** True when the problem itself prints answer choices A–E. */
  hasChoices: boolean
  /** The letter, when the problem prints choices; otherwise ''. */
  letter: string
  /** The final value, as short as possible (12, 3/4, 2.5, 2\sqrt{3}). */
  value: string
  /** A short worked solution, a few lines. */
  solution: string
  /** One sentence on anything wrong or unclear in the problem; '' when none. */
  concern: string
  /** Wrong answers a student is likely to reach, each with the slip that leads to it. */
  traps: { value: string; mistake: string }[]
}

export type Verdict = 'agrees' | 'differs' | 'unsolvable' | 'unsure'

/** What the quiz builder shows for one problem. */
export interface CheckResult {
  verdict: Verdict
  /** The AI's answer as it would be entered: a letter or a value. */
  aiAnswer: string
  /** The AI's value, also when it answered with a letter. */
  aiValue: string
  /** How many of the solves reached aiAnswer (1 or 2). */
  sameTwice: boolean
  hasChoices: boolean
  solution: string
  concern: string
  traps: { value: string; mistake: string }[]
}

export const SOLVE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['solvable', 'hasChoices', 'letter', 'value', 'solution', 'concern', 'traps'],
  properties: {
    solvable: { type: 'boolean' },
    hasChoices: { type: 'boolean' },
    letter: { type: 'string', enum: ['', ...CHOICES] },
    value: { type: 'string' },
    solution: { type: 'string' },
    concern: { type: 'string' },
    traps: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['value', 'mistake'],
        properties: { value: { type: 'string' }, mistake: { type: 'string' } },
      },
    },
  },
} as const

export function solvePrompt(text: string, hasImage: boolean): string {
  return [
    'You are checking a problem for a timed AMC/AIME-style math quiz. Solve it yourself, carefully, and verify your answer a second way if you can.',
    '',
    'Reply with:',
    '- solvable: false only if the problem cannot be solved as written: information is missing, it contradicts itself, it has no answer or more than one answer, or the text/picture is unreadable.',
    '- hasChoices: true if the problem itself lists answer choices (A) to (E).',
    '- letter: the correct choice letter when hasChoices is true, otherwise "".',
    '- value: the final answer as a short value: an integer, a fraction like 3/4, a decimal, or a short LaTeX expression like 2\\sqrt{3}. No units, no words.',
    '- solution: a short solution in at most 6 short lines, plain text with simple LaTeX.',
    '- concern: one short sentence if anything is wrong, ambiguous or unusual (typo, missing condition, picture needed but missing, two answers fit). Otherwise "".',
    '- traps: exactly 4 different WRONG answers a student is likely to get, each from a real common slip on this problem (off-by-one, forgot a case, counted twice, wrong formula, stopped one step early, sign error). Each value in the same form as the answer, never equal to it. mistake: a few words naming the slip.',
    '',
    hasImage ? 'The problem is in the picture; the text below may only be a title or a rough copy.' : '',
    'Problem:',
    text || '(see picture)',
  ].filter(line => line !== '').join('\n')
}

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')

/** Tidy a model reply into a Solve, dropping anything malformed. */
export function cleanSolve(raw: any): Solve {
  const value = clip(raw?.value, 120)
  const seen = new Set([sameKey(value)])
  const traps: Solve['traps'] = []
  for (const tr of Array.isArray(raw?.traps) ? raw.traps : []) {
    const v = clip(tr?.value, 120)
    const k = sameKey(v)
    if (!v || seen.has(k)) continue
    seen.add(k)
    traps.push({ value: v, mistake: clip(tr?.mistake, 160) })
    if (traps.length === 4) break
  }
  const letter = clip(raw?.letter, 1).toUpperCase()
  return {
    solvable: raw?.solvable !== false,
    hasChoices: !!raw?.hasChoices,
    letter: (CHOICES as readonly string[]).includes(letter) ? letter : '',
    value,
    solution: clip(raw?.solution, 1500),
    concern: clip(raw?.concern, 400),
    traps,
  }
}

/** A key for "same answer": numbers by value, anything else by its letters and digits. */
export function sameKey(v: string): string {
  const s = (v || '').trim().replace(/^\$+|\$+$/g, '')
  const plain = s.replace(/\\[dt]?frac\{(-?[\d.]+)\}\{(-?[\d.]+)\}/g, '$1/$2').replace(/[\s,]/g, '')
  const n = canonicalNumber(plain)
  if (n != null) return `n:${n}`
  return `s:${s.toLowerCase().replace(/\\left|\\right|[\s{}$]/g, '')}`
}

export interface TeacherKey {
  answerKind: AnswerKind
  answer: string
  numberType?: NumberType | null
  choices?: Choices | null
}

/** The answer the AI would enter for this problem: its letter for a printed-choice problem, else its value. */
function aiAnswerFor(s: Solve, key: TeacherKey): string {
  if (key.answerKind === 'choice' && s.hasChoices && s.letter) return s.letter
  if (key.answerKind === 'choice' && key.choices) {
    const hit = CHOICES.find(c => key.choices![c] && sameKey(key.choices![c]) === sameKey(s.value))
    if (hit) return hit
  }
  return s.value
}

/** Does this solve agree with the teacher's key? null when it cannot be told. */
export function agrees(s: Solve, key: TeacherKey): boolean | null {
  if (!key.answer) return null
  if (key.answerKind === 'number') return s.value ? sameKey(s.value) === sameKey(key.answer) : null
  if (s.hasChoices && s.letter) return s.letter === key.answer.toUpperCase()
  const text = key.choices?.[key.answer.toUpperCase() as Choice]
  if (text && s.value) return sameKey(text) === sameKey(s.value)
  return null
}

/** Combine one or two solves into what the builder shows. */
export function judge(solves: Solve[], key: TeacherKey): CheckResult {
  const first = solves[0]
  const last = solves[solves.length - 1]
  const base = {
    aiAnswer: aiAnswerFor(last, key),
    aiValue: last.value,
    hasChoices: first.hasChoices,
    solution: last.solution,
    concern: first.concern || last.concern,
    traps: first.traps.length >= last.traps.length ? first.traps : last.traps,
  }
  const sameTwice = solves.length > 1 && sameKey(solves[0].value) === sameKey(solves[1].value)
  if (solves.every(s => !s.solvable)) return { ...base, verdict: 'unsolvable', sameTwice }
  const votes = solves.map(s => agrees(s, key))
  if (votes.some(v => v === true)) {
    // One of two solves agreeing still counts as agreeing, but the second, different answer is worth a look.
    const match = solves[votes.indexOf(true)]
    return { ...base, aiAnswer: aiAnswerFor(match, key), aiValue: match.value, solution: match.solution, verdict: 'agrees', sameTwice: solves.length > 1 && votes.every(v => v === true) }
  }
  if (votes.every(v => v === false)) return { ...base, verdict: 'differs', sameTwice }
  return { ...base, verdict: 'unsure', sameTwice }
}

/** Should the first solve be checked by a second one? */
export function needsSecondSolve(first: Solve, key: TeacherKey): boolean {
  return !first.solvable || agrees(first, key) !== true
}

/** A small, stable hash so the same problem always gets the same letter order. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * A–E choices from the correct value and four traps. Numeric choices go in
 * increasing order, as on the AMC; otherwise a stable shuffle by seed.
 * Returns null when there are not four different traps.
 */
export function buildChoices(correct: string, traps: string[], seed: string): { choices: Choices; answer: Choice } | null {
  const values = [correct, ...traps.slice(0, 4)].map(v => v.trim())
  if (values.length < 5 || values.some(v => !v)) return null
  if (new Set(values.map(sameKey)).size < 5) return null
  const nums = values.map(v => numericValue(v))
  let order: number[]
  if (nums.every(n => n != null)) {
    order = [0, 1, 2, 3, 4].sort((a, b) => nums[a]! - nums[b]!)
  } else {
    let h = hash(seed + correct)
    order = [0, 1, 2, 3, 4]
    for (let i = order.length - 1; i > 0; i--) {
      h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
      const j = h % (i + 1)
      ;[order[i], order[j]] = [order[j], order[i]]
    }
  }
  const choices = {} as Choices
  let answer: Choice = 'A'
  order.forEach((src, i) => {
    choices[CHOICES[i]] = values[src]
    if (src === 0) answer = CHOICES[i]
  })
  return { choices, answer }
}

function numericValue(v: string): number | null {
  const key = sameKey(v)
  if (!key.startsWith('n:')) return null
  const [p, q] = key.slice(2).split('/')
  const n = Number(p) / (q ? Number(q) : 1)
  return Number.isFinite(n) ? n : null
}

/** Validates choices sent by the builder: all five letters, short non-empty text. */
export function cleanChoices(raw: unknown): Choices | null | 'invalid' {
  if (raw == null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'invalid'
  const out = {} as Choices
  for (const c of CHOICES) {
    const v = (raw as any)[c]
    if (typeof v !== 'string' || !v.trim() || v.length > 300) return 'invalid'
    out[c] = v.trim()
  }
  return out
}
