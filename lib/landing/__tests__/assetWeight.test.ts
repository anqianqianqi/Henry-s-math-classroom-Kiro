import { describe, it, expect } from 'vitest'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { landingTheme } from '../scene'

/**
 * The sign-in and landing pages draw every creature in the scene, with three
 * swim frames each. As full-size PNGs that was 52 MB before a student could
 * sign in — minutes on a slow connection from China. They are now small WebP
 * copies.
 *
 * This keeps it that way: a new creature added as a full-size PNG fails here.
 */

const MAX_FILE_BYTES = 120 * 1024
const MAX_TOTAL_BYTES = 2 * 1024 * 1024

function files(): string[] {
  const out = new Set<string>()
  for (const a of landingTheme.assets as any[]) {
    if (a.src) out.add(a.src)
    if (a.frameSrc) out.add(a.frameSrc)
    for (const f of a.frameSrcs ?? []) out.add(f)
  }
  return [...out]
}

describe('landing scene images', () => {
  it('are WebP and small enough to load on a slow connection', () => {
    let total = 0
    for (const src of files()) {
      expect(src, src).toMatch(/\.webp$/)
      const size = statSync(join(process.cwd(), 'public', src)).size
      expect(size, src).toBeLessThan(MAX_FILE_BYTES)
      total += size
    }
    expect(total).toBeLessThan(MAX_TOTAL_BYTES)
  })
})
