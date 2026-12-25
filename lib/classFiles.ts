/**
 * Links to homework files and class materials.
 *
 * Both live in private storage buckets, so the address saved with a file opens
 * nothing by itself. /api/class-files/<bucket>/<path> asks who is signed in,
 * lets the storage rules decide, and passes the reader on to a short-lived link.
 *
 * Addresses saved before the buckets became private look like
 * .../storage/v1/object/public/<bucket>/<path>. next.config.js sends those to
 * the same route, so old bookmarks and messages keep working.
 */

export const CLASS_FILE_BUCKETS = ['homework-submissions', 'session-materials'] as const

const STORED = new RegExp(`/storage/v1/object/(?:public|sign|authenticated)/(${CLASS_FILE_BUCKETS.join('|')})/([^?#]+)`)

/**
 * The link to show for a saved file address. Anything that isn't one of our
 * files comes back as it was, unless it isn't a web address at all: a student
 * writes these, and a teacher clicks them.
 */
export function classFileHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  const ours = STORED.exec(url)
  if (ours) return `/api/class-files/${ours[1]}/${ours[2]}`
  return /^(https?:\/\/|\/(?![/\\]))/i.test(url) ? url : undefined
}
