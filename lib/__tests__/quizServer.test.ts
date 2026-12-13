import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { memoryDb } from './helpers/memoryDb'
import {
  addTime, handIn, saveAnswer, saveQuiz, startQuiz, studentQuizList, studentQuizView, studentScore,
  sweepExpired, teacherQuizDetail, validateQuizInput,
} from '@/lib/quiz/server'

const T = 'aaaaaaaa-0000-4000-8000-000000000001'
const AMY = 'aaaaaaaa-0000-4000-8000-0000000000a1'
const LEO = 'aaaaaaaa-0000-4000-8000-0000000000a2'
const OUT = 'aaaaaaaa-0000-4000-8000-0000000000a3'
const CLASS = 'cccccccc-0000-4000-8000-000000000001'
const B1 = 'bbbbbbbb-0000-4000-8000-000000000001'
const B2 = 'bbbbbbbb-0000-4000-8000-000000000002'
const B3 = 'bbbbbbbb-0000-4000-8000-000000000003'

const at = (s: string) => new Date(`2026-12-12T${s}Z`)

function setup() {
  return memoryDb({
    class_members: [
      { class_id: CLASS, user_id: AMY, role_id: 'r-student' },
      { class_id: CLASS, user_id: LEO, role_id: 'r-student' },
      { class_id: CLASS, user_id: T, role_id: 'r-teacher' },
    ],
    roles: [{ id: 'r-student', name: 'student' }, { id: 'r-teacher', name: 'teacher' }],
    classes: [{ id: CLASS, name: 'Fri AMC 8' }],
    profiles: [{ id: AMY, nickname: 'Amy' }, { id: LEO, nickname: 'Leo' }],
    challenge_bank: [
      { id: B1, title: 'Coins', description: 'How many coins?', tag_ids: ['geo'], henryproblem: { source_basename: 'coins' } },
      { id: B2, title: 'Triangle', description: 'Area?', tag_ids: ['geo', 'count'] },
      { id: B3, title: 'Ages', description: 'Ratio?', tag_ids: ['count'] },
    ],
    challenge_tag_names: [
      { tag_id: 'geo', language: 'en', name: 'Geometry' },
      { tag_id: 'count', language: 'en', name: 'Counting' },
    ],
  }, { quiz_attempts: [['quiz_id', 'user_id']], quizzes: [['studio_key']] })
}

async function makeQuiz(db: any) {
  const input = validateQuizInput({
    title: 'AMC 8 Practice 3',
    minutes: 40,
    scoring: { right: 6, blank: 1.5, wrong: 0 },
    problems: [
      { bankId: B1, answerKind: 'choice', answer: 'b' },
      { bankId: B2, answerKind: 'number', answer: '1/2', numberType: 'fraction' },
      { bankId: B3, answerKind: 'choice', answer: 'D' },
    ],
    classes: [{ classId: CLASS, opensAt: '2026-12-12T00:00:00Z', closesAt: '2026-12-12T12:00:00Z' }],
  })
  if (typeof input === 'string') throw new Error(input)
  return (await saveQuiz(db, T, input)).id
}

describe('validateQuizInput', () => {
  it('refuses a blank answer once classes are set, or the wrong kind of number', () => {
    const base = { title: 'Q', problems: [{ bankId: B1, answer: '' }], classes: [] }
    // A draft with no classes may keep blank answers for the AI check to fill.
    expect(typeof validateQuizInput(base)).toBe('object')
    expect(validateQuizInput({ ...base, problems: [{ bankId: B1, answerKind: 'number', numberType: 'aime', answer: '1000' }] })).toBe('missingAnswer')
    expect(validateQuizInput({ ...base, problems: [{ bankId: B1, answer: 'C' }], classes: [{ classId: CLASS, opensAt: '2026-12-12T10:00:00Z', closesAt: '2026-12-12T09:00:00Z' }] })).toBe('badWindow')
    expect(validateQuizInput({ ...base, title: ' ' })).toBe('noTitle')
  })
})

