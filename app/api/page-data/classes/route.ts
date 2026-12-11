// Everything /classes needs, in one request. See lib/classes/classPagesServer.ts.

import { loadClassesList } from '@/lib/classes/classPagesServer'
import { servePageData } from '@/lib/server/pageDataRoute'

export const dynamic = 'force-dynamic'

export async function GET() {
  return servePageData('classes', (db, user) => loadClassesList(db, user.id))
}
