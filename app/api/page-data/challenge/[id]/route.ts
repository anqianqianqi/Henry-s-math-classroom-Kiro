// Everything a problem page (/challenges/[id]) needs for its first paint, in
// one request. See lib/challenges/challengePageServer.ts.

import { NextResponse } from 'next/server'
import { loadChallengePage } from '@/lib/challenges/challengePageServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{8,64}$/i

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!ID.test(params.id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  return servePageData('challenge', (db, user) => loadChallengePage(db, user.id, params.id))
}
