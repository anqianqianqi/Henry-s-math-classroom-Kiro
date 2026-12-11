import { describe, it, expect } from 'vitest'
import { loadDashboard } from '../dashboardServer'
import { fakeSupabase, filter, type FakeQuery } from '@/lib/testing/fakeSupabase'

const range = { from: '2026-12-01', to: '2026-12-31' }

function world(teacher: boolean) {
  return (q: FakeQuery) => {
    switch (q.table) {
      case 'profiles': return { data: { id: 'me', first_name: 'Amy' } }
      case 'user_roles':
        // Own roles, and (for the comment badge) who the teachers are.
        if (filter(q, 'eq', 'user_id')) return { data: teacher ? [{ role_id: 'r-t' }] : [] }
        return { data: [{ user_id: 'teach' }] }
      case 'roles': return { data: [{ id: 'r-t', name: 'teacher' }] }
      case 'class_members': return { data: [{ class_id: 'k1' }, { class_id: 'k1' }] }
      case 'challenge_assignments': return { data: [{ challenge_id: 'a' }, { challenge_id: 'b' }] }
      case 'challenge_student_assignments': return { data: [{ challenge_id: 'c' }] }
      case 'daily_challenges': {
        if (filter(q, 'eq', 'challenge_date')) return { data: [{ id: 'a', title: 'Today A', challenge_date: '2026-12-11' }] }
        if (filter(q, 'lte', 'challenge_date') && !filter(q, 'gte', 'challenge_date')) return { data: [{ id: 'a' }, { id: 'b' }] }
        if (filter(q, 'gte', 'challenge_date')) return { data: [{ id: 'a', title: 'Today A', challenge_date: '2026-12-11', max_points: 10 }] }
        return { data: [{ id: 'c', title: 'Old C', challenge_date: '2026-11-01' }] }
      }
      case 'challenge_submissions':
        if (filter(q, 'not', 'points')) return { data: [] }
        if (filter(q, 'in', 'challenge_id') && !filter(q, 'eq', 'user_id')) return { data: [] }
        if (filter(q, 'in', 'challenge_id')) {
          const ids = filter(q, 'in', 'challenge_id') as string[]
          return ids.includes('c') ? { data: [{ id: 's-a', challenge_id: 'a' }, { id: 's-c', challenge_id: 'c' }] } : { data: [{ challenge_id: 'a', points: 7 }] }
        }
        return { data: [{ submitted_at: '2026-12-11T15:00:00Z' }] }
      case 'submission_comments': return { data: [{ submission_id: 's-c', created_at: '2026-11-02T00:00:00Z' }] }
      case 'student_wallets': return { data: { total_earned: 50, spendable_balance: 20, ta_earned: 3, ta_balance: 1 } }
      case 'bubble_room_questions': return { count: 2 }
      case 'classes': return { data: [{ id: 'k1', name: 'Algebra' }] }
      case 'class_occurrences': return { data: [{ id: 'o1', class_id: 'k1' }] }
      default: return { data: null }
    }
  }
}

describe('loadDashboard', () => {
  it('loads a student page, reading class membership once', async () => {
    const db = fakeSupabase(world(false))
    const d = await loadDashboard(db.client, { id: 'me', email: 'me@x' }, range)
    expect(d.isTeacher).toBe(false)
    expect(d.stats).toMatchObject({ classesCount: 1, challengesCount: 2, totalScore: 50, spendableBalance: 20, taScore: 3, taBalance: 1 })
    expect(d.openBubbles).toBe(2)
    expect(d.assignedChallengeIds?.sort()).toEqual(['a', 'b', 'c'])
    expect(d.today.challenges.map(c => [c.id, c.isToday])).toEqual([['a', true], ['c', false]])
    expect(d.today.latestTeacherCommentAt).toEqual({ 's-c': '2026-11-02T00:00:00Z' })
    expect(d.month.marks).toEqual({ a: 7 })
    expect(d.classes).toEqual([{ id: 'k1', name: 'Algebra' }])
    expect(db.log.filter(q => q.table === 'class_members')).toHaveLength(1)
  })

  it('skips the student tiles for a teacher', async () => {
    const db = fakeSupabase(world(true))
    const d = await loadDashboard(db.client, { id: 'me' }, range)
    expect(d.isTeacher).toBe(true)
    expect(d.stats).toBeNull()
    expect(d.assignedChallengeIds).toBeNull()
    expect(d.month.occurrences).toHaveLength(1)
    expect(db.log.some(q => q.table === 'student_wallets' || q.table === 'user_pet_room')).toBe(false)
  })
})
