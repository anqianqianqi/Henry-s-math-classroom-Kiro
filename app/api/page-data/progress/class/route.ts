// The class overview on /progress: one row per student, teachers only.

import { NextResponse } from 'next/server'
import { loadClassProgress } from '@/lib/progress/progressServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{8,64}$/i

export async function GET(req: Request) {
  const url = new URL(req.url)
  const classId = url.searchParams.get('class')
  if (!classId || !ID.test(classId)) return NextResponse.json({ error: 'class is required' }, { status: 400 })
  const lang = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en'
  return servePageData('progress-class', (db, user) => loadClassProgress(db, user.id, { classId, lang }))
}
