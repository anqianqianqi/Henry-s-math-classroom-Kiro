// One class session's materials, homework and the reader's own hand-ins, in
// one request. ?as=student adds the hand-ins. See lib/classes/classPagesServer.ts.

import { NextResponse } from 'next/server'
import { loadSession } from '@/lib/classes/classPagesServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{8,64}$/i

export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!ID.test(params.id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  const asStudent = new URL(req.url).searchParams.get('as') === 'student'
  return servePageData('session', (db, user) => loadSession(db, user.id, params.id, asStudent))
}
