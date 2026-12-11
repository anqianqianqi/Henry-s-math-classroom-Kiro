// lib/progress/progressServer.ts
// Server-side loading for /progress, run with the signed-in reader's own
// client so row-level security decides what they can see, exactly as the
// Study Curve's browser queries did. One request per page, like the other
// /api/page-data routes (see lib/dashboard/dashboardServer.ts for why).

import type { SupabaseClient } from '@supabase/supabase-js'
import { schoolDateString } from '@/lib/utils/timezone'
import { loadAssignedChallengeIds, loadRoles } from '@/lib/dashboard/dashboardServer'
import { PageDataNotFound } from '@/lib/server/pageDataErrors'
import {
  buildClassRows, buildProgress, CLASS_WEEKS, weekStartOf,
  type Marks, type ProgressProblem, type ProgressSummary, type StudentRow,
} from './progress'

type Db = SupabaseClient<any>
type Row = Record<string, any>
type Lang = 'en' | 'zh'

export interface StudentProgressData extends ProgressSummary {
  student: { id: string; name: string }
  /** True when a teacher is looking at someone else's page. */
  viewingAsTeacher: boolean
  isTeacher: boolean
  /** Teachers only: their classes, for the class overview picker. */
  classes: { id: string; name: string }[]
}

export interface ClassProgressData {
  classId: string
  className: string
  weeks: number
  rows: StudentRow[]
}

function displayName(p: Row | null | undefined): string {
  return p?.nickname || p?.first_name || p?.full_name || ''
}

/** Problems with the tags that matter (the bank item's, when it came from the bank). */
async function loadProblems(db: Db, ids: string[], filters: { from?: string; to: string }): Promise<ProgressProblem[]> {
  if (ids.length === 0) return []
  let q = db.from('daily_challenges')
    .select('id, title, challenge_date, max_points, tag_ids, source_bank_id, is_hidden')
    .in('id', ids).lte('challenge_date', filters.to)
  if (filters.from) q = q.gte('challenge_date', filters.from)
  const { data } = await q
  const rows = ((data || []) as Row[]).filter(c => !c.is_hidden)

  const bankIds = [...new Set(rows.map(c => c.source_bank_id).filter(Boolean))]
  const bank = new Map<string, Row>()
  if (bankIds.length > 0) {
    const { data: items } = await db.from('challenge_bank').select('id, tag_ids, max_points').in('id', bankIds)
    for (const b of (items || []) as Row[]) bank.set(b.id, b)
  }
  return rows.map(c => {
    const b = c.source_bank_id ? bank.get(c.source_bank_id) : null
    return {
      id: c.id,
      title: c.title ?? '',
      challenge_date: c.challenge_date,
      maxPoints: b?.max_points ?? c.max_points ?? null,
      tagIds: (b?.tag_ids?.length ? b.tag_ids : c.tag_ids) ?? [],
    }
  })
}

/** Tag id → name in the reader's language, English when that is all there is. */
async function loadTagNames(db: Db, problems: ProgressProblem[], lang: Lang): Promise<Record<string, string>> {
  const tagIds = [...new Set(problems.flatMap(p => p.tagIds))]
  if (tagIds.length === 0) return {}
  const { data } = await db.from('challenge_tag_names').select('tag_id, name, language').in('tag_id', tagIds)
  const names: Record<string, string> = {}
  for (const r of (data || []) as Row[]) {
    if (!r.name) continue
    if (r.language === lang || !names[r.tag_id]) names[r.tag_id] = r.name
  }
  return names
}

async function loadMarks(db: Db, userIds: string[], challengeIds: string[]): Promise<Record<string, Marks>> {
  const out: Record<string, Marks> = {}
  if (userIds.length === 0 || challengeIds.length === 0) return out
  const { data } = await db.from('challenge_submissions')
    .select('user_id, challenge_id, points').in('user_id', userIds).in('challenge_id', challengeIds)
  for (const s of (data || []) as Row[]) {
    (out[s.user_id] ??= {})[s.challenge_id] = s.points ?? null
  }
  return out
}

