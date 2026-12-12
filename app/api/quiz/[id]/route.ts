// /api/quiz/[id]
//   GET     student: the quiz as they may see it now (problems only once started)
//           teacher: everything, for Setup / Live / Results (?lang=zh for topic names)
//   POST    teacher: save changes { title, templateId, problems, classes, ... }
//   DELETE  teacher: delete the quiz and every attempt

import { UUID, langOf, quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'
import { deleteQuiz, saveQuiz, studentQuizView, teacherQuizDetail, validateQuizInput } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const asStudent = new URL(req.url).searchParams.get('as') === 'student'
  return quizHandle('get', async () => caller.isTeacher && !asStudent
    ? quizJson({ role: 'teacher', detail: await teacherQuizDetail(caller.db, params.id, langOf(req)) })
    : quizJson({ role: 'student', view: await studentQuizView(caller.db, caller.userId, params.id) }))
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const input = validateQuizInput(await readJson(req))
  if (typeof input === 'string') return quizJson({ error: input }, 400)
  return quizHandle('save', async () => quizJson(await saveQuiz(caller.db, caller.userId, { ...input, studioKey: undefined }, params.id)))
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  return quizHandle('delete', async () => { await deleteQuiz(caller.db, params.id); return quizJson({ deleted: true }) })
}
