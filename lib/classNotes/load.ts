import type { SupabaseClient } from '@supabase/supabase-js'
import { noteLangs, type ClassNote } from './shared'

type Db = SupabaseClient<any, any, any>
type Row = Record<string, any>

/** A class's notes, newest class first. */
export async function loadClassNotes(db: Db, sessions: Row[]): Promise<ClassNote[]> {
  const byId = new Map(sessions.map(s => [s.id, s]))
  if (byId.size === 0) return []
  const rows: Row[] = []
  const ids = Array.from(byId.keys())
  // In batches, so a long-running class never builds a URL too long for the database.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db
      .from('session_materials')
      .select('id, occurrence_id, title, description, file_url')
      .in('occurrence_id', ids.slice(i, i + 100))
      .eq('material_type', 'note')
      .eq('is_available', true)
    if (error) throw error
    rows.push(...((data as Row[]) || []))
  }
  return rows
    // A note typed or uploaded on the website itself is not one of these.
    .filter(r => noteLangs(r.file_url).length > 0)
    .map(r => ({
      id: r.id,
      date: byId.get(r.occurrence_id)?.occurrence_date ?? '',
      titleEn: r.title,
      titleZh: r.description || r.title,
      langs: noteLangs(r.file_url),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))
}
