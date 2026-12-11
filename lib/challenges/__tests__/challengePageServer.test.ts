import { describe, it, expect } from 'vitest'
import { loadChallengePage } from '../challengePageServer'
import { fakeSupabase, filter, type FakeQuery } from '@/lib/testing/fakeSupabase'

const CH = 'c-1'
const submission = (id: string, user: string) => ({ id, user_id: user, content: 'x', submitted_at: '2026-12-01', profiles: { full_name: user, nickname: null } })

function world(opts: { teacher?: boolean; ownSubmission?: boolean; challengeDate?: string }) {
  return (q: FakeQuery) => {
    switch (q.table) {
      case 'daily_challenges':
        return { data: { id: CH, title: 'T', challenge_date: opts.challengeDate ?? '2000-01-01', tag_ids: ['tag1'] } }
      case 'user_roles':
        return { data: opts.teacher ? [{ role_id: 'r-t' }] : [] }
      case 'roles':
        return { data: [{ name: 'teacher' }] }
      case 'book_skins':
        return { data: [{ skin_type: 'cover', image_url: 'cover.png', id: 'sk' }, { skin_type: 'page', image_url: 'page.png' }] }
      case 'challenge_tags':
        return { data: [{ id: 'tag1', challenge_tag_names: [{ language: 'en', name: 'Algebra' }, { language: 'zh', name: '代数' }] }] }
      case 'challenge_assignments':
        return { data: [{ class_id: 'k1' }] }
      case 'class_members':
        return { data: [{ user_id: 's1' }, { user_id: 's2' }] }
      case 'challenge_student_assignments':
        return { data: [{ student_id: 's3' }, { student_id: 's1' }] }
      case 'challenge_submissions': {
        if (q.head) return { count: 2 }
        const user = filter(q, 'eq', 'user_id')
        if (user) return { data: opts.ownSubmission ? [submission('own', 'me')] : [] }
        const all = [submission('own', 'me'), submission('other', 's1')]
        return { data: filter(q, 'neq', 'user_id') ? all.filter(s => s.user_id !== 'me') : all }
      }
      case 'submission_comments': {
        const ids = filter(q, 'in', 'submission_id') as string[]
        return { data: ids.map(id => ({ id: `cm-${id}`, submission_id: id })) }
      }
      default:
        return { data: null }
    }
  }
}

describe('loadChallengePage', () => {
  it('gives a teacher every submission, the student count and their comments', async () => {
    const db = fakeSupabase(world({ teacher: true }))
    const page = await loadChallengePage(db.client, 'me', CH)
    expect(page.isTeacher).toBe(true)
    expect(page.otherSubmissions?.map(s => s.id)).toEqual(['own', 'other'])
    expect(page.totalStudents).toBe(3) // s1, s2 from the class + s3 individually
    expect(page.totalSubmissionCount).toBe(2)
    expect(page.comments.map(c => c.submission_id).sort()).toEqual(['other', 'own'])
    expect(page.tagNames).toEqual({ tag1: { en: 'Algebra', zh: '代数' } })
    expect(page.book).toMatchObject({ coverUrl: 'cover.png', pageUrl: 'page.png' })
  })

  it("shows a student who has handed in the others' work, not their own twice", async () => {
    const db = fakeSupabase(world({ ownSubmission: true }))
    const page = await loadChallengePage(db.client, 'me', CH)
    expect(page.userSubmission?.id).toBe('own')
    expect(page.otherSubmissions?.map(s => s.id)).toEqual(['other'])
    expect(page.assignedClassIds).toEqual(['k1'])
  })

  it('shows a student who has not handed in nobody else’s work', async () => {
    const db = fakeSupabase(world({}))
    const page = await loadChallengePage(db.client, 'me', CH)
    expect(page.userSubmission).toBeNull()
    expect(page.otherSubmissions).toBeNull()
    expect(db.log.some(q => q.table === 'submission_comments')).toBe(false)
  })

  it('flags a challenge that is not out yet for a student, and loads nothing else', async () => {
    const db = fakeSupabase(world({ challengeDate: '2999-01-01' }))
    const page = await loadChallengePage(db.client, 'me', CH)
    expect(page.notYetOpen).toBe(true)
    expect(db.log.some(q => q.table === 'challenge_submissions')).toBe(false)
  })

  it('returns a null challenge when it does not exist anywhere', async () => {
    const db = fakeSupabase(q => (q.table === 'user_roles' ? { data: [] } : { data: null }))
    const page = await loadChallengePage(db.client, 'me', CH)
    expect(page.challenge).toBeNull()
  })
})
