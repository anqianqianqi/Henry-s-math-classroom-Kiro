// One class note's PDF, for the students of that class and for teachers.
// ?lang=en|zh picks the language. See lib/classNotes/server.ts.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { readNotePdf } from '@/lib/classNotes/server'
import { UUID } from '@/lib/studio/auth'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const url = new URL(req.url)
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const reader = createRouteHandlerClient({ cookies }) as unknown as SupabaseClient<any>
    const { data: { user } } = await reader.auth.getUser()
    if (!user) return NextResponse.redirect(new URL('/login', url))
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    const files = key
      ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } }) as SupabaseClient<any>
      : reader
    const note = await readNotePdf(reader, files, user.id, params.id, url.searchParams.get('lang'))
    if (!note) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return new NextResponse(note.bytes, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="class-note.pdf"; filename*=UTF-8''${encodeURIComponent(note.name)}`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    console.error('[class-notes]', error)
    return NextResponse.json({ error: 'The note could not be opened. Try again.' }, { status: 500 })
  }
}