describe('a student taking a quiz', () => {
  let db: any
  let quizId: string
  beforeEach(async () => { db = setup(); quizId = await makeQuiz(db) })

  it('hides the problems until Start, then sets the deadline on the server', async () => {
    const before = await studentQuizView(db, AMY, quizId, at('01:00:00'))
    expect(before.attempt).toBe('none')
    expect(before.problems).toBeUndefined()

    const started = await startQuiz(db, AMY, quizId, at('01:00:00'))
    expect(started.attempt).toBe('inProgress')
    expect(started.deadlineAt).toBe('2026-12-12T01:40:00.000Z')
    expect(started.problems).toHaveLength(3)
    expect(JSON.stringify(started)).not.toContain('"answer":"B"') // no answer key in what a student gets

    // Pressing Start again does not restart the clock.
    const again = await startQuiz(db, AMY, quizId, at('01:20:00'))
    expect(again.deadlineAt).toBe('2026-12-12T01:40:00.000Z')
  })

  it('cuts the clock short at the window close', async () => {
    const v = await startQuiz(db, AMY, quizId, at('11:50:00'))
    expect(v.deadlineAt).toBe('2026-12-12T12:00:00.000Z')
  })

  it('will not start outside the window, or for a student not in the class', async () => {
    await expect(startQuiz(db, AMY, quizId, at('12:30:00'))).rejects.toMatchObject({ code: 'notOpen' })
    await expect(startQuiz(db, OUT, quizId, at('01:00:00'))).rejects.toMatchObject({ code: 'notFound' })
  })

  it('saves answers, refuses one after time is up, and closes the attempt', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await saveAnswer(db, AMY, quizId, { position: 1, answer: 'B', seconds: 30 }, at('01:05:00'))
    await saveAnswer(db, AMY, quizId, { position: 2, answer: '2/4' }, at('01:10:00'))
    await saveAnswer(db, AMY, quizId, { position: 2, flagged: true, seconds: 20 }, at('01:11:00'))
    await expect(saveAnswer(db, AMY, quizId, { position: 3, answer: 'Z' }, at('01:12:00'))).rejects.toMatchObject({ code: 'badAnswer' })
    await expect(saveAnswer(db, AMY, quizId, { position: 3, answer: 'D' }, at('01:41:00'))).rejects.toMatchObject({ code: 'timeUp' })

    const a = db.tables.quiz_attempts[0]
    expect(a.handed_in_at).toBe('2026-12-12T01:40:00.000Z')
    expect(a.auto_closed).toBe(true)
    expect(a.score).toBe(13.5) // 2 right x 6 + 1 blank x 1.5
    const ans2 = db.tables.quiz_answers.find((x: any) => x.position === 2)
    expect(ans2).toMatchObject({ answer: '2/4', flagged: true, seconds_spent: 20 })
  })

  it('hands in on request, then shows the score with topics to work on', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await expect(studentScore(db, AMY, quizId, 'en', at('01:01:00'))).rejects.toMatchObject({ code: 'notHandedIn' })
    await saveAnswer(db, AMY, quizId, { position: 1, answer: 'A' }, at('01:02:00'))
    await saveAnswer(db, AMY, quizId, { position: 3, answer: 'D' }, at('01:03:00'))
    await handIn(db, AMY, quizId, at('01:04:00'))
    const s = await studentScore(db, AMY, quizId, 'en', at('01:05:00'))
    expect(s).toMatchObject({ score: 7.5, maxScore: 18, right: 1, wrong: 1, blank: 1, autoClosed: false })
    expect(s.problems.map(p => [p.mark, p.correctAnswer])).toEqual([['wrong', 'B'], ['blank', '1/2'], ['right', 'D']])
    expect(s.topics.map(t => [t.name, t.right, t.total])).toEqual([['Geometry', 0, 2], ['Counting', 1, 2]])

    const list = await studentQuizList(db, AMY, at('01:05:00'))
    expect(list[0]).toMatchObject({ attempt: 'handedIn', score: 7.5, maxScore: 18 })
  })

  it('closes a forgotten attempt when anyone next looks, or on the daily sweep', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await startQuiz(db, LEO, quizId, at('01:00:00'))
    const v = await studentQuizView(db, AMY, quizId, at('02:00:00'))
    expect(v.attempt).toBe('handedIn')
    expect(await sweepExpired(db, at('02:00:00'))).toBe(1)
    expect(db.tables.quiz_attempts.every((a: any) => a.handed_in_at)).toBe(true)
  })

  it('lets a teacher give more time, reopening an auto-closed attempt', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await studentQuizView(db, AMY, quizId, at('01:41:00')) // auto closes
    const a = db.tables.quiz_attempts[0]
    expect(a.handed_in_at).not.toBeNull()
    await addTime(db, a.id, 5, at('01:42:00'))
    expect(a.deadline_at).toBe('2026-12-12T01:45:00.000Z')
    expect(a.handed_in_at).toBeNull()
  })

  it('gives the teacher live status, per-problem splits and class topics', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await saveAnswer(db, AMY, quizId, { position: 1, answer: 'B' }, at('01:01:00'))
    await handIn(db, AMY, quizId, at('01:02:00'))
    await startQuiz(db, LEO, quizId, at('01:00:00'))
    await saveAnswer(db, LEO, quizId, { position: 1, answer: 'C' }, at('01:01:00'))

    const d = await teacherQuizDetail(db, quizId, 'en', at('01:03:00'))
    expect(d.students.map(s => [s.name, s.status])).toEqual([['Amy', 'handedIn'], ['Leo', 'inProgress']])
    expect(d.stats[0]).toMatchObject({ takers: 1, right: 1, pctRight: 100 })
    expect(d.problems[0].answer).toBe('B')
    expect(d.topics.find(t => t.name === 'Geometry')).toMatchObject({ right: 1, total: 2 })
  })

  it('marks everyone again when the teacher fixes an answer', async () => {
    await startQuiz(db, AMY, quizId, at('01:00:00'))
    await saveAnswer(db, AMY, quizId, { position: 1, answer: 'A' }, at('01:01:00'))
    await handIn(db, AMY, quizId, at('01:02:00'))
    expect(db.tables.quiz_attempts[0].right_count).toBe(0)
    const fixed = validateQuizInput({
      title: 'AMC 8 Practice 3',
      problems: [
        { bankId: B1, answer: 'A' },
        { bankId: B2, answerKind: 'number', answer: '1/2', numberType: 'fraction' },
        { bankId: B3, answer: 'D' },
      ],
      classes: [{ classId: CLASS, opensAt: '2026-12-12T00:00:00Z', closesAt: '2026-12-12T12:00:00Z' }],
    })
    await saveQuiz(db, T, fixed as any, quizId)
    expect(db.tables.quiz_attempts[0].right_count).toBe(1)
  })
})

