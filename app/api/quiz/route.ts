// GET  /api/quiz            a student's quizzes, or (?view=teacher) every quiz for a teacher
// POST /api/quiz            teacher: create a quiz { title, templateId, problems, classes, ... }
// See lib/quiz/server.ts for the shapes.

import { quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'
import { saveQuiz, studentQuizList, teacherQuizList, validateQuizInput } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const teacherView = new URL(req.url).searchParams.get('view') === 'teacher'
  return quizHandle('list', async () => {
    if (teacherView) {
      const refused = teacherOnly(caller)
      if (refused) return refused
      return quizJson({ quizzes: await teacherQuizList(caller.db) })
    }
    return quizJson({ quizzes: await studentQuizList(caller.db, caller.userId), isTeacher: caller.isTeacher })
  })
}

export async function POST(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const input = validateQuizInput(await readJson(req))
  if (typeof input === 'string') return quizJson({ error: input }, 400)
  return quizHandle('create', async () => quizJson(await saveQuiz(caller.db, caller.userId, { ...input, studioKey: null }), 201))
}
