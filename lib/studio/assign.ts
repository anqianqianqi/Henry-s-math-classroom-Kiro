/**
 * Assigning a problem to classes as it is uploaded from Problem Studio.
 *
 * The Upload queue lets the teacher pick, per problem, a class and either a
 * date or "next", meaning that class's next session on the calendar. After the
 * import lands, each pick is published with publishBankProblem, which retires
 * any older copy of the same problem for that class, so sending a changed
 * problem again moves the assignment instead of doubling it.
 *
 * The import and the assignments are separate steps: a problem that uploads
 * but cannot be assigned is still in the bank, and the reply says which
 * assignment failed and why.
 */

import { publishBankProblem } from '@/lib/challenges/publish'
import { schoolDateString } from '@/lib/utils/timezone'
import { UUID, type StudioDb } from './auth'

export interface AssignTarget {
  classId: string
  /** YYYY-MM-DD, or 'next' for the class's next session. */
  date: string
}

export interface AssignResult {
  assigned: Array<{ classId: string; date: string; challengeId: string }>
  assignErrors: Array<{ classId: string; error: string }>
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Read `assign` from a request body. Returns a sentence when it is malformed. */
export function parseAssignTargets(value: unknown): AssignTarget[] | string {
  if (value == null) return []
  if (!Array.isArray(value)) return 'assign must be a list of { classId, date }.'
  const out: AssignTarget[] = []
  for (const item of value) {
    const classId = typeof item?.classId === 'string' ? item.classId : ''
    const date = typeof item?.date === 'string' ? item.date : 'next'
    if (!UUID.test(classId)) return 'Each assign entry needs a valid classId.'
    if (date !== 'next' && !DATE.test(date)) return 'An assign date must be YYYY-MM-DD or "next".'
    out.push({ classId, date })
  }
  return out
}

/** The date of the class's next session that is not cancelled, today included. */
export async function nextSessionDate(supabase: StudioDb, classId: string, today = schoolDateString()): Promise<string | null> {
  const { data } = await supabase
    .from('class_occurrences')
    .select('occurrence_date')
    .eq('class_id', classId)
    .gte('occurrence_date', today)
    .neq('status', 'cancelled')
    .order('occurrence_date', { ascending: true })
    .limit(1)
  const row = ((data as any[]) || [])[0]
  return row?.occurrence_date ?? null
}

export async function assignImported(
  supabase: StudioDb,
  userId: string,
  bankId: string,
  targets: AssignTarget[],
  today = schoolDateString(),
): Promise<AssignResult> {
  const result: AssignResult = { assigned: [], assignErrors: [] }
  for (const target of targets) {
    try {
      const date = target.date === 'next' ? await nextSessionDate(supabase, target.classId, today) : target.date
      if (!date) {
        result.assignErrors.push({ classId: target.classId, error: 'This class has no upcoming session on the calendar.' })
        continue
      }
      const challengeId = await publishBankProblem(supabase, {
        bankId,
        date,
        classIds: [target.classId],
        replacePrevious: true,
        asUser: userId,
      })
      result.assigned.push({ classId: target.classId, date, challengeId })
    } catch (err: any) {
      result.assignErrors.push({ classId: target.classId, error: err?.message || 'The assignment failed.' })
    }
  }
  return result
}