describe('written A–E choices', () => {
  it('saves them, shows them to students, and keeps them when the Studio sends the quiz again', async () => {
    const db: any = setup()
    const choices = { A: '10', B: '12', C: '14', D: '15', E: '18' }
    const first = validateQuizInput({
      title: 'Q', studioKey: 'studio-1',
      problems: [{ bankId: B1, answerKind: 'choice', answer: 'B', choices }, { bankId: B2, answerKind: 'choice', answer: 'A' }],
      classes: [{ classId: CLASS, opensAt: '2026-12-12T00:00:00Z', closesAt: '2026-12-12T12:00:00Z' }],
    })
    if (typeof first === 'string') throw new Error(first)
    const { id } = await saveQuiz(db, T, first)
    expect(db.tables.quiz_problems.find((r: any) => r.bank_id === B1).choices).toEqual(choices)

    // The Studio never sends choices: they stay.
    const again = validateQuizInput({
      title: 'Q', studioKey: 'studio-1',
      problems: [{ bankId: B2, answerKind: 'choice', answer: 'A' }, { bankId: B1, answerKind: 'choice', answer: 'B' }],
      classes: [{ classId: CLASS, opensAt: '2026-12-12T00:00:00Z', closesAt: '2026-12-12T12:00:00Z' }],
    })
    if (typeof again === 'string') throw new Error(again)
    await saveQuiz(db, T, again)
    expect(db.tables.quiz_problems.find((r: any) => r.bank_id === B1).choices).toEqual(choices)

    await startQuiz(db, AMY, id, at('01:00:00'))
    const view = await studentQuizView(db, AMY, id, at('01:01:00'))
    expect(view.problems![1].choices).toEqual(choices)
    expect(view.problems![0].choices).toBeNull()
  })

  it('refuses a choice with no text', () => {
    expect(validateQuizInput({ title: 'Q', classes: [], problems: [{ bankId: B1, answer: 'A', choices: { A: '1', B: '', C: '3', D: '4', E: '5' } }] })).toBe('badChoices')
  })
})

