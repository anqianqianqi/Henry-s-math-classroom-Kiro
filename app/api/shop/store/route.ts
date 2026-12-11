// app/api/shop/store/route.ts
// Everything the student store page needs, in one request.
//
// The page used to make about fifteen requests from the browser, several one
// after another, and counted sales by downloading every purchase ever made.
// Each request is a round trip to the US, which students in China feel most.
// See lib/shop/storeServer.ts for what is loaded and why.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { loadStore, StoreLoadError } from '@/lib/shop/storeServer'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const db = createRouteHandlerClient({ cookies })
    const { data: { session } } = await db.auth.getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const service = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    )

    const store = await loadStore(db as any, service, session.user.id)
    return NextResponse.json(store, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (err) {
    if (err instanceof StoreLoadError) {
      return NextResponse.json({ error: err.message }, { status: 500 })
    }
    console.error('[shop/store] Unhandled error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
