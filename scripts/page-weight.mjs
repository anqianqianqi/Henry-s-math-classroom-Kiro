/**
 * Fails when a page asks a student's phone to download too much code.
 *
 *   npm run build && node scripts/page-weight.mjs
 *
 * Counts what the "First Load JS" column of the build counts: every script a
 * page needs before it can be used, compressed. Raise a limit only on purpose.
 */
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

/** In kB. Every page not named here has to stay under OTHERS. */
const LIMITS = { '/dashboard': 237, '/challenges/[id]': 328 }
const OTHERS = 328

const { pages } = JSON.parse(readFileSync('.next/app-build-manifest.json', 'utf8'))
const sizes = new Map()
function weigh(file) {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(`.next/${file}`), { level: 9 }).length)
  return sizes.get(file)
}

const rows = Object.entries(pages)
  .filter(([key]) => key.endsWith('/page'))
  .map(([key, files]) => {
    const page = key.replace(/\/page$/, '') || '/'
    const kB = files.filter(f => f.endsWith('.js')).reduce((sum, f) => sum + weigh(f), 0) / 1000
    return { page, kB, limit: LIMITS[page] ?? OTHERS }
  })
  .sort((a, b) => b.kB - a.kB)

for (const r of rows.slice(0, 12)) console.log(`${r.kB.toFixed(1).padStart(7)} kB  ${r.page}`)
const missing = Object.keys(LIMITS).filter(p => !rows.some(r => r.page === p))
// Half a kB of room, the rounding the build's own table has.
const heavy = rows.filter(r => r.kB > r.limit + 0.5)
for (const r of heavy) console.error(`Too heavy: ${r.page} is ${r.kB.toFixed(1)} kB and may be ${r.limit} kB.`)
for (const p of missing) console.error(`No page ${p} in this build.`)
process.exit(heavy.length || missing.length ? 1 : 0)
