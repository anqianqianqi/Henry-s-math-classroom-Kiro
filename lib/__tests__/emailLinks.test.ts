import { describe, expect, it } from 'vitest'
import { buildEmailLink, emailSiteOrigin, safeNextPath } from '@/lib/auth/emailLinks'

describe('emailSiteOrigin', () => {
  const req = 'https://henry-abc.vercel.app/api/auth/forgot-password'

  it('uses the live domain derived from the proxy subdomain', () => {
    expect(
      emailSiteOrigin(
        { browserUrl: 'https://thgaokonzsabpvhfbfdy.henrymathclassroom.com', appUrl: 'https://henry-abc.vercel.app' },
        req
      )
    ).toBe('https://henrymathclassroom.com')
  })

  it('falls back to NEXT_PUBLIC_APP_URL, then the request origin', () => {
    expect(emailSiteOrigin({ appUrl: 'https://example.com/some/path' }, req)).toBe('https://example.com')
    expect(emailSiteOrigin({}, req)).toBe('https://henry-abc.vercel.app')
    expect(emailSiteOrigin({ appUrl: 'not a url' }, req)).toBe('https://henry-abc.vercel.app')
  })
})

describe('buildEmailLink', () => {
  it('points at /auth/callback on our own site, never at Supabase', () => {
    const link = buildEmailLink('https://henrymathclassroom.com', 'abc123', 'recovery', '/reset-password')
    const url = new URL(link)
    expect(url.origin).toBe('https://henrymathclassroom.com')
    expect(url.pathname).toBe('/auth/callback')
    expect(url.searchParams.get('token_hash')).toBe('abc123')
    expect(url.searchParams.get('type')).toBe('recovery')
    expect(url.searchParams.get('next')).toBe('/reset-password')
    expect(link).not.toContain('supabase')
  })
})

describe('safeNextPath', () => {
  it('keeps same-site paths and rejects anything that could leave the site', () => {
    expect(safeNextPath('/reset-password')).toBe('/reset-password')
    expect(safeNextPath(null)).toBe('/dashboard')
    expect(safeNextPath('https://evil.example')).toBe('/dashboard')
    expect(safeNextPath('//evil.example')).toBe('/dashboard')
    expect(safeNextPath('/\\evil.example')).toBe('/dashboard')
  })
})
