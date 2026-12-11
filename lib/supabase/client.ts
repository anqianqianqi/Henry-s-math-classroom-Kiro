import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { Database } from '@/types/database'
import { rebaseSupabaseUrl, siteOriginFor, toBrowserPublicUrl } from './publicUrl'

/**
 * The browser's Supabase client.
 *
 * It is named after NEXT_PUBLIC_SUPABASE_BROWSER_URL when that is set — a
 * subdomain of this site whose first label is the project ref, so supabase-js
 * picks the same session cookie name the server components read (see the note
 * in next.config.js).
 *
 * The requests themselves go to /sb/* on the page's own origin, through
 * sameOriginFetch below. China Mobile cannot reach the address Vercel's DNS
 * gives the subdomain, but it can always reach the origin the page came from.
 * Realtime websockets are the one thing that still uses the subdomain; a
 * Vercel rewrite cannot carry a websocket either way.
 *
 * Unset, this falls back to the direct URL and behaves exactly as before.
 */

/** The origin to send requests to, or null to leave them where they are. */
export function sameOriginBase(
  browserUrl: string | undefined,
  location: { origin: string; hostname: string } | undefined
): string | null {
  if (!browserUrl || !location) return null
  const site = siteOriginFor(browserUrl)
  if (!site) return null
  const siteHost = new URL(site).hostname
  // Our own domain. The phone app loads the live domain, so it gets this too.
  if (location.hostname === siteHost || location.hostname === `www.${siteHost}`) return location.origin
  // Vercel preview deployments as well, so a preview behaves like the live
  // site and a change can be tried from China before it ships. Every build
  // that has the browser URL also has the /sb rewrite (next.config.js), so the
  // path exists wherever this is on.
  if (location.hostname.endsWith('.vercel.app')) return location.origin
  // Localhost and anything else keep using the subdomain, as before.
  return null
}

function sameOriginFetch(base: string): typeof fetch {
  return (input, init) => {
    if (typeof input === 'string') return fetch(rebaseSupabaseUrl(input, base), init)
    if (input instanceof URL) return fetch(rebaseSupabaseUrl(input.href, base), init)
    const moved = rebaseSupabaseUrl(input.url, base)
    return fetch(moved === input.url ? input : new Request(moved, input), init)
  }
}

export const createClient = () => {
  const browserUrl = process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL
  const url = browserUrl || process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('Missing Supabase environment variables. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.')
  }
  const base = sameOriginBase(browserUrl, typeof window === 'undefined' ? undefined : window.location)
  const client = createClientComponentClient<Database>({
    supabaseUrl: url,
    supabaseKey: key,
    ...(base ? { options: { global: { fetch: sameOriginFetch(base) } } } : {}),
  })
  return withReachablePublicUrls(client)
}

const PATCHED = Symbol.for('henry.reachablePublicUrls')

/**
 * getPublicUrl() builds its answer from the client's URL, which is the proxy
 * subdomain, and pages store that answer in the database. Route every one of
 * them through toBrowserPublicUrl, here once, rather than at each of the two
 * dozen upload sites.
 */
function withReachablePublicUrls<C extends { storage: { from: (id: string) => any } }>(client: C): C {
  const storage = client.storage as any
  if (storage[PATCHED]) return client
  const from = storage.from.bind(storage)
  storage.from = (id: string) => {
    const bucket = from(id)
    const getPublicUrl = bucket.getPublicUrl.bind(bucket)
    bucket.getPublicUrl = (...args: unknown[]) => {
      const result = getPublicUrl(...args)
      if (result?.data?.publicUrl) result.data.publicUrl = toBrowserPublicUrl(result.data.publicUrl)
      return result
    }
    return bucket
  }
  storage[PATCHED] = true
  return client
}
