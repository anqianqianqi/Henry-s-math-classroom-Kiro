/**
 * /api/studio/week: Problem Studio's weekly class calendar.
 *
 * GET ?start=YYYY-MM-DD (any day; the week runs Monday to Sunday around it,
 * default this week) -> WeekView from lib/studio/hub: every active class with
 * its weekly times, student count and in person / remote setting, and each
 * session that week with the problems assigned to it. Same auth as the other
 * Studio routes.
 */

import { NextRequest, NextResponse } from 'next/server'
import { authenticateStudio, studioFail, studioHubDb, studioJson, studioPreflight } from '@/lib/studio/auth'
import { HubError, readWeek, weekStart } from '@/lib/studio/hub'
import { schoolDateString } from '@/lib/utils/timezone'

export async function OPTIONS() {
  return studioPreflight()
}

export async function GET(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth

  const today = schoolDateString()
  const asked = req.nextUrl.searchParams.get('start') || today
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asked)) return studioFail('start must be YYYY-MM-DD.', 400)
  try {
    return studioJson(await readWeek(studioHubDb(auth), weekStart(asked), today), 200)
  } catch (error) {
    if (error instanceof HubError) return studioFail(error.message, error.status)
    console.error('[studio/week]', error)
    return studioFail('The class calendar could not be read. Try again.', 500)
  }
}
