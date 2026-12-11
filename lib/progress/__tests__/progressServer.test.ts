import { describe, it, expect } from 'vitest'
import { loadClassProgress, loadStudentProgress } from '../progressServer'
import { PageDataNotFound } from '@/lib/server/pageDataErrors'
import { fakeSupabase, type FakeQuery } from '@/lib/testing/fakeSupabase'

// A reader with no teacher role.
const student = (q: FakeQuery) => {
  switch (q.table) {
    case 'user_roles': return { data: [] }
    case 'profiles': return { data: { id: 'me', first_name: 'Amy' } }
    case 'class_members': return { data: [] }
    case 'challenge_student_assignments': return { data: [] }
    default: return { data: [] }
  }
}

describe('progress access', () => {
  it('does not let a student open someone else', async () => {
    await expect(loadStudentProgress(fakeSupabase(student).client, 'me', { studentId: 'other', lang: 'en' }))
      .rejects.toBeInstanceOf(PageDataNotFound)
  })
  it('does not let a student open a class overview', async () => {
    await expect(loadClassProgress(fakeSupabase(student).client, 'me', { classId: 'k1', lang: 'en' }))
      .rejects.toBeInstanceOf(PageDataNotFound)
  })
  it('serves a student their own page', async () => {
    const out = await loadStudentProgress(fakeSupabase(student).client, 'me', { lang: 'en' })
    expect(out).toMatchObject({ student: { id: 'me', name: 'Amy' }, viewingAsTeacher: false, isTeacher: false, topics: [] })
  })
})
