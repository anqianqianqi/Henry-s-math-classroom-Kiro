import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SKIP = new Set(['node_modules', '.next', 'pdfjs'])

/** Every file under these folders whose name fits, as paths with forward slashes. */
export function sourceFiles(folders: string[], fits: RegExp): string[] {
  const walk = (dir: string): string[] => {
    if (!existsSync(join(process.cwd(), dir))) return []
    return readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap(entry => {
      if (SKIP.has(entry.name)) return []
      const path = `${dir}/${entry.name}`
      return entry.isDirectory() ? walk(path) : fits.test(entry.name) ? [path] : []
    })
  }
  return folders.flatMap(walk).sort()
}
