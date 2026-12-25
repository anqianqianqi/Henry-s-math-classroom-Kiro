/**
 * Class notes sent from Problem Studio, for the students of the class.
 *
 * A note is one session_materials row of type 'note' on the session it was
 * taught in, with a PDF per language in the private class-notes bucket:
 *
 *   title        the note's English title
 *   description  its Chinese title
 *   file_url     /api/class-notes/<id>?langs=en,zh   (which PDFs exist)
 *   the PDFs     <class>/<session>/class-note-<id>-<lang>.pdf
 *
 * So a note shows up wherever a session's materials do, and inserting the row
 * notifies the class once. Sending it again changes the same row, which keeps
 * the link and notifies nobody. The PDF itself is only handed out by
 * readNotePdf, to the class's students and to teachers.
 *
 * The Studio sends the student copy only. The teacher copy names students and
 * must never come here, which is why the request has no field for it.
 */

import { randomUUID } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isTeacherUser } from '@/lib/classes/classPagesServer'
import { HubError } from '@/lib/studio/hub'
import { UUID } from '@/lib/studio/auth'
import { NOTE_LANGS, noteLangs, type NoteLang } from './shared'

type Db = SupabaseClient<any, any, any>
type Row = Record<string, any>

/** Private, unlike session-materials, so a PDF has no address of its own. */
const BUCKET = 'class-notes'
/** One PDF. A request carries it as base64, and the host refuses bodies over 4.5 MB. */
export const MAX_PDF_BYTES = 3 * 1024 * 1024

const pathOf = (classId: string, sessionId: string, noteId: string, lang: NoteLang) =>
  `${classId}/${sessionId}/class-note-${noteId}-${lang}.pdf`
const urlOf = (noteId: string, langs: NoteLang[]) => `/api/class-notes/${noteId}?langs=${langs.join(',')}`

function uuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HubError(`${field} is not a valid id.`)
  return value
}

function pdf(value: unknown): Buffer {
  const bytes = Buffer.from(typeof value === 'string' ? value : '', 'base64')
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HubError('The note must be a PDF.')
  if (bytes.length > MAX_PDF_BYTES) throw new HubError('This PDF is over 3 MB. Use smaller pictures in the note.', 413)
  return bytes
}

async function noteRow(db: Db, noteId: string): Promise<Row | null> {
  const { data, error } = await db
    .from('session_materials')
    .select('id, occurrence_id, title, description, file_url, file_size, is_available')
    .eq('id', noteId)
    .eq('material_type', 'note')
    .maybeSingle()
  if (error) throw error
  return (data as Row | null) ?? null
}

async function sessionOf(db: Db, sessionId: string): Promise<Row | null> {
  const { data, error } = await db
    .from('class_occurrences').select('id, class_id, occurrence_date').eq('id', sessionId).maybeSingle()
  if (error) throw error
  return (data as Row | null) ?? null
}

async function removeFiles(db: Db, row: Row) {
  const session = await sessionOf(db, row.occurrence_id)
  if (!session) return
  const { error } = await db.storage.from(BUCKET)
    .remove(NOTE_LANGS.map(lang => pathOf(session.class_id, session.id, row.id, lang)))
  // The row is what students see; a file left behind is only untidy.
  if (error) console.error('[class-notes] files not removed:', error)
}

/**
 * Put one language of a note on a session:
 * { sessionId, noteId?, lang, langs?, titleEn, titleZh, pdf }. `langs` names every
 * language the note should end up with, so one shared earlier can be dropped.
 * Without noteId, or when that note is gone, a new one is made.
 */
export async function saveNote(db: Db, userId: string, body: Row): Promise<{ noteId: string; classId: string; langs: NoteLang[] }> {
  const sessionId = uuid(body.sessionId, 'sessionId')
  const lang = body.lang as NoteLang
  if (!NOTE_LANGS.includes(lang)) throw new HubError('lang must be en or zh.')
  const title = (value: unknown) => String(value ?? '').trim().slice(0, 200)
  const en = title(body.titleEn), zh = title(body.titleZh)
  if (!en && !zh) throw new HubError('Give the note a title first.')
  const bytes = pdf(body.pdf)

  const session = await sessionOf(db, sessionId)
  if (!session) throw new HubError('That session no longer exists on the website.', 404)

  const found = body.noteId ? await noteRow(db, uuid(body.noteId, 'noteId')) : null
  // On another session it becomes a new note there, and the first one goes.
  const old = found?.occurrence_id === sessionId ? found : null
  const noteId = old?.id ?? randomUUID()
  const kept = Array.isArray(body.langs) ? body.langs : NOTE_LANGS
  const langs = NOTE_LANGS.filter(l => l === lang || (old && kept.includes(l) && noteLangs(old.file_url).includes(l)))

  const { error: uploadError } = await db.storage.from(BUCKET)
    .upload(pathOf(session.class_id, sessionId, noteId, lang), bytes, { contentType: 'application/pdf', cacheControl: '0', upsert: true })
  if (uploadError) throw uploadError

  const fields = {
    title: en || zh,
    description: zh && en ? zh : null,
    file_url: urlOf(noteId, langs),
    file_type: 'application/pdf',
    file_size: bytes.length,
    is_available: true,
  }
  const { error } = old
    ? await db.from('session_materials').update(fields).eq('id', noteId).select('id').single()
    : await db.from('session_materials').insert({
      id: noteId, occurrence_id: sessionId, class_id: session.class_id, uploaded_by: userId, material_type: 'note', ...fields,
    }).select('id').single()
  if (error) throw error
  if (found && !old) await deleteNote(db, found.id)
  return { noteId, classId: session.class_id, langs }
}

/** Take a note off the website. Already gone counts as done. */
export async function deleteNote(db: Db, noteId: unknown): Promise<{ removed: boolean }> {
  const row = await noteRow(db, uuid(noteId, 'noteId'))
  if (!row) return { removed: false }
  await removeFiles(db, row)
  const { error } = await db.from('session_materials').delete().eq('id', row.id)
  if (error) throw error
  return { removed: true }
}

/**
 * One PDF, for a student of the class or a teacher; null for anyone else.
 * `reader` is the signed-in person's own client, `files` the one that may read
 * the bucket.
 */
export async function readNotePdf(reader: Db, files: Db, userId: string, noteId: string, wanted: string | null) {
  const row = await noteRow(files, noteId)
  if (!row || !row.is_available) return null
  const langs = noteLangs(row.file_url)
  const lang = langs.find(l => l === wanted) ?? langs[0]
  const session = await sessionOf(files, row.occurrence_id)
  if (!lang || !session) return null
  const { data: member } = await reader
    .from('class_members').select('id').eq('class_id', session.class_id).eq('user_id', userId).maybeSingle()
  if (!member && !(await isTeacherUser(reader, userId))) return null

  const { data, error } = await files.storage.from(BUCKET).download(pathOf(session.class_id, session.id, row.id, lang))
  if (error || !data) throw error ?? new Error('The note has no file.')
  const title = (lang === 'zh' && row.description) || row.title
  return { bytes: await data.arrayBuffer(), name: `${session.occurrence_date} ${title}.pdf` }
}
