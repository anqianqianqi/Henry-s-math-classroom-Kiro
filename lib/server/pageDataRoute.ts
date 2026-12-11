// lib/server/pageDataRoute.ts
// The shared shape of an /api/page-data/* route: read the signed-in reader
// from their cookie, run a loader with THEIR client (so row-level security
// applies exactly as it did in the browser), and answer in JSON.

import 'server-only'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { PageDataNotFound } from './pageDataErrors'

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** A YYYY-MM-DD query parameter, or null when missing or malformed. */
export function dateParam(url: URL, name: string): string | null {
  const v = url.searchParams.get(name)
  return v && DATE.test(v) ? v : null
}

export async function servePageData<T>(
  label: string,
  load: (db: SupabaseClient<any>, user: User) => Promise<T>,
): Promise<NextResponse> {
  try {
    const db = createRouteHandlerClient({ cookies }) as unknown as SupabaseClient<any>
    const { data: { session } } = await db.auth.getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await load(db, session.user)
    return NextResponse.json(body, { status: 200, headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    if (err instanceof PageDataNotFound) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    console.error(`[page-data/${label}]`, err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export { PageDataNotFound }
