// lib/classes/classPagesServer.ts
// Server-side loading for the class pages, each behind one request:
//   /classes            → /api/page-data/classes
//   /classes/[id]       → /api/page-data/class/[id]
//   a session's detail  → /api/page-data/session/[id]
//
// The queries are the ones the pages and components ran in the browser, moved
// here and run with the signed-in reader's own client, so row-level security
// decides what it did before. Several of them used to wait on each other; from
// China each wait was a round trip to the US.

import type { SupabaseClient } from '@supabase/supabase-js'
import { meetingSlotsFor } from '@/lib/classSchedule/operations'
import type { DerivedSlot } from '@/lib/classSchedule/derive'
import { schoolDateString } from '@/lib/utils/timezone'
import { loadClassNotes } from '@/lib/classNotes/load'
import type { ClassNote } from '@/lib/classNotes/shared'

type Db = SupabaseClient<any>
type Row = Record<string, any>

const TEACHER_ROLES = ['teacher', 'administrator', 'admin']

/** Whether the reader has a site-wide teacher or admin role. One query, joined. */
export async function isTeacherUser(db: Db, userId: string): Promise<boolean> {
  const { data } = await db
    .from('user_roles').select('role_id, roles(name)').eq('user_id', userId).is('class_id', null)
  return ((data || []) as Row[]).some(r => TEACHER_ROLES.includes(r.roles?.name))
}

// ─────────────────────────────────────────────────────────────────────────────
// /classes
// ─────────────────────────────────────────────────────────────────────────────

export interface ClassesListData {
  isTeacher: boolean
  classes: Row[]
  meetings: Record<string, DerivedSlot[]>
}

export async function loadClassesList(db: Db, userId: string): Promise<ClassesListData> {
  const [isTeacher, memberships] = await Promise.all([
    isTeacherUser(db, userId),
    db.from('class_members').select('class_id').eq('user_id', userId),
  ])

  let classes: Row[] = []
  if (isTeacher) {
    const { data, error } = await db.from('classes').select('*').order('created_at', { ascending: false })
    if (error) throw error
    classes = data || []
  } else {
    const ids = ((memberships.data || []) as Row[]).map(m => m.class_id)
    if (ids.length > 0) {
      const { data, error } = await db.from('classes').select('*').in('id', ids).order('created_at', { ascending: false })
      if (error) throw error
      classes = data || []
    }
  }

  // A class card without its meeting line is still usable; never fail the page for it.
  let meetings: Record<string, DerivedSlot[]> = {}
  try {
    meetings = await meetingSlotsFor(db as any, classes.map(c => c.id), schoolDateString())
  } catch (err) {
    console.error('[classes] meeting pattern failed:', err)
  }
  return { isTeacher, classes, meetings }
}

// ─────────────────────────────────────────────────────────────────────────────
// /classes/[id]
// ─────────────────────────────────────────────────────────────────────────────

export interface ClassPageData {
  /** null when the class does not exist or the reader may not see it. */
  classData: Row | null
  members: { id: string; user_id: string; role_name: string; profiles: { full_name: string; email: string } }[]
  isTeacher: boolean
  isEnrolled: boolean
  joinRequestStatus: 'none' | 'pending' | 'approved' | 'denied'
  publishedChallenges: { id: string; title: string; challenge_date: string; max_points: number | null }[]
  occurrences: Row[]
  /** Notes the teacher shared from the Studio. Only for the class's students and teachers. */
  notes: ClassNote[]
}

