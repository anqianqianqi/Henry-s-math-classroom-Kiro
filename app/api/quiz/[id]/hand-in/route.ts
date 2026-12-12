// POST /api/quiz/[id]/hand-in  student: hand in now. Safe to send twice.

import { UUID, quizCaller, quizHandle, quizJson } from '@/lib/quiz/route'
import { handIn } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  return quizHandle('hand-in', async () => quizJson(await handIn(caller.db, caller.userId, params.id)))
}
