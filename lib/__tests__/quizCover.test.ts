import { describe, expect, it } from 'vitest'
import { contestName, coverLines } from '@/lib/quiz/cover'
import { quiz } from '@/lib/i18n/messages/quiz'

describe('contestName', () => {
  it('reads the test from the title first, then the badge', () => {
    expect(contestName('Mock AMC 10 #3', 'AMC 10/12')).toBe('AMC 10')
    expect(contestName('Week 4 AMC12 practice', 'AMC 10/12')).toBe('AMC 12')
    expect(contestName('Practice test', 'AMC 8')).toBe('AMC 8')
    expect(contestName('Winter mock', 'AIME')).toBe('AIME')
  })
  it('keeps the badge when the test is not specific', () => {
    expect(contestName('Practice test', 'AMC 10/12')).toBe('AMC 10/12')
    expect(contestName('AMC 10 and AMC 12 mix', 'Drill')).toBe('Drill')
    expect(contestName('Fun quiz', '')).toBe('')
  })
})

const base = { title: 'T', badge: '', minutes: 75, problemCount: 25, scoring: { right: 6, blank: 1.5, wrong: 0 } }
const keys = (lines: { key: string }[]) => lines.map(l => l.key)

describe('coverLines', () => {
  it('words an AMC 10/12 cover', () => {
    const lines = coverLines({ ...base, format: { choice: 25, number: 0, numberTypes: [] } })
    expect(keys(lines)).toContain('quiz.cover.ruleChoice')
    expect(keys(lines)).toContain('quiz.cover.ruleScoreFull')
    expect(lines[0].params).toEqual({ minutes: 75 })
    expect(lines.at(-1)!.bold).toBe(true)
  })
  it('words an AMC 8 cover with simple scoring', () => {
    const lines = coverLines({ ...base, minutes: 40, scoring: { right: 1, blank: 0, wrong: 0 }, format: { choice: 25, number: 0, numberTypes: [] } })
    expect(keys(lines)).toContain('quiz.cover.ruleScoreSimple')
  })
  it('words an AIME cover', () => {
    const lines = coverLines({ ...base, problemCount: 15, minutes: 180, scoring: { right: 1, blank: 0, wrong: 0 }, format: { choice: 0, number: 15, numberTypes: ['aime'] } })
    expect(keys(lines)).toContain('quiz.cover.ruleAime')
  })
  it('handles mixed and other number answers', () => {
    expect(keys(coverLines({ ...base, format: { choice: 20, number: 5, numberTypes: ['integer'] } }))).toContain('quiz.cover.ruleMixed')
    expect(keys(coverLines({ ...base, format: { choice: 0, number: 25, numberTypes: ['integer', 'fraction'] } }))).toContain('quiz.cover.ruleNumber')
    expect(keys(coverLines({ ...base, format: { choice: 0, number: 25, numberTypes: ['fraction'] } }))).toContain('quiz.cover.ruleFraction')
  })
  it('only uses keys that exist in both languages', () => {
    const all = [
      ...coverLines({ ...base, format: { choice: 25, number: 0, numberTypes: [] } }),
      ...coverLines({ ...base, scoring: { right: 1, blank: 0, wrong: 0 }, format: { choice: 0, number: 5, numberTypes: ['decimal'] } }),
      ...coverLines({ ...base, format: { choice: 0, number: 5, numberTypes: ['aime'] } }),
      ...coverLines({ ...base, format: { choice: 0, number: 5, numberTypes: ['integer'] } }),
    ]
    for (const { key } of all) {
      const m = (quiz as Record<string, { en: string; zh: string }>)[key]
      expect(m, key).toBeTruthy()
      expect(m.en && m.zh, key).toBeTruthy()
    }
  })
})
