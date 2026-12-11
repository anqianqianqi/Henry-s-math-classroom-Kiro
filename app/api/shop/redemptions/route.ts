// app/api/shop/redemptions/route.ts
// Returns the authenticated student's redemption history with item titles and
// blindbox prize images.
//
// The work lives in lib/shop/storeServer.ts, shared with /api/shop/store.
//
// Uses service role so item titles resolve even for deactivated/deleted items.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { loadStudentRedemptions } from '@/lib/shop/storeServer'

export async function GET() {
  try {
    const authClient = createRouteHandlerClient({ cookies })
    const { data: { session } } = await authClient.auth.getSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userId = session.user.id

    const serviceClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    let result
    try {
      result = await loadStudentRedemptions(serviceClient, userId)
    } catch (redemptionsError) {
      console.error('[shop/redemptions] error:', redemptionsError)
      return NextResponse.json({ error: 'Failed to fetch redemptions' }, { status: 500 })
    }

    return NextResponse.json({ redemptions: result }, { status: 200 })
  } catch (err) {
    console.error('[shop/redemptions] Unhandled error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
