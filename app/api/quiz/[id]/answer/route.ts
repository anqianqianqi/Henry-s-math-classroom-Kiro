// POST /api/quiz/[id]/answer  student: { position, answer?, flagged?, seconds? }
// Refused with 409 timeUp once the server's deadline has passed.

import { UUID, quizCaller, quizHandle, quizJson, readJson } from '@/lib/quiz/route'
import { saveAnswer } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const body = await readJson(req)
  if (!body || !Number.isInteger(Number(body.position))) return quizJson({ error: 'badPosition' }, 400)
  return quizHandle('answer', async () => quizJson(await saveAnswer(caller.db, caller.userId, params.id, body)))
}
