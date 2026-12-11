// Everything /progress needs for one student, in one request.
// ?student=<id> lets a teacher open a student's page; see lib/progress/progressServer.ts.

import { NextResponse } from 'next/server'
import { loadStudentProgress } from '@/lib/progress/progressServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

const ID = /^[0-9a-f-]{8,64}$/i

export async function GET(req: Request) {
  const url = new URL(req.url)
  const student = url.searchParams.get('student')
  if (student && !ID.test(student)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  const lang = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en'
  return servePageData('progress', (db, user) => loadStudentProgress(db, user.id, { studentId: student, lang }))
}
