// Opens a homework file or a class material for someone allowed to see it.
// The storage rules decide, because the link is made as the signed-in reader:
// students get their own homework and their classes' materials, staff get all.
// See lib/classFiles.ts.

import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { CLASS_FILE_BUCKETS } from '@/lib/classFiles'
import { rebaseSupabaseUrl } from '@/lib/supabase/publicUrl'

export const dynamic = 'force-dynamic'

/** Long enough to watch a video, which asks for more of the file as it plays. */
const LINK_SECONDS = 60 * 60

/** A segment can arrive decoded or not. Storage allows no % in a name, so decoding twice is safe. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const missing = () => NextResponse.json({ error: 'Not found' }, { status: 404 })

export async function GET(req: Request, { params }: { params: { path: string[] } }) {
  const url = new URL(req.url)
  const [bucket, ...rest] = params.path
  if (!(CLASS_FILE_BUCKETS as readonly string[]).includes(bucket) || rest.length === 0) return missing()

  const path = rest.map(decoded).join('/')

  const reader = createRouteHandlerClient({ cookies })
  const { data: { user } } = await reader.auth.getUser()
  if (!user) {
    const login = new URL('/login', url)
    login.searchParams.set('next', `/api/class-files/${[bucket, ...path.split('/').map(encodeURIComponent)].join('/')}`)
    return NextResponse.redirect(login)
  }

  const { data, error } = await reader.storage.from(bucket).createSignedUrl(path, LINK_SECONDS)
  // Storage gives the same answer for "not yours" and "not there".
  if (error || !data?.signedUrl) return missing()

  // Through this site's own address where that is set up, for readers in China.
  const target = process.env.NEXT_PUBLIC_SUPABASE_BROWSER_URL
    ? rebaseSupabaseUrl(data.signedUrl, url.origin)
    : data.signedUrl
  return NextResponse.redirect(target, { status: 302, headers: { 'Cache-Control': 'private, no-store' } })
}
