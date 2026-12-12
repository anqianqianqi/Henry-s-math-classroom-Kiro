/**
 * /api/studio/quiz-templates — the quiz templates, for Problem Studio's quiz builder.
 * GET -> { templates: [{ id, name, badge, accent, problemCount, minutes, scoring, answerKind, numberType, isBuiltin }] }
 * Same callers as /api/studio/import. Templates are edited on the site (/quiz/templates).
 */

import { NextRequest, NextResponse } from 'next/server'
import { authenticateStudio, studioFail, studioJson, studioPreflight } from '@/lib/studio/auth'
import { listTemplates } from '@/lib/quiz/server'

export async function OPTIONS() {
  return studioPreflight()
}

export async function GET(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth
  try {
    return studioJson({ templates: await listTemplates(auth.supabase) }, 200)
  } catch (err) {
    console.error('[studio/quiz-templates]', err)
    return studioFail('The templates could not be read. Has the quiz migration (20261222_mock_quizzes.sql) been run?', 500)
  }
}
