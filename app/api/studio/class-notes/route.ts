/**
 * /api/studio/class-notes: Problem Studio puts a finished class note on a session.
 *
 * POST   { sessionId, noteId?, lang: 'en' | 'zh', langs?, titleEn, titleZh, pdf: base64 }
 *        -> { ok, noteId, classId, langs }. One language per request, to stay
 *        under the host's body limit; send the noteId from the first with the second.
 * DELETE ?id=<noteId> -> { ok, removed }
 *
 * Same auth as the other Studio routes. See lib/classNotes/server.ts.
 */

import { NextRequest, NextResponse } from 'next/server'
import { authenticateStudio, studioFail, studioHubDb, studioJson, studioPreflight, type StudioCaller } from '@/lib/studio/auth'
import { HubError } from '@/lib/studio/hub'
import { deleteNote, saveNote } from '@/lib/classNotes/server'

export async function OPTIONS() {
  return studioPreflight()
}

async function answer(req: NextRequest, run: (auth: StudioCaller) => Promise<object>) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth
  try {
    return studioJson({ ok: true, ...(await run(auth)) }, 200)
  } catch (error) {
    if (error instanceof HubError) return studioFail(error.message, error.status)
    console.error('[studio/class-notes]', error)
    const detail = (error as any)?.message || (error as any)?.code
    return studioFail(detail ? `The website could not do that: ${detail}` : 'The note could not be saved. Try again.', 500)
  }
}

export async function POST(req: NextRequest) {
  return answer(req, async auth => {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') throw new HubError('The request body must be JSON.')
    return saveNote(studioHubDb(auth), auth.userId, body)
  })
}

export async function DELETE(req: NextRequest) {
  return answer(req, auth => deleteNote(studioHubDb(auth), req.nextUrl.searchParams.get('id')))
}
