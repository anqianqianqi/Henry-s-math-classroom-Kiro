// Everything /classes/[id] needs, in one request. See lib/classes/classPagesServer.ts.

import { NextResponse } from 'next/server'
import { loadClassPage } from '@/lib/classes/classPagesServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{8,64}$/i

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!ID.test(params.id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  return servePageData('class', (db, user) => loadClassPage(db, user.id, params.id))
}
