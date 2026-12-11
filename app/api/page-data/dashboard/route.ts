// Everything /dashboard needs for its first paint, in one request.
// See lib/dashboard/dashboardServer.ts for what is loaded and why.

import { NextResponse } from 'next/server'
import { loadDashboard } from '@/lib/dashboard/dashboardServer'
import { dateParam, servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const from = dateParam(url, 'from')
  const to = dateParam(url, 'to')
  if (!from || !to) return NextResponse.json({ error: 'from and to are required (YYYY-MM-DD)' }, { status: 400 })
  return servePageData('dashboard', (db, user) => loadDashboard(db, user, { from, to }))
}
