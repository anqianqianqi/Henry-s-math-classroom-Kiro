import { describe, it, expect } from 'vitest'
import { activeTab, shouldShowStudentNav } from '@/components/StudentNav'

describe('student navigation bar', () => {
  it('shows on student pages', () => {
    for (const p of ['/dashboard', '/challenges', '/challenges/new', '/shop', '/progress', '/bubble-room', '/classes/abc', '/settings']) {
      expect(shouldShowStudentNav(p), p).toBe(true)
    }
  })
  it('stays away from sign-in, problem pages and teacher tools', () => {
    for (const p of [null, '/', '/login', '/auth/callback', '/admin', '/admin/shop', '/studio', '/grading', '/challenges/1234-abcd', '/students/x']) {
      expect(shouldShowStudentNav(p), String(p)).toBe(false)
    }
  })
  it('lights the tab a page belongs to', () => {
    expect(activeTab('/dashboard')).toBe('/dashboard')
    expect(activeTab('/classes/explore')).toBe('/challenges')
    expect(activeTab('/decorations/pet-room')).toBe('/shop')
    expect(activeTab('/progress')).toBe('/progress')
    expect(activeTab('/somewhere')).toBeNull()
  })
})
