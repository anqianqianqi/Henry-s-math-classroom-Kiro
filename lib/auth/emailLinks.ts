import { siteOriginFor } from '@/lib/supabase/publicUrl'

/**
 * Links in sign-up and password-reset emails.
 *
 * Supabase's own email links go to https://<project>.supabase.co/auth/v1/verify,
 * which students in mainland China cannot open: the email arrives and the
 * button does nothing. So the server asks Supabase for the bare token
 * (auth.admin.generateLink returns it as hashed_token) and the email links to
 * our own /auth/callback, which hands the token to verifyOtp in the browser.
 * That call travels through /sb on the site's own origin like every other
 * browser request (lib/supabase/client.ts), so it works wherever the site does.
 */

export type EmailLinkType = 'signup' | 'recovery'

/**
 * The site origin an email should point at. The live domain wins, derived from
 * the proxy subdomain exactly as the browser client does, then
 * NEXT_PUBLIC_APP_URL, then the origin the request itself came in on (preview
 * builds, local dev).
 */
export function emailSiteOrigin(
  env: { browserUrl?: string; appUrl?: string },
  requestUrl: string
): string {
  const live = siteOriginFor(env.browserUrl)
  if (live) return live
  if (env.appUrl) {
    try {
      return new URL(env.appUrl).origin
    } catch {
      // fall through
    }
  }
  return new URL(requestUrl).origin
}

/** /auth/callback on the given origin, carrying the token and where to go next. */
export function buildEmailLink(
  site: string,
  hashedToken: string,
  type: EmailLinkType,
  next: string
): string {
  const url = new URL('/auth/callback', site)
  url.searchParams.set('token_hash', hashedToken)
  url.searchParams.set('type', type)
  url.searchParams.set('next', next)
  return url.toString()
}

/** Only same-site paths, so a crafted link cannot bounce a student elsewhere. */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback
  return next
}

export function emailSiteOriginFromEnv(requestUrl: string): string {
  return emailSiteOrigin(
    {
      browserUrl: process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL,
      appUrl: process.env.NEXT_PUBLIC_APP_URL,
    },
    requestUrl
  )
}
