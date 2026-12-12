/**
 * /api/studio/classes: the classes Problem Studio can assign to.
 *
 * GET -> { today, classes: [{ id, name, location, sessions: [{ id, date, start, end, number, status }] }] }
 *
 * Active classes, each with its upcoming sessions (today onward, at most
 * SESSIONS_PER_CLASS of them), in two queries for the whole list. The Upload
 * queue uses it for its "Assign to" picker, where "next class" means the first
 * session listed that is not cancelled. Same auth as the other Studio routes.
 *
 * POST { action, ... } -> changes a class or its timetable from the Studio's
 * Classes tab: create, update, add-weekly, update-weekly, delete-weekly,
 * add-session, update-session, delete-session, add-recording, and the class's
 * students: roster, find-people, add-student, remove-student. `detail` returns
 * one class in full (students, weekly times, upcoming and past sessions with
 * recordings) for the Studio's class page. See changeClass in
 * lib/studio/hub.ts for each action's fields.
 */

import { NextRequest, NextResponse } from 'next/server'
import { authenticateStudio, studioFail, studioHubDb, studioJson, studioPreflight } from '@/lib/studio/auth'
import { schoolDateString } from '@/lib/utils/timezone'
import { changeClass, HubError } from '@/lib/studio/hub'

const SESSIONS_PER_CLASS = 8

export async function OPTIONS() {
  return studioPreflight()
}

export async function GET(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth

  const today = schoolDateString()
  const { data: classes, error } = await auth.supabase
    .from('classes')
    .select('id, name, location')
    .eq('is_active', true)
    .order('name', { ascending: true })
  if (error) {
    console.error('[studio/classes]', error)
    return studioFail('The classes could not be read. Try again.', 500)
  }

  const ids = ((classes as any[]) || []).map(c => c.id)
  const sessionsByClass: Record<string, any[]> = {}
  if (ids.length > 0) {
    const { data: rows, error: sessionsError } = await auth.supabase
      .from('class_occurrences')
      .select('id, class_id, occurrence_date, start_time, end_time, session_number, status')
      .in('class_id', ids)
      .gte('occurrence_date', today)
      .order('occurrence_date', { ascending: true })
      .order('start_time', { ascending: true })
    if (sessionsError) {
      console.error('[studio/classes]', sessionsError)
      return studioFail('The class calendar could not be read. Try again.', 500)
    }
    for (const row of (rows as any[]) || []) {
      const list = (sessionsByClass[row.class_id] ||= [])
      if (list.length < SESSIONS_PER_CLASS) {
        list.push({
          id: row.id,
          date: row.occurrence_date,
          start: row.start_time,
          end: row.end_time,
          number: row.session_number,
          status: row.status,
        })
      }
    }
  }

  return studioJson({
    today,
    classes: ((classes as any[]) || []).map(c => ({
      id: c.id,
      name: c.name,
      location: c.location ?? null,
      sessions: sessionsByClass[c.id] || [],
    })),
  }, 200)
}

export async function POST(req: NextRequest) {
  const auth = await authenticateStudio(req)
  if (auth instanceof NextResponse) return auth

  let body: any
  try {
    body = await req.json()
  } catch {
    return studioFail('The request body must be JSON.', 400)
  }
  try {
    return studioJson({ ok: true, ...(await changeClass(studioHubDb(auth), auth.userId, body)) }, 200)
  } catch (error) {
    if (error instanceof HubError) return studioFail(error.message, error.status)
    console.error('[studio/classes]', error)
    // Only signed-in teachers reach this, so say what the database said: it is
    // what makes a problem fixable from a screenshot.
    const detail = (error as any)?.message || (error as any)?.code
    return studioFail(detail ? `The website could not do that: ${detail}` : 'The change could not be saved. Try again.', 500)
  }
}
