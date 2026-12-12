// GET /api/quiz/options  teacher: templates and classes, for the quiz builder.

import { quizCaller, quizHandle, quizJson, teacherOnly } from '@/lib/quiz/route'
import { listTemplates } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  return quizHandle('options', async () => {
    const [templates, { data: classes }] = await Promise.all([
      listTemplates(caller.db),
      caller.db.from('classes').select('id, name').order('name'),
    ])
    return quizJson({ templates, classes: classes || [] })
  })
}
