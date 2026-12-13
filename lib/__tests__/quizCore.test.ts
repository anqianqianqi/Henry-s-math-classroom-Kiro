import { describe, expect, it } from 'vitest'
import {
  canonicalNumber, cleanAnswer, deadlineFor, inTime, isCorrect, isValidNumber, markAttempt,
  problemStats, topicResults, windowState, type QuizKey,
} from '@/lib/quiz/core'

const choice = (position: number, answer: string): QuizKey => ({ position, answerKind: 'choice', answer, numberType: null })
const number = (position: number, answer: string, numberType: QuizKey['numberType'] = 'fraction'): QuizKey =>
  ({ position, answerKind: 'number', answer, numberType })

describe('number answers', () => {
  it('checks the shape of each number type', () => {
    expect(isValidNumber('42', 'integer')).toBe(true)
    expect(isValidNumber('-7', 'integer')).toBe(true)
    expect(isValidNumber('4.2', 'integer')).toBe(false)
    expect(isValidNumber('999', 'aime')).toBe(true)
    expect(isValidNumber('007', 'aime')).toBe(true)
    expect(isValidNumber('1000', 'aime')).toBe(false)
    expect(isValidNumber('-1', 'aime')).toBe(false)
    expect(isValidNumber('2.50', 'decimal')).toBe(true)
    expect(isValidNumber('.5', 'decimal')).toBe(true)
    expect(isValidNumber('1/2', 'decimal')).toBe(false)
    expect(isValidNumber('3/4', 'fraction')).toBe(true)
    expect(isValidNumber('-7/2', 'fraction')).toBe(true)
    expect(isValidNumber('5', 'fraction')).toBe(true)
    expect(isValidNumber('1/0', 'fraction')).toBe(false)
    expect(isValidNumber('abc', 'fraction')).toBe(false)
  })

  it('compares by value, so equal forms count', () => {
    expect(canonicalNumber('2/4')).toBe('1/2')
    expect(canonicalNumber('0.50')).toBe('1/2')
    expect(canonicalNumber('-6/4')).toBe('-3/2')
    expect(canonicalNumber('007')).toBe('7/1')
    expect(canonicalNumber('0')).toBe('0/1')
    expect(canonicalNumber(' −3 ')).toBe('-3/1')
    expect(isCorrect('2/4', number(1, '1/2'))).toBe(true)
    expect(isCorrect('0.5', number(1, '1/2'))).toBe(true)
    expect(isCorrect('7', number(1, '007', 'aime'))).toBe(true)
    expect(isCorrect('3/4', number(1, '1/2'))).toBe(false)
  })

  it('cleans what a student sends', () => {
    expect(cleanAnswer('c', 'choice', null)).toBe('C')
    expect(cleanAnswer('F', 'choice', null)).toBe('invalid')
    expect(cleanAnswer('', 'choice', null)).toBe(null)
    expect(cleanAnswer(null, 'number', 'integer')).toBe(null)
    expect(cleanAnswer(' 12 ', 'number', 'integer')).toBe('12')
    expect(cleanAnswer('1.5', 'number', 'integer')).toBe('invalid')
    expect(cleanAnswer(12 as any, 'number', 'integer')).toBe('invalid')
  })
})

describe('the clock', () => {
  const start = new Date('2026-12-12T00:00:00Z')

  it('ends at start + minutes, or the window close if sooner', () => {
    const far = new Date('2026-12-13T00:00:00Z')
    expect(deadlineFor(start, 40, 0, far).toISOString()).toBe('2026-12-12T00:40:00.000Z')
    expect(deadlineFor(start, 40, 10, far).toISOString()).toBe('2026-12-12T00:50:00.000Z')
    const soon = new Date('2026-12-12T00:15:00Z')
    expect(deadlineFor(start, 40, 0, soon).toISOString()).toBe('2026-12-12T00:15:00.000Z')
  })

  it('takes a save a few seconds late, and refuses one after that', () => {
    const deadline = new Date('2026-12-12T00:40:00Z')
    expect(inTime(new Date('2026-12-12T00:39:59Z'), deadline)).toBe(true)
    expect(inTime(new Date('2026-12-12T00:40:04Z'), deadline)).toBe(true)
    expect(inTime(new Date('2026-12-12T00:40:06Z'), deadline)).toBe(false)
  })

  it('knows when a window is open', () => {
    const o = new Date('2026-12-12T00:00:00Z')
    const c = new Date('2026-12-13T00:00:00Z')
    expect(windowState(new Date('2026-12-11T23:00:00Z'), o, c)).toBe('scheduled')
    expect(windowState(new Date('2026-12-12T12:00:00Z'), o, c)).toBe('open')
    expect(windowState(c, o, c)).toBe('closed')
  })
})

