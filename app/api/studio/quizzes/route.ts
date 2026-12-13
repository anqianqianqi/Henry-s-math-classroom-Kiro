/**
 * /api/studio/quizzes — Problem Studio's door for mock quizzes.
 *
 * Same callers as /api/studio/import (see lib/studio/auth.ts): the import key,
 * or a teacher's own token.
 *
 * POST body (JSON):
 *   studioKey  the Studio's own id for this quiz; sending it again updates the
 *              same quiz instead of making a second one
 *   title      shown to students
 *   templateId a quiz template (GET /api/studio/quiz-templates); its time,
 *              scoring and look are copied onto the quiz
 *   minutes, scoring { right, blank, wrong }, badge, accent   optional overrides
 *   problems   [{ bankId | basename, answerKind: 'choice'|'number', answer, numberType?, review? }]
 *              in quiz order. review { topics, level, source } is optional: the
 *              Studio's rating for the Review panel, stored in challenge_review. `basename` is the snapshot name the problem was
 *              uploaded under; upload it first with /api/studio/import.
 *   classes    [{ classId, opensAt, closesAt }]  ISO times
 *   openToAll  optional boolean: every student may start it any time; left out keeps the quiz's setting
 *
 * POST response: 201 created / 200 updated, { id, created, url, updatedAt }
 * GET                 every quiz: { quizzes: [{ id, title, studioKey, problemCount, classes, handedIn, started, updatedAt }] }
 * GET ?id=<quiz id>   one quiz as the website has it now, so the Studio can take in
 *                     changes made on the website: { quiz: { id, title, templateId, studioKey,
 *                     updatedAt, problems: [{ bankId, title, answerKind, answer, numberType, choices }],
 *                     classes: [{ classId, opensAt, closesAt }] } }
 * DELETE ?id=<quiz id> removes the quiz and every attempt.
 *
 * Errors: { error } with a sentence for a person.
 */

import { NextRequest, NextResponse } from 'next/server'
import { UUID, authenticateStudio, studioFail, studioJson, studioPreflight } from '@/lib/studio/auth'
import { QuizError, deleteQuiz, saveQuiz, teacherQuizDetail, teacherQuizList, validateQuizInput } from '@/lib/quiz/server'
import { saveStudioReviews } from '@/lib/quiz/reviewServer'

export const maxDuration = 60

const SENTENCES: Record<string, string> = {
  badBody: 'The request body must be a JSON object.',
  noTitle: 'The quiz needs a title.',
  noProblems: 'The quiz has no problems.',
  tooManyProblems: 'A quiz can have at most 100 problems.',
  badProblem: 'Each problem needs a bankId or the basename it was uploaded under.',
  missingAnswer: 'A class can only get the quiz once every problem has an answer. Fill them in (here, or on the website with Check with AI), or upload without classes first.',
  badClass: 'A class id is not valid.',
  badWindow: 'Each class needs opensAt before closesAt.',
  badMinutes: 'minutes must be a whole number from 1 to 600.',
  needsOpenSql: 'Open to everyone needs the database update supabase/migrations/20261225_quiz_open_to_all.sql on the website. Run it, then upload again.',
}

export async function OPTIONS() {
  return studioPreflight()
}

