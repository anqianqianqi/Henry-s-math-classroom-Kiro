// /api/quiz/templates   teacher only
//   GET                    every template
//   POST { id?, ...fields } create, or update when id is given
//   DELETE ?id=            remove (quizzes made from it keep their own copy)

import { UUID, quizCaller, quizHandle, quizJson, readJson, teacherOnly } from '@/lib/quiz/route'
import { deleteTemplate, listTemplates, saveTemplate, validateTemplate } from '@/lib/quiz/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  return quizHandle('templates', async () => quizJson({ templates: await listTemplates(caller.db) }))
}

export async function POST(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const body = await readJson(req)
  const row = validateTemplate(body)
  if (typeof row === 'string') return quizJson({ error: row }, 400)
  const id = typeof body?.id === 'string' && UUID.test(body.id) ? body.id : null
  return quizHandle('templates', async () => quizJson({ template: await saveTemplate(caller.db, caller.userId, row, id) }, id ? 200 : 201))
}

export async function DELETE(req: Request) {
  const caller = await quizCaller()
  if (caller instanceof Response) return caller
  const refused = teacherOnly(caller)
  if (refused) return refused
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!UUID.test(id)) return quizJson({ error: 'badId' }, 400)
  return quizHandle('templates', async () => { await deleteTemplate(caller.db, id); return quizJson({ deleted: true }) })
}
