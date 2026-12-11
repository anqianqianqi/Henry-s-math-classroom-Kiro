// app/api/shop/handout/route.ts
// Teacher-only: mark a physical prize as handed out (or undo it).
// Body: { redemption_id: string, handed_out?: boolean }  (handed_out defaults to true)
//
// Needs the handed_out_at / handed_out_by columns from
// supabase/migrations/20261220_store_sales_counts_and_prize_handout.sql.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const redemptionId: unknown = body?.redemption_id
    const handedOut = body?.handed_out !== false
    if (typeof redemptionId !== 'string' || !redemptionId) {
      return NextResponse.json({ error: 'redemption_id is required' }, { status: 400 })
    }

    const supabase = createRouteHandlerClient({ cookies })
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { data: roles } = await supabase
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

    const { data, error } = await admin
      .from('redemptions')
      .update(handedOut
        ? { handed_out_at: new Date().toISOString(), handed_out_by: session.user.id }
        : { handed_out_at: null, handed_out_by: null })
      .eq('id', redemptionId)
      .select('id, handed_out_at')
      .maybeSingle()

    if (error) {
      // 42703 = column does not exist: the migration hasn't been run yet.
      const status = error.code === '42703' ? 409 : 500
      return NextResponse.json({ error: error.message, code: error.code }, { status })
    }
    if (!data) return NextResponse.json({ error: 'Redemption not found' }, { status: 404 })

    return NextResponse.json({ redemption: data })
  } catch (err) {
    console.error('[shop/handout]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
