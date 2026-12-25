/** What the server and the class page both need to know about a class note. */

export const NOTE_LANGS = ['en', 'zh'] as const
export type NoteLang = (typeof NOTE_LANGS)[number]

export interface ClassNote {
  id: string
  /** The class date, YYYY-MM-DD. */
  date: string
  titleEn: string
  titleZh: string
  langs: NoteLang[]
}

/** Which PDFs a note has, read from its link. Empty for a link that is not a class note. */
export function noteLangs(fileUrl: string | null | undefined): NoteLang[] {
  const match = /^\/api\/class-notes\/[0-9a-f-]{36}\?langs=([a-z,]+)$/i.exec(fileUrl || '')
  const listed = match ? match[1].split(',') : []
  return NOTE_LANGS.filter(lang => listed.includes(lang))
}
