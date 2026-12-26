import { describe, expect, it } from 'vitest'
import { loadLand, shiftWeeks, withShared } from '@/offline/source'
import { land as messages } from '@/lib/i18n/messages/land'
import { contrast, markStyle, styleVars, type LandStyle } from '@/lib/land/style'
import { dayOf, doNext, myWork, nextResult, practiseNext, saveResult, sessionsOf, skillRows, weekOf } from '@/lib/land/view'
import type { LandNote } from '@/lib/land/snapshot'
import type { Land, Result, Student, Work } from '@/lib/widgets/contracts'

const both = (en: string) => ({ en, zh: en })
const NOW = Date.parse('2026-12-26T12:00:00-05:00')

const land: Land = {
  format: 1, id: 'sample', name: both('Sample'), status: 'offline', subject: both('Reading'),
  timeZone: 'America/New_York', languages: ['en', 'zh'], teachers: [], unlisted: 'off',
  widgets: { talk: { on: true } }, order: ['talk'],
  skills: [{ id: 'explain', name: both('Explain') }, { id: 'words', name: both('Words') }],
  classes: [
    { id: 'c1', name: 'One', active: true, weekly: [], meetingUrl: null, sessions: [{ id: 's1', startsAt: '2026-12-25T23:30:00-05:00', endsAt: '2026-12-26T00:30:00-05:00' }] },
    { id: 'c2', name: 'Two', active: true, weekly: [], meetingUrl: null, sessions: [] },
  ],
}
const student: Student = {
  id: 'ada', name: 'Ada', language: 'en',
  joined: [{ land: 'sample', class: 'c1', from: '2026-01-01T00:00:00Z', until: null }],
}
const work = (id: string, more: Partial<Work> = {}): Work => ({
  id, land: 'sample', class: 'c1', session: null, students: null, widget: 'talk', form: null, item: id, title: id,
  status: 'open', opensAt: null, dueAt: '2026-12-28T18:00:00-05:00', closesAt: null,
  score: { kind: 'skills', outOf: null }, skills: [], assignedAt: '2026-12-20T00:00:00Z', ...more,
})
const result = (id: string, more: Partial<Result> = {}): Result => ({
  work: id, student: 'ada', land: 'sample', status: 'returned', late: false, attempts: 1, startedAt: null,
  handedInAt: null, gradedAt: null, returnedAt: null, seconds: null, score: null, facts: {}, detail: null, ...more,
})
const mine = (works: Work[], results: Result[] = [], where = land, canFinish = false) =>
  myWork(where, student, works, results, NOW, () => canFinish)

describe('a student’s homework', () => {
  it('is only what was given to this student and is open now', () => {
    const shown = mine([
      work('ok'), work('other-class', { class: 'c2' }), work('draft', { status: 'draft' }),
      work('later', { opensAt: '2027-01-01T00:00:00Z' }), work('someone-else', { students: ['ben'] }),
    ])
    expect(shown.map(m => m.work.id)).toEqual(['ok'])
  })

  it('puts the earliest due first, so past due leads', () => {
    const list = mine([work('b'), work('a', { dueAt: '2026-12-24T00:00:00Z' }), work('none', { dueAt: null })])
    expect(doNext(list).map(m => [m.work.id, m.state])).toEqual([['a', 'late'], ['b', 'todo'], ['none', 'todo']])
  })

  it('goes away with its widget, except what was handed in or may be finished', () => {
    const off = { ...land, widgets: { talk: { on: false } } }
    const works = [work('new'), work('started'), work('back')]
    const results = [result('started', { status: 'started' }), result('back')]
    expect(mine(works, results, off).map(m => m.work.id)).toEqual(['back'])
    expect(mine(works, results, off, true).map(m => m.work.id)).toEqual(['started', 'back'])
  })
})

describe('saving a try', () => {
  it('starts, hands in, and counts another try without going back a step', () => {
    const [m] = mine([work('w', { dueAt: '2026-12-26T00:00:00Z' })])
    const started = nextResult(m, 'ada', 'started', {}, NOW)!
    expect(started.status).toBe('started')
    const done = nextResult({ ...m, result: started }, 'ada', 'done', { seconds: 60, facts: { words: 3 } }, NOW)!
    expect(done).toMatchObject({ status: 'handed-in', late: true, attempts: 1, seconds: 60, facts: { words: 3 } })
    const again = nextResult({ ...m, result: { ...done, status: 'returned' } }, 'ada', 'done', {}, NOW)!
    expect(again).toMatchObject({ status: 'returned', attempts: 2 })
    expect(nextResult({ ...m, result: done }, 'ada', 'started', {}, NOW)).toBeNull()
  })

  it('ignores a step backward', () => {
    const kept = [result('w')]
    expect(saveResult(kept, result('w', { status: 'started' }))).toBe(kept)
  })
})

