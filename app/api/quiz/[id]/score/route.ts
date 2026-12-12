// GET /api/quiz/[id]/score  student: their result, once handed in (?lang=zh for topic names)

import { UUID, langOf, quizCaller, quizHandle, quizJson } from '@/lib/quiz/route'
import { studentScore } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  return quizHandle('score', async () => quizJson({ score: await studentScore(caller.db, caller.userId, params.id, langOf(req)) }))
}