export async function loadStudentProgress(
  db: Db,
  viewerId: string,
  opts: { studentId?: string | null; lang: Lang },
): Promise<StudentProgressData> {
  const studentId = opts.studentId || viewerId
  const { isTeacher } = await loadRoles(db, viewerId)
  // Only a teacher may open someone else's progress. Not found rather than
  // forbidden, so the route does not confirm that an id belongs to a student.
  if (studentId !== viewerId && !isTeacher) throw new PageDataNotFound()

  const today = schoolDateString()
  const [profileResult, memberships, classesResult] = await Promise.all([
    db.from('profiles').select('id, full_name, first_name, nickname').eq('id', studentId).maybeSingle(),
    db.from('class_members').select('class_id').eq('user_id', studentId),
    isTeacher
      ? db.from('classes').select('id, name').order('name', { ascending: true })
      : Promise.resolve({ data: [] as Row[] }),
  ])
  if (studentId !== viewerId && !profileResult.data) throw new PageDataNotFound()

  const classIds = [...new Set<string>(((memberships.data || []) as Row[]).map(m => m.class_id).filter(Boolean))]
  const assigned = await loadAssignedChallengeIds(db, classIds, studentId)
  const problems = await loadProblems(db, assigned.all, { to: today })
  const [tagNames, marks] = await Promise.all([
    loadTagNames(db, problems, opts.lang),
    loadMarks(db, [studentId], problems.map(p => p.id)),
  ])

  return {
    ...buildProgress(problems, marks[studentId] ?? {}, tagNames, today),
    student: { id: studentId, name: displayName(profileResult.data) },
    viewingAsTeacher: studentId !== viewerId,
    isTeacher,
    classes: (classesResult.data || []) as { id: string; name: string }[],
  }
}

export async function loadClassProgress(
  db: Db,
  viewerId: string,
  opts: { classId: string; lang: Lang },
): Promise<ClassProgressData> {
  const { isTeacher } = await loadRoles(db, viewerId)
  if (!isTeacher) throw new PageDataNotFound()

  const today = schoolDateString()
  const since = (() => {
    const d = new Date(`${weekStartOf(today)}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 7 * (CLASS_WEEKS - 1))
    return d.toISOString().slice(0, 10)
  })()

  const [classResult, members, assignments] = await Promise.all([
    db.from('classes').select('id, name').eq('id', opts.classId).maybeSingle(),
    db.from('class_members').select('user_id').eq('class_id', opts.classId),
    db.from('challenge_assignments').select('challenge_id').eq('class_id', opts.classId),
  ])
  if (!classResult.data) throw new PageDataNotFound()

  const memberIds = [...new Set<string>(((members.data || []) as Row[]).map(m => m.user_id).filter(Boolean))]
  // Teachers can be class members too; their row would only ever read as "missed everything".
  const teacherFlags = await Promise.all(memberIds.map(id => loadRoles(db, id).then(r => r.isTeacher).catch(() => false)))
  const studentIds = memberIds.filter((_, i) => !teacherFlags[i])

  const challengeIds = [...new Set<string>(((assignments.data || []) as Row[]).map(a => a.challenge_id))]
  const [profiles, problems] = await Promise.all([
    studentIds.length > 0
      ? db.from('profiles').select('id, full_name, first_name, nickname').in('id', studentIds)
      : Promise.resolve({ data: [] as Row[] }),
    loadProblems(db, challengeIds, { from: since, to: today }),
  ])
  const [tagNames, marks] = await Promise.all([
    loadTagNames(db, problems, opts.lang),
    loadMarks(db, studentIds, problems.map(p => p.id)),
  ])

  const byId = new Map(((profiles.data || []) as Row[]).map(p => [p.id, p]))
  const students = studentIds.map(id => ({ id, name: displayName(byId.get(id)) || id.slice(0, 8) }))

  return {
    classId: opts.classId,
    className: classResult.data.name ?? '',
    weeks: CLASS_WEEKS,
    rows: buildClassRows(students, problems, marks, tagNames, today),
  }
}
