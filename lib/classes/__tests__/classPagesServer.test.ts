import { describe, it, expect } from 'vitest'
import { loadClassesList, loadClassPage, loadSession } from '../classPagesServer'
import { fakeSupabase, filter, type FakeQuery } from '@/lib/testing/fakeSupabase'

function world(teacher: boolean) {
  return (q: FakeQuery) => {
    switch (q.table) {
      case 'user_roles': return { data: teacher ? [{ role_id: 'r', roles: { name: 'teacher' } }] : [] }
      case 'class_members':
        if (filter(q, 'eq', 'user_id') && filter(q, 'eq', 'class_id')) return { data: { id: 'm1' } }
        if (filter(q, 'eq', 'user_id')) return { data: [{ class_id: 'k1' }] }
        return { data: [{ user_id: 's1', profiles: { full_name: 'Sam', email: 's@x' } }] }
      case 'classes':
        if (q.single) return { data: { id: 'k1', name: 'Algebra', profiles: { full_name: 'Henry' } } }
        return { data: teacher ? [{ id: 'k1' }, { id: 'k2' }] : [{ id: 'k1' }] }
      case 'class_join_requests': return { data: null }
      case 'challenge_assignments': return { data: [{ challenge_id: 'c1' }] }
      case 'daily_challenges': return { data: [{ id: 'c1', title: 'P', challenge_date: '2026-12-01', max_points: 10 }] }
      case 'class_occurrences':
        if (filter(q, 'eq', 'id')) return { data: { id: 'o1', class_id: 'k1' } }
        return { data: [{ id: 'o1', class_id: 'k1', occurrence_date: '2999-01-01', start_time: '10:00:00', end_time: '11:00:00', status: 'upcoming' }] }
      case 'session_materials': return { data: [{ id: 'mat1' }] }
      case 'homework_assignments': return { data: { id: 'hw1' } }
      case 'homework_submissions': return { data: [{ id: 'sub2', version: 2 }, { id: 'sub1', version: 1 }] }
      case 'homework_grades': return { data: [{ id: 'g', submission_id: 'sub2', status: 'published' }] }
      case 'homework_submission_comments': return { data: [{ id: 'cm', submission_id: 'sub2' }] }
      default: return { data: null }
    }
  }
}

describe('loadClassesList', () => {
  it('shows a student only their own classes', async () => {
    const db = fakeSupabase(world(false))
    const d = await loadClassesList(db.client, 'me')
    expect(d.isTeacher).toBe(false)
    expect(d.classes.map(c => c.id)).toEqual(['k1'])
    expect(Object.keys(d.meetings)).toEqual(['k1'])
  })
  it('shows a teacher every class', async () => {
    const d = await loadClassesList(fakeSupabase(world(true)).client, 'me')
    expect(d.isTeacher).toBe(true)
    expect(d.classes).toHaveLength(2)
  })
})

describe('loadClassPage', () => {
  it('returns the class, members, enrolment, problems and sessions together', async () => {
    const d = await loadClassPage(fakeSupabase(world(false)).client, 'me', 'k1')
    expect(d.classData?.name).toBe('Algebra')
    expect(d.members).toEqual([{ id: 's1', user_id: 's1', role_name: 'student', profiles: { full_name: 'Sam', email: 's@x' } }])
    expect(d.isEnrolled).toBe(true)
    expect(d.joinRequestStatus).toBe('none')
    expect(d.publishedChallenges.map(c => c.id)).toEqual(['c1'])
    expect(d.occurrences).toHaveLength(1)
  })
})

describe('loadSession', () => {
  it("attaches published grades and comments to a student's own hand-ins", async () => {
    const d = await loadSession(fakeSupabase(world(false)).client, 'me', 'o1', true)
    expect(d.homework?.id).toBe('hw1')
    expect(d.mySubmissions.map(s => [s.id, s.homework_grades.length])).toEqual([['sub2', 1], ['sub1', 0]])
    expect(d.comments).toHaveLength(1)
  })
  it('loads no hand-ins for a teacher', async () => {
    const db = fakeSupabase(world(true))
    const d = await loadSession(db.client, 'me', 'o1', false)
    expect(d.mySubmissions).toEqual([])
    expect(db.log.some(q => q.table === 'homework_submissions')).toBe(false)
  })
})