describe('blank answers from the Studio', () => {
  it('keep the answers already set on the website, and block classes until every answer is set', async () => {
    const db: any = setup()
    const win = [{ classId: CLASS, opensAt: '2026-12-12T00:00:00Z', closesAt: '2026-12-12T12:00:00Z' }]
    const draft = validateQuizInput({ title: 'Q', studioKey: 's-2', classes: [], problems: [{ bankId: B1, answer: '' }, { bankId: B2, answer: '' }] })
    if (typeof draft === 'string') throw new Error(draft)
    const { id } = await saveQuiz(db, T, draft)

    // Website (or AI) fills B1 only; the Studio sends blanks again with a class: refused, nothing lost.
    const site = validateQuizInput({ title: 'Q', classes: [], problems: [{ bankId: B1, answer: 'C' }, { bankId: B2, answer: '' }] })
    if (typeof site === 'string') throw new Error(site)
    await saveQuiz(db, T, site, id)
    const withClass = validateQuizInput({ title: 'Q', studioKey: 's-2', classes: win, problems: [{ bankId: B1, answer: '' }, { bankId: B2, answer: '' }] })
    if (typeof withClass === 'string') throw new Error(withClass)
    await expect(saveQuiz(db, T, withClass)).rejects.toMatchObject({ code: 'missingAnswer' })
    expect(db.tables.quiz_problems.find((r: any) => r.bank_id === B1).answer).toBe('C')

    // Once B2 has its answer too, the Studio's blank re-send keeps both and the class gets it.
    const done = validateQuizInput({ title: 'Q', classes: [], problems: [{ bankId: B1, answer: 'C' }, { bankId: B2, answerKind: 'number', answer: '7', numberType: 'integer' }] })
    if (typeof done === 'string') throw new Error(done)
    await saveQuiz(db, T, done, id)
    await saveQuiz(db, T, withClass)
    const rows = db.tables.quiz_problems.filter((r: any) => r.quiz_id === id)
    expect(rows.map((r: any) => r.answer)).toEqual(['C', '7'])
    expect(db.tables.quiz_classes.filter((c: any) => c.quiz_id === id)).toHaveLength(1)
  })
})

describe('open to everyone', () => {
  it('lets a student in no class see and start it any time, with their own clock', async () => {
    const db = setup()
    const input = validateQuizInput({
      title: 'Practice', minutes: 30, openToAll: true,
      problems: [{ bankId: B1, answerKind: 'choice', answer: 'A' }], classes: [],
    })
    if (typeof input === 'string') throw new Error(input)
    const { id } = await saveQuiz(db, T, input)
    const list = await studentQuizList(db, OUT, at('05:00:00'))
    expect(list.map(q => q.id)).toEqual([id])
    expect(list[0].state).toBe('open')
    expect(list[0].openToAll).toBe(true)
    const started = await startQuiz(db, OUT, id, at('05:00:00'))
    expect(started.deadlineAt).toBe(at('05:30:00').toISOString())
  })

  it('refuses blank answers when open to everyone', async () => {
    const db = setup()
    const input = validateQuizInput({ title: 'P', openToAll: true, problems: [{ bankId: B1, answer: '' }], classes: [] })
    if (typeof input === 'string') throw new Error(input)
    await expect(saveQuiz(db, T, input)).rejects.toMatchObject({ code: 'missingAnswer' })
  })
})
