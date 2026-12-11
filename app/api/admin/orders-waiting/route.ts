// app/api/admin/orders-waiting/route.ts
// Teacher-only: how many physical prizes are bought but not yet handed out.
// Feeds the "Store orders waiting" tile on /admin.
//
// Uses the service role because redemptions are only readable by their buyer
// under RLS. Returns a count only, never rows.
//
// "Waiting" is the store's own definition (see /admin/shop, "Prizes to hand
// out"): not refunded, not handed out, and the item is a physical prize.
// handed_out_at arrives with migration 20261220_store_sales_counts_and_prize_handout (store PR 6);
// until that runs the column is missing, so this falls back to counting every
// unrefunded physical prize as waiting.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const PHYSICAL_TYPES = ['physical', 'physical_blindbox']

export async function GET() {
  try {
    const authClient = createRouteHandlerClient({ cookies })
    const { data: { session } } = await authClient.auth.getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { data: roles } = await authClient
      .from('user_roles')
      .select('roles!inner(name)')
      .eq('user_id', session.user.id)
      .is('class_id', null)
    const isTeacher = (roles as any[])?.some((r: any) =>
      r.roles?.name === 'teacher' || r.roles?.name === 'administrator'
    )
    if (!isTeacher) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    const base = () => admin
      .from('redemptions')
      .select('id, shop_items!inner(commodity_type)', { count: 'exact', head: true })
      .is('refunded_at', null)
      .in('shop_items.commodity_type', PHYSICAL_TYPES)

    let { count, error } = await base().is('handed_out_at', null)
    // 42703 = undefined_column: the hand-out migration has not run yet.
    if (error && (error.code === '42703' || /handed_out_at/.test(error.message))) {
      ;({ count, error } = await base())
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ count: count ?? 0 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed' }, { status: 500 })
  }
}
