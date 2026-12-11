import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { rebaseSupabaseUrl, siteOriginFor, toBrowserPublicUrl } from '../supabase/publicUrl'
import { sameOriginBase } from '../supabase/client'

const DIRECT = 'https://thgaokonzsabpvhfbfdy.supabase.co'
const BROWSER = 'https://thgaokonzsabpvhfbfdy.henrymathclassroom.com'
const SAME = 'https://henrymathclassroom.com/sb'

const original = {
  direct: process.env.NEXT_PUBLIC_SUPABASE_URL,
  browser: process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL,
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = DIRECT
  process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL = BROWSER
})

afterEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = original.direct
  process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL = original.browser
})

describe('toBrowserPublicUrl', () => {
  it('swaps the Supabase host for a path on the site itself', () => {
    expect(toBrowserPublicUrl(`${DIRECT}/storage/v1/object/public/challenge-images/a.png`))
      .toBe(`${SAME}/storage/v1/object/public/challenge-images/a.png`)
  })

  it('moves proxy-subdomain URLs onto the site too', () => {
    expect(toBrowserPublicUrl(`${BROWSER}/storage/v1/object/public/challenge-images/a.png`))
      .toBe(`${SAME}/storage/v1/object/public/challenge-images/a.png`)
  })

  it('keeps the path, query and fragment exactly as they were', () => {
    expect(toBrowserPublicUrl(`${DIRECT}/storage/v1/object/public/b/c%20d.png?token=x#y`))
      .toBe(`${SAME}/storage/v1/object/public/b/c%20d.png?token=x#y`)
  })

  it('does not match a longer host that merely starts the same', () => {
    const lookalike = `${DIRECT}.evil.com/x.png`
    expect(toBrowserPublicUrl(lookalike)).toBe(lookalike)
  })

  it('leaves URLs from other hosts alone', () => {
    const other = 'https://example.com/pic.png'
    expect(toBrowserPublicUrl(other)).toBe(other)
  })

  it('passes null and undefined straight through', () => {
    expect(toBrowserPublicUrl(null)).toBeNull()
    expect(toBrowserPublicUrl(undefined)).toBeUndefined()
    expect(toBrowserPublicUrl('')).toBe('')
  })

  it('is a no-op when no browser URL is configured', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL
    const url = `${DIRECT}/storage/v1/object/public/x.png`
    expect(toBrowserPublicUrl(url)).toBe(url)
  })

  it('is a no-op when both URLs are the same host', () => {
    process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL = DIRECT
    const url = `${DIRECT}/storage/v1/object/public/x.png`
    expect(toBrowserPublicUrl(url)).toBe(url)
  })

  it('survives a malformed browser URL rather than throwing', () => {
    process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL = 'not a url'
    const url = `${DIRECT}/storage/v1/object/public/x.png`
    expect(toBrowserPublicUrl(url)).toBe(url)
  })

  it('is idempotent — a URL already on the site is unchanged', () => {
    const already = `${SAME}/storage/v1/object/public/x.png`
    expect(toBrowserPublicUrl(already)).toBe(already)
    expect(toBrowserPublicUrl(toBrowserPublicUrl(`${DIRECT}/a`))).toBe(`${SAME}/a`)
  })
})

describe('siteOriginFor', () => {
  it('drops the project-ref label', () => {
    expect(siteOriginFor(BROWSER)).toBe('https://henrymathclassroom.com')
  })
  it('refuses to reduce to a bare top-level domain', () => {
    expect(siteOriginFor('https://example.com')).toBeNull()
  })
  it('survives junk', () => {
    expect(siteOriginFor('not a url')).toBeNull()
    expect(siteOriginFor(undefined)).toBeNull()
  })
})

describe('rebaseSupabaseUrl (browser requests)', () => {
  it('sends API calls to /sb on the page origin', () => {
    expect(rebaseSupabaseUrl(`${BROWSER}/auth/v1/token?grant_type=password`, 'https://www.henrymathclassroom.com'))
      .toBe('https://www.henrymathclassroom.com/sb/auth/v1/token?grant_type=password')
  })
  it('leaves other URLs alone', () => {
    expect(rebaseSupabaseUrl('https://example.com/x', 'https://henrymathclassroom.com')).toBe('https://example.com/x')
  })
})

describe('sameOriginBase', () => {
  const at = (origin: string) => ({ origin, hostname: new URL(origin).hostname })

  it('uses the page origin on the site domain and on www', () => {
    expect(sameOriginBase(BROWSER, at('https://henrymathclassroom.com'))).toBe('https://henrymathclassroom.com')
    expect(sameOriginBase(BROWSER, at('https://www.henrymathclassroom.com'))).toBe('https://www.henrymathclassroom.com')
  })
  it('uses the page origin on Vercel preview deployments, like the live site', () => {
    expect(sameOriginBase(BROWSER, at('https://henry-abc.vercel.app'))).toBe('https://henry-abc.vercel.app')
  })
  it('stays off on localhost and other hosts', () => {
    expect(sameOriginBase(BROWSER, at('http://localhost:3000'))).toBeNull()
    expect(sameOriginBase(BROWSER, at('https://example.com'))).toBeNull()
  })
  it('stays off without a browser URL or outside a browser', () => {
    expect(sameOriginBase(undefined, at('https://henrymathclassroom.com'))).toBeNull()
    expect(sameOriginBase(BROWSER, undefined)).toBeNull()
  })
})
