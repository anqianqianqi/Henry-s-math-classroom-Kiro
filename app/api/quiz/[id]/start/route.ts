// POST /api/quiz/[id]/start  student: start the clock (once). Returns the quiz with its problems.

import { UUID, quizCaller, quizHandle, quizJson } from '@/lib/quiz/route'
import { startQuiz } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  return quizHandle('start', async () => quizJson({ view: await startQuiz(caller.db, caller.userId, params.id) }))
}
