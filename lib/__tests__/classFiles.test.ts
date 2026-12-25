import { describe, expect, it } from 'vitest'
import { classFileHref } from '@/lib/classFiles'

describe('classFileHref', () => {
  it.each([
    'https://henrymathclassroom.com/sb/storage/v1/object/public/',
    'https://ref.supabase.co/storage/v1/object/public/',
  ])('sends a saved address on %s to the checking route', base => {
    expect(classFileHref(`${base}homework-submissions/a1/s1/17-my%20work.pdf`))
      .toBe('/api/class-files/homework-submissions/a1/s1/17-my%20work.pdf')
    expect(classFileHref(`${base}session-materials/c1/o1/x.pdf?download=1`))
      .toBe('/api/class-files/session-materials/c1/o1/x.pdf')
  })

  it('leaves public pictures, recordings and note links alone', () => {
    for (const url of [
      'https://henrymathclassroom.com/sb/storage/v1/object/public/challenge-images/u/x.png',
      'https://pan.baidu.com/s/1',
      '/api/class-notes/1?langs=en',
    ]) expect(classFileHref(url)).toBe(url)
  })

  it('refuses what is not a web address', () => {
    for (const url of ['javascript:alert(1)', '//evil.example', '/\\evil.example', '', null, undefined]) {
      expect(classFileHref(url)).toBeUndefined()
    }
  })
})
