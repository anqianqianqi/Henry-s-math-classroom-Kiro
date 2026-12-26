/**
 * Everything a land's pages need for one student, and the one place it comes
 * from. The offline pages fill this from files (offline/source.ts); the live
 * site will fill it from the database. Pages and widgets never load anything.
 */

import type { Land, Lang, Result, Student, Text, Work } from '@/lib/widgets/contracts'
import type { SharedNote } from '@/widgets/notes/web/types'
import type { LandStyle } from './style'

/** How a piece of homework looks before it is opened. Its widget keeps the rest. */
export interface WorkFace {
  story: Text
  /** Address of a picture, or null. */
  picture: string | null
  people: { name: string; picture: string | null }[]
  minutes: number | null
  /** Address of the page where a student does it, or null while it is not ready. */
  page: string | null
}

/** A class note as students see it, with where its files are. */
export interface LandNote extends SharedNote {
  /** Address of the picture on its cover, or null. */
  picture: string | null
  /** Address of the folder that holds <note id>/pics. */
  folder: string
}

export interface LandSnapshot {
  land: Land
  style: LandStyle
  student: Student
  work: Work[]
  results: Result[]
  /** By `item`. */
  faces: Record<string, WorkFace>
  notes: LandNote[]
}

export interface LandHost {
  snapshot: LandSnapshot
  /** Moves with the clock, so a page left open still says what is true. */
  now: number
  lang: Lang
  /** The address of a page of this land, such as /homework/w1. */
  href: (path: string) => string
  saveResult: (result: Result) => Promise<void>
}