export async function loadClassPage(db: Db, userId: string, classId: string): Promise<ClassPageData> {
  const [classResult, membersResult, isTeacher, enrollment, joinRequest, assignments, occurrences] = await Promise.all([
    db.from('classes').select('*, profiles:created_by(full_name, email)').eq('id', classId).maybeSingle(),
    db.from('class_members').select('user_id, joined_at, profiles:user_id(full_name, email)').eq('class_id', classId),
    isTeacherUser(db, userId),
    db.from('class_members').select('id').eq('class_id', classId).eq('user_id', userId).maybeSingle(),
    db.from('class_join_requests').select('status').eq('class_id', classId).eq('user_id', userId).maybeSingle(),
    db.from('challenge_assignments').select('challenge_id').eq('class_id', classId),
    db.from('class_occurrences').select('*').eq('class_id', classId)
      .order('occurrence_date', { ascending: true }).order('start_time', { ascending: true }),
  ])

  let publishedChallenges: ClassPageData['publishedChallenges'] = []
  const challengeIds = ((assignments.data || []) as Row[]).map(a => a.challenge_id)
  if (challengeIds.length > 0) {
    const { data } = await db
      .from('daily_challenges').select('id, title, challenge_date, max_points')
      .in('id', challengeIds).order('challenge_date', { ascending: false })
    publishedChallenges = (data || []) as ClassPageData['publishedChallenges']
  }

  // The page is still useful without its notes; never fail it for them.
  let notes: ClassNote[] = []
  if (isTeacher || enrollment.data) {
    try {
      notes = await loadClassNotes(db, occurrences.data || [])
    } catch (err) {
      console.error('[class] notes failed:', err)
    }
  }

  return {
    classData: classResult.data ?? null,
    members: ((membersResult.data || []) as Row[]).map(m => ({
      id: m.user_id,
      user_id: m.user_id,
      role_name: 'student',
      profiles: { full_name: m.profiles?.full_name, email: m.profiles?.email },
    })),
    isTeacher,
    isEnrolled: !!enrollment.data,
    joinRequestStatus: ((joinRequest.data as Row | null)?.status ?? 'none') as ClassPageData['joinRequestStatus'],
    publishedChallenges,
    occurrences: occurrences.data || [],
    notes,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// One session (components/SessionDetail.tsx)
// ─────────────────────────────────────────────────────────────────────────────

export interface SessionData {
  occurrence: Row | null
  materials: Row[]
  homework: Row | null
  /** The reader's own submissions, newest version first, each with its published grades. Students only. */
  mySubmissions: Row[]
  comments: Row[]
}

export async function loadSession(
  db: Db, userId: string, occurrenceId: string, asStudent: boolean,
): Promise<SessionData> {
  const [occ, mat, hw] = await Promise.all([
    db.from('class_occurrences').select('*').eq('id', occurrenceId).maybeSingle(),
    db.from('session_materials').select('*, profiles:uploaded_by(full_name, nickname)')
      .eq('occurrence_id', occurrenceId).eq('is_available', true).order('uploaded_at', { ascending: false }),
    db.from('homework_assignments').select('*').eq('occurrence_id', occurrenceId).maybeSingle(),
  ])
  if (occ.error) throw occ.error
  if (mat.error) throw mat.error
  if (hw.error) throw hw.error

  const homework = hw.data ?? null
  let mySubmissions: Row[] = []
  let comments: Row[] = []
  if (asStudent && homework) {
    const { data: subs, error } = await db
      .from('homework_submissions').select('*')
      .eq('assignment_id', homework.id).eq('student_id', userId).order('version', { ascending: false })
    if (error) throw error
    const ids = ((subs || []) as Row[]).map(s => s.id)
    if (ids.length > 0) {
      const [grades, commentRows] = await Promise.all([
        db.from('homework_grades').select('*').in('submission_id', ids).eq('status', 'published'),
        db.from('homework_submission_comments').select('*, profiles!inner(full_name, nickname)')
          .in('submission_id', ids).order('created_at', { ascending: true }),
      ])
      if (grades.error) console.error('[session] grades failed:', grades.error)
      mySubmissions = ((subs || []) as Row[]).map(s => ({
        ...s,
        homework_grades: ((grades.data || []) as Row[]).filter(g => g.submission_id === s.id),
      }))
      comments = commentRows.data || []
    }
  }

  return { occurrence: occ.data ?? null, materials: mat.data || [], homework, mySubmissions, comments }
}
