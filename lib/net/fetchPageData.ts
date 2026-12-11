/**
 * Load a page's data from one of our own /api routes, retrying once.
 *
 * Pages that used to make dozens of Supabase requests from the browser now
 * make one request here, and the server does the rest next to the database.
 * That one request crosses the Pacific for students in China, where a single
 * dropped connection is common enough that it should not cost them the page:
 * a network failure or a 5xx is tried once more after a short pause before the
 * page shows its error screen.
 *
 * A 401 is not retried — the session is gone, and the caller sends the reader
 * to /login.
 */

export class PageDataError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message)
    this.name = 'PageDataError'
  }
}

const RETRY_DELAY_MS = 800

function retryable(err: unknown): boolean {
  if (!(err instanceof PageDataError)) return true // fetch threw: network failure
  return err.status === null || err.status >= 500
}

async function fetchOnce<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal })
  } catch (err) {
    if ((err as any)?.name === 'AbortError') throw err
    throw new PageDataError(String((err as any)?.message ?? err), null)
  }
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body?.error) message = String(body.error)
    } catch { /* not JSON */ }
    throw new PageDataError(message, res.status)
  }
  return (await res.json()) as T
}

export async function fetchPageData<T>(
  url: string,
  opts: { signal?: AbortSignal; retries?: number; delayMs?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? 1
  const delayMs = opts.delayMs ?? RETRY_DELAY_MS
  let attempt = 0
  for (;;) {
    try {
      return await fetchOnce<T>(url, opts.signal)
    } catch (err) {
      if ((err as any)?.name === 'AbortError') throw err
      if (attempt >= retries || !retryable(err)) throw err
      attempt++
      await new Promise(r => setTimeout(r, delayMs))
    }
  }
}

/** True when the error means "not signed in". */
export function isUnauthorized(err: unknown): boolean {
  return err instanceof PageDataError && err.status === 401
}
