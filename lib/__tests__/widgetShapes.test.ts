import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkShape } from '@/lib/widgets/checkShape'
import { isOn, type Land, type Result, type WidgetAbout } from '@/lib/widgets/contracts'

const both = (en: string, zh: string) => ({ en, zh })

const about: WidgetAbout = {
  format: 1, id: 'word', version: '1.0.0', kind: 'feature',
  name: both('Word', '单词'), description: both('One word.', '一个单词。'), turnOff: both('It hides.', '会隐藏。'),
  forms: [], needs: [], settings: [], web: { classSection: true }, app: { group: 'classes', tabs: ['word'] },
  score: 'none', facts: [], whenOff: { started: 'stop' }, owns: { tables: [], folders: [] },
}

const land: Land = {
  format: 1, id: 'sample', name: both('Sample', '示例'), status: 'offline', subject: both('Reading', '阅读'),
  timeZone: 'America/New_York', languages: ['en', 'zh'], teachers: [{ id: 't1', name: 'Teacher', role: 'owner' }],
  unlisted: 'off', widgets: { word: { on: true }, shop: { on: false } }, order: ['word'], skills: [],
  classes: [{ id: 'c1', name: 'Class', active: true, weekly: [{ day: 1, starts: '19:00', minutes: 60 }], meetingUrl: null, sessions: [] }],
}

const result: Result = {
  work: 'w1', student: 's1', land: 'sample', status: 'graded', late: false, attempts: 2,
  startedAt: '2026-12-26T09:00:00-05:00', handedInAt: '2026-12-26T09:10:00-05:00', gradedAt: null, returnedAt: null,
  seconds: 600, score: { kind: 'skills', levels: { explain: 2 } }, facts: { words: 5 }, detail: null,
}

describe('the shared shapes', () => {
  it('accept what the types allow', () => {
    expect(checkShape('widget', about)).toEqual([])
    expect(checkShape('land', land)).toEqual([])
    expect(checkShape('results', { format: 1, results: [result] })).toEqual([])
  })

  it('name what is wrong', () => {
    expect(checkShape('widget', { ...about, name: { en: 'Word' } })).toEqual(['widget.name.zh is missing'])
    expect(checkShape('land', { ...land, email: 'x' })).toEqual(['land.email is not part of the shape'])
    expect(checkShape('land', { ...land, format: 2 })).toEqual(['land.format must be one of 1'])
    // Facts are numbers and yes/no, so a student's words can never end up in them.
    expect(checkShape('results', { format: 1, results: [{ ...result, facts: { said: 'hello' } }] })).toHaveLength(1)
  })
})

describe('isOn', () => {
  it('follows the land, then its rule for widgets it does not list', () => {
    expect([isOn(land, 'word'), isOn(land, 'shop'), isOn(land, 'pet')]).toEqual([true, false, false])
    expect(isOn({ ...land, unlisted: 'on' }, 'pet')).toBe(true)
    expect(isOn({ ...land, unlisted: 'on' }, 'shop')).toBe(false)
  })
})

describe('widget packages', () => {
  const root = join(process.cwd(), 'widgets')
  const packages = existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : []

  it('each describe themselves in the shared shape, under their own id', () => {
    const problems = packages.flatMap(name => {
      const described = JSON.parse(readFileSync(join(root, name, 'widget.json'), 'utf8'))
      const wrongId = described.id === name ? [] : [`the id is ${described.id}`]
      return [...checkShape('widget', described), ...wrongId].map(p => `${name}: ${p}`)
    })
    expect(problems).toEqual([])
  })
})
