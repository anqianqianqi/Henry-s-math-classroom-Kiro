/**
 * Where the offline pages get a land from: one teacher's folder on this PC.
 *
 *   Apps/Website/index.html?land=<Name>      these pages
 *   Teachers/<Name>/style.json, Land/*.json, Website/*.json
 *
 * Served by the Studio, every file is read fresh, so a switch turned in the
 * Studio shows after a refresh. Opened by double-click, a browser refuses to
 * read files, so Website/files.js carries a copy of them all.
 */

import type { Land, Result, Student, Text, Work } from '@/lib/widgets/contracts'
import type { LandNote, LandSnapshot, WorkFace } from '@/lib/land/snapshot'
import type { LandStyle } from '@/lib/land/style'
import { saveResult } from '@/lib/land/view'

const TALK = 'Homework/Explain It/website'
/** Finished homework to try before the teacher has approved any. */
const TALK_SAMPLE = 'Website/sample-homework'

const FILES = ['style.json', 'Land/land.json', 'Land/students.json', 'Land/work.json', 'Land/results.json',
  'Website/notes.json', 'Website/preview.json'] as const
type FileName = (typeof FILES)[number]

interface TalkItem { id: string; story: Text; minutes: number; cover: string | null }
interface Preview {
  /** The day the made-up dates were written for. */
  madeUpOn: string
  faces: Record<string, Omit<WorkFace, 'page'>>
}

declare global {
  interface Window { LAND_FILES?: Record<string, unknown>; TALK_HW_INDEX?: { items: TalkItem[] } }
}

/** A problem to show in words. `code` is a message key under landPreview. */
export class LandProblem extends Error {
  constructor(public code: 'noLand' | 'badFile', public params: Record<string, string>) { super(code) }
}

export interface OfflineLand extends Omit<LandSnapshot, 'student'> { students: Student[] }

const fromFile = () => location.protocol === 'file:'

const script = (src: string) => new Promise<boolean>(done => {
  const el = document.createElement('script')
  el.src = src
  el.onload = () => done(true)
  el.onerror = () => done(false)
  document.head.append(el)
})

const WEEK = 7 * 86400e3
const TIME = /"(\d{4}-\d\d-\d\dT\d\d:\d\d[^"]*)"/g

/** Moves made-up dates forward by whole weeks, so the sample class always has a this week. */
export function shiftWeeks<T>(data: T, madeUpOn: string, now: number): T {
  const weeks = Math.max(0, Math.floor((now - Date.parse(`${madeUpOn}T00:00:00Z`)) / WEEK))
  if (!weeks) return data
  return JSON.parse(JSON.stringify(data).replace(TIME, (_, t) => `"${new Date(Date.parse(t) + weeks * WEEK).toISOString()}"`))
}

async function read(base: string, name: string): Promise<Record<FileName, any>> {
  if (fromFile()) {
    if (!(await script(`${base}Website/files.js`)) || !window.LAND_FILES) throw new LandProblem('noLand', { name })
    return window.LAND_FILES as Record<FileName, any>
  }
  const entries = await Promise.all(FILES.map(async file => {
    const answer = await fetch(base + file, { cache: 'no-store' })
    if (!answer.ok) throw file === 'Land/land.json' ? new LandProblem('noLand', { name }) : new LandProblem('badFile', { file })
    try { return [file, await answer.json()] } catch { throw new LandProblem('badFile', { file }) }
  }))
  return Object.fromEntries(entries)
}

/** The homework that can be opened now: what the teacher approved, then the sample. */
async function talkPages(base: string) {
  const found: Record<string, TalkItem & { at: string }> = {}
  for (const folder of [TALK_SAMPLE, TALK]) {
    const at = base + encodeURI(folder)
    window.TALK_HW_INDEX = undefined
    if (fromFile()) await script(`${at}/hw/index.js`)
    else {
      const answer = await fetch(`${at}/hw/index.json`, { cache: 'no-store' }).catch(() => null)
      if (answer?.ok) window.TALK_HW_INDEX = await answer.json().catch(() => undefined)
    }
    for (const item of window.TALK_HW_INDEX?.items ?? []) found[item.id] = { ...item, at }
  }
  return found
}

export async function loadLand(name: string, now = Date.now()): Promise<OfflineLand> {
  if (!/^[\w -]+$/.test(name)) throw new LandProblem('noLand', { name })
  const base = `../../Teachers/${encodeURIComponent(name)}/`
  const files = await read(base, name)
  if (files['Land/land.json'].format !== 1) throw new LandProblem('badFile', { file: 'land.json' })
  const preview: Preview = files['Website/preview.json']
  const madeUp = files['Land/students.json'].madeUp
  const dated = <T,>(data: T) => (madeUp ? shiftWeeks(data, preview.madeUpOn, now) : data)
  const picture = (id: string | null) => (id ? `${base}Style/Pictures/${encodeURIComponent(id)}.jpg` : null)

  const faces: Record<string, WorkFace> = {}
  for (const [item, face] of Object.entries(preview.faces)) {
    faces[item] = { ...face, picture: picture(face.picture), page: null,
      people: face.people.map(p => ({ ...p, picture: picture(p.picture) })) }
  }
  for (const [id, item] of Object.entries(await talkPages(base))) {
    faces[id] = {
      people: faces[id]?.people ?? [], story: item.story, minutes: item.minutes,
      picture: item.cover ? `${item.at}/${item.cover}` : faces[id]?.picture ?? null,
      page: `${item.at}/student.html?embed=1&hw=${encodeURIComponent(id)}`,
    }
  }
  return {
    land: dated(files['Land/land.json'] as Land),
    style: files['style.json'] as LandStyle,
    students: files['Land/students.json'].students,
    work: dated(files['Land/work.json'].work as Work[]),
    results: dated(files['Land/results.json'].results as Result[]),
    faces,
    notes: (files['Website/notes.json'].notes as LandNote[]).map(n => ({ ...n, picture: picture(n.picture) })),
  }
}

/** What someone tried on this computer: kept in the browser, never in the teacher's files. */
export interface Tried { student: string | null; results: Result[] }

const key = (name: string) => `land-preview:${name}`

export function readTried(name: string): Tried {
  try {
    const kept = JSON.parse(localStorage.getItem(key(name)) ?? '')
    if (Array.isArray(kept?.results)) return kept
  } catch { /* nothing kept yet, or storage is off */ }
  return { student: null, results: [] }
}

export const writeTried = (name: string, tried: Tried) => localStorage.setItem(key(name), JSON.stringify(tried))

export const withTried = (results: Result[], tried: Tried) => tried.results.reduce(saveResult, results)