export async function POST(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth

  let body: any
  try { body = await req.json() } catch { return studioFail(SENTENCES.badBody, 400) }
  if (!body || typeof body !== 'object' || !Array.isArray(body.problems)) return studioFail(SENTENCES.noProblems, 400)

  // Basenames to bank ids, so the Studio need not remember every id.
  const basenames = body.problems
    .filter((p: any) => p && typeof p.basename === 'string' && !(typeof p.bankId === 'string' && UUID.test(p.bankId)))
    .map((p: any) => p.basename)
  if (basenames.length) {
    const { data, error } = await auth.supabase
      .from('challenge_bank')
      .select('id, henryproblem->>source_basename, updated_at')
      .in('henryproblem->>source_basename', basenames)
      .order('updated_at', { ascending: false })
    if (error) {
      console.error('[studio/quizzes]', error)
      return studioFail('The bank could not be read. Try again.', 500)
    }
    const idBy = new Map<string, string>()
    for (const r of (data || []) as any[]) if (!idBy.has(r.source_basename)) idBy.set(r.source_basename, r.id)
    for (const p of body.problems) {
      if (p && typeof p.basename === 'string' && !p.bankId) {
        const id = idBy.get(p.basename)
        if (!id) return studioFail(`"${p.basename}" is not on the website yet. Upload it first.`, 400)
        p.bankId = id
      }
    }
  }

  const input = validateQuizInput(body)
  if (typeof input === 'string') return studioFail(SENTENCES[input] || 'The quiz is not valid.', 400)

  try {
    const result = await saveQuiz(auth.supabase, auth.userId, input)
    // The Studio's levels for the Review panel; a failure here never fails the upload.
    await saveStudioReviews(auth.supabase, body.problems
      .filter((p: any) => p && p.review && typeof p.bankId === 'string')
      .map((p: any) => ({ bankId: p.bankId, ...p.review }))).catch(err => console.error('[studio/quizzes] review', err))
    const origin = req.nextUrl.origin
    const { data: row } = await auth.supabase.from('quizzes').select('updated_at').eq('id', result.id).maybeSingle()
    return studioJson({ ...result, url: `${origin}/quiz/${result.id}`, updatedAt: (row as any)?.updated_at ?? null },
      result.created ? 201 : 200)
  } catch (err) {
    if (err instanceof QuizError && SENTENCES[err.code]) return studioFail(SENTENCES[err.code], err.status)
    console.error('[studio/quizzes]', err)
    return studioFail('The quiz could not be saved on the server. Try again.', 500)
  }
}

export async function GET(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth
  const id = req.nextUrl.searchParams.get('id')
  if (id !== null) return oneQuiz(auth.supabase, id)
  try {
    const list = await teacherQuizList(auth.supabase)
    const { data: keys } = await auth.supabase.from('quizzes').select('id, studio_key')
    const keyBy = new Map(((keys || []) as any[]).map(k => [k.id, k.studio_key]))
    return studioJson({
      quizzes: list.map(q => ({
        id: q.id,
        title: q.title,
        studioKey: keyBy.get(q.id) ?? null,
        problemCount: q.problemCount,
        minutes: q.minutes,
        classes: q.classes,
        handedIn: q.handedIn,
        started: q.started,
        avgScore: q.avgScore,
        updatedAt: q.updatedAt,
      })),
    }, 200)
  } catch (err) {
    console.error('[studio/quizzes]', err)
    return studioFail('The quizzes could not be read. Try again.', 500)
  }
}

async function oneQuiz(db: any, id: string) {
  if (!UUID.test(id)) return studioFail('id is not a valid quiz id.', 400)
  try {
    const detail = await teacherQuizDetail(db, id, 'en')
    const { data: row } = await db.from('quizzes').select('updated_at').eq('id', id).maybeSingle()
    return studioJson({
      quiz: {
        id,
        title: detail.quiz.title,
        templateId: detail.quiz.templateId,
        studioKey: detail.quiz.studioKey,
        openToAll: detail.quiz.openToAll,
        updatedAt: row?.updated_at ?? null,
        problems: detail.problems.map(p => ({
          bankId: p.bankId, title: p.title, answerKind: p.answerKind, answer: p.answer,
          numberType: p.numberType, choices: p.choices,
        })),
        classes: detail.classes.map(c => ({ classId: c.classId, opensAt: c.opensAt, closesAt: c.closesAt })),
      },
    }, 200)
  } catch (err) {
    if (err instanceof QuizError && err.status === 404) return studioFail('That quiz is no longer on the website.', 404)
    console.error('[studio/quizzes]', err)
    return studioFail('The quiz could not be read. Try again.', 500)
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID.test(id)) return studioFail('id is not a valid quiz id.', 400)
  try {
    await deleteQuiz(auth.supabase, id)
    return studioJson({ deleted: true, id }, 200)
  } catch (err) {
    console.error('[studio/quizzes]', err)
    return studioFail('The quiz could not be removed. Try again.', 500)
  }
}
