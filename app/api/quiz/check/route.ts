// /api/quiz/check  teacher: the quiz builder's "Check with AI", one problem per call.
//   POST { bankId, answerKind, answer, numberType?, choices?, fresh? }
//     → { verdict, aiAnswer, aiValue, sameTwice, hasChoices, solution, concern, traps, saved }
//   verdict: agrees | differs | unsolvable | unsure

import { NUMBER_TYPES } from '@/lib/quiz/core'
import { cleanChoices } from '@/lib/quiz/aiCheck'
import { checkProblem } from '@/lib/quiz/aiCheckServer'
import { UUID, quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const body = await readJson(req)
  if (!body || typeof body.bankId !== 'string' || !UUID.test(body.bankId)) return quizJson({ error: 'badBody' }, 400)
  const choices = cleanChoices(body.choices)
  const key = {
    answerKind: body.answerKind === 'number' ? 'number' as const : 'choice' as const,
    answer: typeof body.answer === 'string' ? body.answer.trim().slice(0, 60) : '',
    numberType: NUMBER_TYPES.includes(body.numberType) ? body.numberType : null,
    choices: choices === 'invalid' ? null : choices,
  }
  return quizHandle('check', async () => quizJson(await checkProblem(caller.db, body.bankId, key, { fresh: !!body.fresh })))
}
