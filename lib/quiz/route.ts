// lib/quiz/route.ts
// Who is asking, for the /api/quiz/* routes: the signed-in reader from their
// cookie, whether they are a teacher, and a service-role client to act with.
// The quiz tables are teacher-only under RLS; these routes are the only way a
// student reaches them, and they decide what that student may see.

import 'server-only'
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { loadRoles } from '@/lib/dashboard/dashboardServer'
import { QuizError } from './server'

export interface QuizCaller {
  userId: string
  isTeacher: boolean
  db: SupabaseClient<any>
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function serviceDb(): SupabaseClient<any> {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function quizCaller(): Promise<QuizCaller | NextResponse> {
  const auth = createRouteHandlerClient({ cookies }) as unknown as SupabaseClient<any>
  const { data: { session } } = await auth.auth.getSession()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: 'serverConfig' }, { status: 500 })
  const { isTeacher } = await loadRoles(auth, session.user.id)
  return { userId: session.user.id, isTeacher, db: serviceDb() }
}

export function teacherOnly(caller: QuizCaller): NextResponse | null {
  return caller.isTeacher ? null : NextResponse.json({ error: 'forbidden' }, { status: 403 })
}

export function quizJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/** Runs a handler and turns a QuizError into its status, anything else into a 500. */
export async function quizHandle(label: string, run: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await run()
  } catch (err) {
    if (err instanceof QuizError) return quizJson({ error: err.code }, err.status)
    console.error(`[quiz/${label}]`, err)
    return quizJson({ error: 'server' }, 500)
  }
}

export async function readJson(req: Request): Promise<any> {
  try { return await req.json() } catch { return null }
}

export function langOf(req: Request): 'en' | 'zh' {
  return new URL(req.url).searchParams.get('lang') === 'zh' ? 'zh' : 'en'
}
