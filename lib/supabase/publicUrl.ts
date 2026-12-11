/**
 * Where a browser should send Supabase traffic, and what stored URLs should say.
 *
 * Students in mainland China cannot reach *.supabase.co. The first fix was a
 * proxy subdomain, thgaokonzsabpvhfbfdy.henrymathclassroom.com (see
 * next.config.js). That works on most networks, but Vercel's DNS gives the
 * subdomain an address range China Mobile cannot reach, while the site's own
 * domain resolves elsewhere. The symptom: the login page opens, and the Sign in
 * button does nothing.
 *
 * So browser traffic now goes to a path on the site's own origin,
 * https://henrymathclassroom.com/sb/..., which is reachable by definition: the
 * student is already looking at a page from it. next.config.js rewrites /sb/*
 * straight through to Supabase.
 *
 * The subdomain still names the browser client (lib/supabase/client.ts),
 * because supabase-js derives the session cookie name from that hostname and
 * the server components read that exact cookie. Only the requests move.
 *
 * With NEXT_PUBLIC_SUPABASE_BROWSER_URL unset every function here is a no-op,
 * so the fallback is the behaviour we had before any of this existed.
 */

/** The path on the site's own origin that next.config.js forwards to Supabase. */
export const SAME_ORIGIN_PREFIX = '/sb'

function origin(value: string | undefined | null): string | null {
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

/**
 * The site's own origin, derived from the proxy subdomain by dropping its first
 * label: thgaokonzsabpvhfbfdy.henrymathclassroom.com -> henrymathclassroom.com.
 * Null when that would leave a bare top-level domain.
 */
export function siteOriginFor(browserUrl: string | undefined | null): string | null {
  if (!browserUrl) return null
  try {
    const url = new URL(browserUrl)
    const labels = url.hostname.split('.')
    if (labels.length < 3) return null
    return `${url.protocol}//${labels.slice(1).join('.')}${url.port ? `:${url.port}` : ''}`
  } catch {
    return null
  }
}

/** The Supabase origins a URL might start with: the direct one and the proxy subdomain. */
function supabaseOrigins(): { direct: string | null; browser: string | null } {
  return {
    direct: origin(process.env.NEXT_PUBLIC_SUPABASE_URL),
    browser: origin(process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL),
  }
}

/**
 * Re-point a Supabase URL at `base` + /sb. Anything that isn't a Supabase URL,
 * or a URL already on `base`, is returned as it came in.
 */
export function rebaseSupabaseUrl(url: string, base: string): string {
  const { direct, browser } = supabaseOrigins()
  const target = `${base.replace(/\/$/, '')}${SAME_ORIGIN_PREFIX}`
  for (const from of [direct, browser]) {
    if (from && from !== base && url.startsWith(from)) {
      const rest = url.slice(from.length)
      // Only whole-origin matches: https://x.supabase.co must not eat https://x.supabase.co.evil
      if (rest === '' || rest.startsWith('/') || rest.startsWith('?') || rest.startsWith('#')) {
        return target + rest
      }
    }
  }
  return url
}

/**
 * Storage URLs that end up in the database are read back by a browser, so they
 * have to name a host the browser can reach, and a stored URL outlives the
 * request that made it. Pass getPublicUrl() results through here before storing
 * them, or before sending them to a page.
 */
export function toBrowserPublicUrl<T extends string | null | undefined>(url: T): T {
  if (!url) return url

  const { direct, browser } = supabaseOrigins()
  if (!direct || !browser || direct === browser) return url

  const site = siteOriginFor(process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL)
  if (!site) return url

  return rebaseSupabaseUrl(url, site) as T
}
