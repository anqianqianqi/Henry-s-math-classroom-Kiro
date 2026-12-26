/**
 * No new code file over 400 lines, and the long ones that exist do not grow.
 *
 * Reading a file is what a fix costs, so small files keep fixes cheap. Split a
 * new file by job rather than raising a number here. When a long file gets
 * shorter, lower its number in long-files.json; under 400, take it out.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { sourceFiles } from '@/lib/testing/sourceFiles'
import LONG_FILES from './long-files.json'

const LIMIT = 400
const FOLDERS = ['app', 'components', 'lib', 'widgets', 'types', 'scripts', 'e2e', 'supabase/functions']
const allowed = LONG_FILES as Record<string, number>

const lines = (path: string) => readFileSync(join(process.cwd(), path), 'utf8').trimEnd().split('\n').length

it('keeps code files under 400 lines', () => {
  const tooLong = sourceFiles(FOLDERS, /\.(ts|tsx|js|jsx|mjs|cjs|css)$/)
    .map(path => ({ path, count: lines(path), most: allowed[path] ?? LIMIT }))
    .filter(f => f.count > f.most)
    .map(f => `${f.path} has ${f.count} lines and may have ${f.most}`)
  expect(tooLong).toEqual([])
})

it('lists only files that are still there', () => {
  const there = new Set(sourceFiles(FOLDERS, /./))
  expect(Object.keys(allowed).filter(path => !there.has(path))).toEqual([])
})
