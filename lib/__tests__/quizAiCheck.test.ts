import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { memoryDb } from './helpers/memoryDb'
import { agrees, buildChoices, cleanSolve, judge, needsSecondSolve, sameKey, type Solve } from '@/lib/quiz/aiCheck'
import { checkProblem } from '@/lib/quiz/aiCheckServer'

const solve = (over: Partial<Solve> = {}): Solve => cleanSolve({
  solvable: true, hasChoices: false, letter: '', value: '12', solution: 'x', concern: '',
  traps: [{ value: '10', mistake: 'a' }, { value: '14', mistake: 'b' }, { value: '24', mistake: 'c' }, { value: '6', mistake: 'd' }],
  ...over,
})

describe('sameKey', () => {
  it('matches numbers by value and simple LaTeX fractions', () => {
    expect(sameKey('0.5')).toBe(sameKey('1/2'))
    expect(sameKey('\\frac{1}{2}')).toBe(sameKey('2/4'))
    expect(sameKey('$12$')).toBe(sameKey('12'))
    expect(sameKey('2\\sqrt{3}')).toBe(sameKey('2 \\sqrt 3'.replace(' 3', '{3}')))
  })
})

describe('judge', () => {
  it('agrees with a matching number answer', () => {
    const r = judge([solve()], { answerKind: 'number', answer: '12' })
    expect(r.verdict).toBe('agrees')
  })
  it('flags a different answer found twice', () => {
    const key = { answerKind: 'number' as const, answer: '15' }
    expect(needsSecondSolve(solve(), key)).toBe(true)
    const r = judge([solve(), solve()], key)
    expect(r.verdict).toBe('differs')
    expect(r.sameTwice).toBe(true)
    expect(r.aiValue).toBe('12')
  })
  it('uses the printed letter for a contest problem', () => {
    const s = solve({ hasChoices: true, letter: 'C' })
    expect(agrees(s, { answerKind: 'choice', answer: 'C' })).toBe(true)
    expect(judge([s, s], { answerKind: 'choice', answer: 'B' }).aiAnswer).toBe('C')
  })
  it('compares with written choice text', () => {
    const choices = { A: '10', B: '12', C: '14', D: '15', E: '18' }
    expect(judge([solve()], { answerKind: 'choice', answer: 'B', choices }).verdict).toBe('agrees')
    expect(judge([solve(), solve()], { answerKind: 'choice', answer: 'A', choices }).aiAnswer).toBe('B')
  })
  it('reports an unsolvable problem', () => {
    const s = solve({ solvable: false, concern: 'The radius is missing.' })
    const r = judge([s, s], { answerKind: 'number', answer: '12' })
    expect(r.verdict).toBe('unsolvable')
    expect(r.concern).toMatch(/radius/)
  })
  it('is unsure when a letter answer cannot be compared', () => {
    expect(judge([solve(), solve()], { answerKind: 'choice', answer: 'A' }).verdict).toBe('unsure')
  })
})

describe('cleanSolve', () => {
  it('drops traps equal to the answer or to each other', () => {
    const s = cleanSolve({ value: '12', traps: [{ value: '12' }, { value: '10' }, { value: '10.0' }, { value: '9' }] })
    expect(s.traps.map(t => t.value)).toEqual(['10', '9'])
  })
})

describe('buildChoices', () => {
  it('orders numbers from small to large and marks the right letter', () => {
    const made = buildChoices('12', ['10', '14', '24', '6'], 'seed')!
    expect(made.choices).toEqual({ A: '6', B: '10', C: '12', D: '14', E: '24' })
    expect(made.answer).toBe('C')
  })
  it('shuffles other answers the same way every time', () => {
    const a = buildChoices('2\\sqrt{3}', ['\\sqrt{3}', '3\\sqrt{2}', '4', '2\\sqrt{2}'], 'p1')!
    const b = buildChoices('2\\sqrt{3}', ['\\sqrt{3}', '3\\sqrt{2}', '4', '2\\sqrt{2}'], 'p1')!
    expect(a).toEqual(b)
    expect(a.choices[a.answer]).toBe('2\\sqrt{3}')
  })
  it('needs four different traps', () => {
    expect(buildChoices('12', ['10', '10', '14', '24'], 's')).toBeNull()
    expect(buildChoices('12', ['10', '14'], 's')).toBeNull()
  })
})

describe('checkProblem', () => {
  const B = 'bbbbbbbb-0000-4000-8000-000000000009'
  const db = () => memoryDb({
    challenge_bank: [{ id: B, title: 'Coins', description: 'How many coins?', image_url: null, henryproblem: null, updated_at: '2026-12-01' }],
  })

  it('solves twice when the first solve differs, then reuses the saved solves', async () => {
    const d: any = db()
    const solver = vi.fn(async () => solve())
    const key = { answerKind: 'number' as const, answer: '15' }
    const r = await checkProblem(d, B, key, { solve: solver })
    expect(r.verdict).toBe('differs')
    expect(solver).toHaveBeenCalledTimes(2)
    expect(d.tables.quiz_ai_checks[0].solves).toHaveLength(2)

    const again = await checkProblem(d, B, { answerKind: 'number', answer: '12' }, { solve: solver })
    expect(again.verdict).toBe('agrees')
    expect(solver).toHaveBeenCalledTimes(2)
  })

  it('solves once when the answer matches', async () => {
    const solver = vi.fn(async () => solve())
    await checkProblem(db() as any, B, { answerKind: 'number', answer: '12' }, { solve: solver })
    expect(solver).toHaveBeenCalledTimes(1)
  })
})
