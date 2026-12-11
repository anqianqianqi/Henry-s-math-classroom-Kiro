// One calendar month for /dashboard, when the reader steps back or forward.

import { NextResponse } from 'next/server'
import { loadDashboardMonth } from '@/lib/dashboard/dashboardServer'
import { dateParam, servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const from = dateParam(url, 'from')
  const to = dateParam(url, 'to')
  if (!from || !to) return NextResponse.json({ error: 'from and to are required (YYYY-MM-DD)' }, { status: 400 })
  return servePageData('dashboard-month', (db, user) => loadDashboardMonth(db, user.id, { from, to }))
}
