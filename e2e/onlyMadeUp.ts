import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Stops the page tests when the built site holds a real database address.
 *
 * Next.js writes the address into the code when it builds, so a site built the
 * usual way would talk to the live database whatever the tests are told.
 */
const REAL_DATABASE = /https:\/\/[a-z0-9]{20}\.supabase\.co/

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return path.endsWith('.js') ? [path] : []
  })
}

export default function onlyMadeUp() {
  if (!existsSync('.next/BUILD_ID')) throw new Error('Build the site for the tests first: npm run test:pages')
  for (const dir of ['.next/server', '.next/static']) {
    const real = files(dir).find(path => REAL_DATABASE.test(readFileSync(path, 'utf8')))
    if (real) throw new Error(`${real} points at a real database. Run npm run test:pages, which builds with made-up settings.`)
  }
}
