'use client'

/** What the land hands each widget. A widget sees its own data and nothing else. */

import type { LandNote, WorkFace } from '@/lib/land/snapshot'
import type { MyWork } from '@/lib/land/view'
import { useLand } from './LandContext'

export type DatedNote = LandNote & { at: string }

export interface NotesData { notes: DatedNote[]; item?: string | null }
export interface TalkData { mine: MyWork[]; faces: Record<string, WorkFace>; teacher: string }
export interface TalkPageData { mine: MyWork; face: WorkFace | null; teacher: string }
export interface ProgressData { mine: MyWork[]; teacher: string }

export function useWidgetData() {
  const { notes, faces, mine, sessions, classes, teacher } = useLand()
  return (id: string, only?: string): NotesData | TalkData | ProgressData => {
    const shown = new Set(only ? [only] : classes.map(c => c.id))
    const work = mine.filter(m => shown.has(m.work.class))
    if (id === 'notes') {
      const at = (n: LandNote) => sessions.find(s => s.class.id === n.class && s.id === n.session)?.startsAt ?? `${n.body.cls.date}T12:00:00Z`
      return {
        notes: notes.filter(n => shown.has(n.class)).map(n => ({ ...n, at: at(n) }))
          .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)),
      }
    }
    if (id === 'progress') return { mine: work, teacher }
    return { mine: work.filter(m => m.work.widget === id), faces, teacher }
  }
}
