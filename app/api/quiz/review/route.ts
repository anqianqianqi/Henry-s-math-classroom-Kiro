// /api/quiz/review  teacher: the quiz builder's Review panel (plan Phase 13).
//   POST  { bankIds }         → { records, library, papers, saved }
//         records: topics and level for each problem, rated now if new or edited
//         library: every other rated bank problem, for Add and Swap ideas
//         papers:  topic counts per contest paper, for the trend view
//   PATCH { bankId, level }   → { ok }   the teacher's own level; level null clears it

import { UUID, quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'
import { cleanLevel, reviewRecords, setReviewLevel, sitePapers } from '@/lib/quiz/reviewServer'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const body = await readJson(req)
  const ids = Array.isArray(body?.bankIds) ? body.bankIds.filter((id: unknown) => typeof id === 'string' && UUID.test(id)) : null
  if (!ids) return quizJson({ error: 'badBody' }, 400)
  return quizHandle('review', async () => {
    const result = await reviewRecords(caller.db, ids)
    return quizJson({ ...result, papers: sitePapers() })
  })
}

export async function PATCH(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const body = await readJson(req)
  if (!body || typeof body.bankId !== 'string' || !UUID.test(body.bankId)) return quizJson({ error: 'badBody' }, 400)
  const level = body.level == null || body.level === '' ? null : cleanLevel(body.level)
  if (body.level != null && body.level !== '' && level == null) return quizJson({ error: 'badBody' }, 400)
  return quizHandle('review', async () => {
    await setReviewLevel(caller.db, body.bankId, level)
    return quizJson({ ok: true })
  })
}