describe('marking', () => {
  const keys = [choice(1, 'B'), choice(2, 'D'), choice(3, 'A'), number(4, '12', 'integer')]

  it('scores AMC 10/12 style: 6 right, 1.5 blank, 0 wrong', () => {
    const m = markAttempt(keys, { 1: 'B', 2: 'C', 4: '12' }, { right: 6, blank: 1.5, wrong: 0 })
    expect(m).toMatchObject({ right: 2, wrong: 1, blank: 1, score: 13.5, maxScore: 24 })
    expect(m.each).toEqual({ 1: 'right', 2: 'wrong', 3: 'blank', 4: 'right' })
  })

  it('scores AMC 8 style: 1 per right answer', () => {
    expect(markAttempt(keys, { 1: 'B', 2: 'D', 3: 'A' }, { right: 1, blank: 0, wrong: 0 }).score).toBe(3)
  })
})

describe('statistics', () => {
  const keys = [choice(1, 'B'), number(2, '1/2')]
  const attempts = [
    { userId: 'amy', handedIn: true, answers: { 1: { answer: 'B', seconds: 60 }, 2: { answer: '2/4', seconds: 120 } } },
    { userId: 'leo', handedIn: true, answers: { 1: { answer: 'C', seconds: 30 }, 2: { answer: '0.25', seconds: 0 } } },
    { userId: 'mia', handedIn: true, answers: { 1: { answer: 'C', seconds: 90 } } },
    { userId: 'ben', handedIn: false, answers: { 1: { answer: 'A', seconds: 10 } } },
  ]

  it('splits a choice problem by letter and finds the common wrong one', () => {
    const [s] = problemStats(keys, attempts)
    expect(s.takers).toBe(3)
    expect(s.right).toBe(1)
    expect(s.pctRight).toBe(33)
    expect(s.topWrong).toBe('C')
    expect(s.split.find(x => x.answer === 'C')).toEqual({ answer: 'C', count: 2, correct: false })
    expect(s.split.find(x => x.answer === 'B')?.correct).toBe(true)
    expect(s.who.C).toEqual(['leo', 'mia'])
    expect(s.avgSeconds).toBe(60)
  })

  it('groups number answers by value and counts blanks', () => {
    const [, s] = problemStats(keys, attempts)
    expect(s.right).toBe(1)
    expect(s.split[0]).toEqual({ answer: '2/4', count: 1, correct: true })
    expect(s.split.find(x => x.answer === '-')?.count).toBe(1)
    expect(s.topWrong).toBe('0.25')
    expect(s.avgSeconds).toBe(120)
  })

  it('lists topics weakest first', () => {
    const k = [choice(1, 'A'), choice(2, 'A'), choice(3, 'A')]
    const topics = topicResults(k, { 1: ['geo'], 2: ['geo', 'count'], 3: ['count'] }, { 1: 'wrong', 2: 'right', 3: 'right' })
    expect(topics.map(t => [t.tagId, t.right, t.total, t.level])).toEqual([
      ['geo', 1, 2, 'ok'],
      ['count', 2, 2, 'strong'],
    ])
  })
})

describe('open any time', () => {
  it('marks a 2099 close as any time and real dates as not', async () => {
    const { ANY_TIME_CLOSES, isAnyTime, deadlineFor } = await import('@/lib/quiz/core')
    expect(isAnyTime(ANY_TIME_CLOSES)).toBe(true)
    expect(isAnyTime('2026-12-20T21:00:00Z')).toBe(false)
    expect(isAnyTime(null)).toBe(false)
    expect(isAnyTime('nonsense')).toBe(false)
    // The student's own clock decides the deadline.
    const start = new Date('2026-12-13T10:00:00Z')
    expect(deadlineFor(start, 40, 0, new Date(ANY_TIME_CLOSES)).toISOString()).toBe('2026-12-13T10:40:00.000Z')
  })
})