describe('the week and the skills', () => {
  it('use the land’s calendar, so a late lesson stays on its own day', () => {
    expect(dayOf('2026-12-26T04:30:00Z', land.timeZone)).toBe('2026-12-25')
    const week = weekOf(land, sessionsOf(land.classes), [], NOW)
    expect([week[0].day, week[6].day]).toEqual(['2026-12-20', '2026-12-26'])
    expect(week.filter(d => d.sessions.length).map(d => d.day)).toEqual(['2026-12-25'])
  })

  it('show levels only after the teacher sent them back, and name the weakest', () => {
    const score: Result['score'] = { kind: 'skills', levels: { explain: 2, words: 1 } }
    expect(skillRows(mine([work('w')], [result('w', { status: 'graded', score })]))).toEqual([])
    const back = skillRows(mine([work('w')], [result('w', { score })]))
    expect(practiseNext(land, back)?.id).toBe('words')
  })
})

describe('style', () => {
  const styles: Record<string, LandStyle | null> = {
    none: null,
    bright: { colors: { main: '#FFE52E', paper: '#ECEEF2', accent: '#101010', night: '#F5F5F5', second: '#D0D0D0' } },
    dark: { colors: { main: '#0B2A66', paper: '#101418', card: '#FFFFFF', ink: '#EEEEEE' } },
    broken: { colors: { main: 'red; } body { display: none' }, fonts: { title: 'x"; }' } },
  }

  it.each(Object.keys(styles))('can be read: %s', name => {
    const v = styleVars(styles[name])
    const pairs = [['--ink', '--paper'], ['--ink', '--card'], ['--quiet', '--paper'], ['--quiet', '--card'],
      ['--main-text', '--paper'], ['--main-text', '--card'], ['--on-main', '--main'], ['--on-accent', '--accent'],
      ['--on-night', '--night'], ['--accent-on-night', '--night']]
    for (const [text, ground] of pairs) {
      expect(contrast(v[text], v[ground]), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(Object.values(v).join()).not.toMatch(/[;{}]/)
  })

  it('has a mark for every job', () => {
    expect(markStyle(null, 'word').kind).toBe('underline')
    expect(markStyle({ marks: { word: { kind: 'circle', color: '#D911B5' } } }, 'word')).toEqual({ kind: 'circle', color: '#D911B5' })
  })
})

describe('the offline pages', () => {
  it('move made-up dates by whole weeks, so weekdays stay', () => {
    const later = NOW + 15 * 86400e3
    expect(shiftWeeks({ at: '2026-12-25T19:00:00-05:00', title: 'Dec 25' }, '2026-12-26', later))
      .toEqual({ at: '2027-01-09T00:00:00.000Z', title: 'Dec 25' })
    expect(shiftWeeks({ at: 'x' }, '2026-12-26', NOW)).toEqual({ at: 'x' })
  })

  it('refuse a folder name that leaves Teachers', async () => {
    await expect(loadLand('../Henry')).rejects.toMatchObject({ code: 'noLand' })
  })

  it('say everything in both languages', () => {
    for (const [key, text] of Object.entries(messages)) {
      expect(text.zh, key).toBeTruthy()
      expect(text.zh.match(/\{\w+\}/g)?.sort() ?? [], key).toEqual(text.en.match(/\{\w+\}/g)?.sort() ?? [])
    }
  })
})

describe('class notes offline', () => {
  const note = (id: string, session: string | null, cls = 'c1') => ({ id, class: cls, session }) as LandNote
  const ids = (samples: LandNote[], shared: LandNote[]) => withShared(samples, shared).map(n => n.id)

  it('puts a shared note in place of the sample for the same lesson only', () => {
    expect(ids([note('a', 's1'), note('b', 's2'), note('c', 's1', 'c2')], [note('real', 's1')])).toEqual(['real', 'b', 'c'])
    expect(ids([note('a', 's1')], [])).toEqual(['a'])
  })
})
