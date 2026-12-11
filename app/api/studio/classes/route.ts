/**
 * /api/studio/classes: the classes Problem Studio can assign to.
 *
 * GET -> { today, classes: [{ id, name, location, sessions: [{ id, date, start, end, number, status }] }] }
 *
 * Active classes, each with its upcoming sessions (today onward, at most
 * SESSIONS_PER_CLASS of them), in two queries for the whole list. The Upload
 * queue uses it for its "Assign to" picker, where "next class" means the first
 * session listed that is not cancelled. Same auth as the other Studio routes.
 */

import { NextRequest, NextResponse } from 'next/server'
import { authenticateStudio, studioFail, studioJson, studioPreflight } from '@/lib/studio/auth'
import { schoolDateString } from '@/lib/utils/timezone'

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
