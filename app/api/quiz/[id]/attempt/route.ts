// POST /api/quiz/[id]/attempt  teacher: { action: 'addTime', attemptId, minutes } or { action: 'reset', attemptId }

import { UUID, quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'
import { addTime, resetAttempt } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return quizJson({ error: 'notFound' }, 404)
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const body = await readJson(req)
  const attemptId = typeof body?.attemptId === 'string' ? body.attemptId : ''
  if (!UUID.test(attemptId)) return quizJson({ error: 'badId' }, 400)
  return quizHandle('attempt', async () => {
    if (body.action === 'addTime') await addTime(caller.db, attemptId, Number(body.minutes))
    else if (body.action === 'reset') await resetAttempt(caller.db, attemptId)
    else return quizJson({ error: 'badAction' }, 400)
    return quizJson({ ok: true })
  })
}
