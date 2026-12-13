/**
 * The contest-style cover page shown before a mock quiz starts: which test
 * name to print in big letters, and which instruction lines to show. Pure, so
 * it can be tested without a page.
 */

import type { NumberType } from './core'

export interface AnswerFormat {
  /** How many problems are answered A–E. */
  choice: number
  /** How many problems are answered with a typed number. */
  number: number
  /** The number types used, in problem order, without repeats. */
  numberTypes: NumberType[]
}

/** How a quiz's problems are answered, for the cover page's instructions. */
export function answerFormat(keys: { answerKind: string; numberType: NumberType | null }[]): AnswerFormat {
  const numberTypes: NumberType[] = []
  let choice = 0
  for (const k of keys) {
    if (k.answerKind !== 'number') { choice++; continue }
    const type = k.numberType || 'integer'
    if (!numberTypes.includes(type)) numberTypes.push(type)
  }
  return { choice, number: keys.length - choice, numberTypes }
}

export interface CoverInput {
  title: string
  badge: string
  minutes: number
  problemCount: number
  scoring: { right: number; blank: number; wrong: number }
  format: AnswerFormat
}

/** One instruction line: a message key and its placeholder values. */
export interface CoverLine {
  key: string
  params?: Record<string, string | number>
  bold?: boolean
}

function contestIn(text: string): string | null {
  if (!text) return null
  if (/\bAIME\b/i.test(text)) return 'AIME'
  // "AMC 10/12" names two tests: not specific enough on its own.
  if (/AMC\s*10\s*\/\s*12/i.test(text)) return null
  const found = new Set(Array.from(text.matchAll(/\bAMC\s*(8|10|12)(?!\d)/gi), m => m[1]))
  return found.size === 1 ? `AMC ${Array.from(found)[0]}` : null
}

/**
 * The test name for the cover: AMC 8, AMC 10, AMC 12 or AIME when the quiz
 * title or the template badge says which, otherwise the badge as written
 * (for example "AMC 10/12"), otherwise empty.
 */
export function contestName(title: string, badge: string): string {
  return contestIn(title) || contestIn(badge) || (badge || '').trim()
}

/** The instruction lines, worded for the quiz's own size, time, scoring and answer kind. */
export function coverLines(q: CoverInput): CoverLine[] {
  const lines: CoverLine[] = [{ key: 'quiz.cover.ruleClock', params: { minutes: q.minutes } }]

  const { choice, number, numberTypes } = q.format
  if (number === 0) {
    lines.push({ key: 'quiz.cover.ruleChoice', params: { count: q.problemCount } })
  } else if (choice === 0) {
    const only = numberTypes.length === 1 ? numberTypes[0] : null
    const key = only === 'aime' ? 'quiz.cover.ruleAime'
      : only === 'integer' ? 'quiz.cover.ruleInteger'
      : only === 'fraction' ? 'quiz.cover.ruleFraction'
      : only === 'decimal' ? 'quiz.cover.ruleDecimal'
      : 'quiz.cover.ruleNumber'
    lines.push({ key, params: { count: q.problemCount } })
  } else {
    lines.push({ key: 'quiz.cover.ruleMixed', params: { count: q.problemCount } })
  }

  const s = q.scoring
  if (s.blank === 0 && s.wrong === 0) {
    lines.push({ key: 'quiz.cover.ruleScoreSimple', params: { right: s.right } })
  } else {
    lines.push({ key: 'quiz.cover.ruleScoreFull', params: { right: s.right, blank: s.blank, wrong: s.wrong } })
  }

  lines.push({ key: 'quiz.cover.ruleAids' })
  lines.push({ key: 'quiz.cover.ruleFigures' })
  lines.push({ key: 'quiz.cover.ruleSkip' })
  lines.push({ key: 'quiz.cover.ruleTimeUp', params: { minutes: q.minutes } })
  lines.push({ key: 'quiz.cover.ruleHandIn', bold: true })
  return lines
}
