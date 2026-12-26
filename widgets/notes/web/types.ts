/** What the website half reads. The app writes these files into Notes/shared; see app/notes.py. */
import type { Lang, Text } from '@/lib/widgets/contracts'

export type { Lang, Text }

/** One line of the list. */
export interface NoteLine {
  id: string
  class: string
  session: string | null
  /** The class date, YYYY-MM-DD. */
  date: string
  layout: 'math' | 'reading'
  title: Text
}

/** One new word of a reading lesson. */
export interface NoteWord { w: string; pos: string; say: string; m: Text; s: Text }

export interface NoteBlock {
  /** Cards: ask, say, cat, spark, try, check, end, take. Others: text, words, four, compare, steps, pics. */
  k: string
  t?: Text[]
  r?: (NoteWord | { c: Text[] })[]
  h?: Text[]
  p?: { src?: string | null; ink?: boolean; blank?: boolean; cap: Text }[]
}

export interface NoteBody {
  layout: 'math' | 'reading'
  cls: { name: string; number: string; date: string }
  title: Text
  today: Text
  keys: { h: Text; p: Text }[]
  /** The parts of the lesson. The last one is the summary and the homework. */
  z: { h: Text; b: NoteBlock[]; sum?: boolean }[]
}

/** The students' copy of a note: no student answers, names or times. */
export interface SharedNote {
  id: string
  class: string
  session: string | null
  updated: string
  pics: Record<string, { file: string; ink?: string }>
  body: NoteBody
}

export interface NotesData { notes: NoteLine[]; note?: SharedNote }

/** The new words of a note, in the order they were taught. */
export const wordsOf = (note: SharedNote): NoteWord[] =>
  note.body.z.flatMap(z => z.b).filter(b => b.k === 'words').flatMap(b => (b.r ?? []) as NoteWord[])

/** The first question the teacher asked. */
export const bigQuestion = (note: SharedNote): Text | null =>
  note.body.z.flatMap(z => z.b).find(b => b.k === 'ask')?.t?.[0] ?? null

/** The first picture in the note, as a file name, or null. */
export const coverOf = (note: SharedNote): string | null => {
  const key = note.body.z.flatMap(z => z.b).flatMap(b => b.p ?? []).find(p => p.src)?.src
  return key ? note.pics[key]?.file ?? null : null
}
