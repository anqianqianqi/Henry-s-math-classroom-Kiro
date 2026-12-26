'use client'

/** /notes is the shelf; /notes/<id> is one note. */

import { useT } from '@/lib/i18n/LanguageProvider'
import type { NotesData } from '@/components/land/widgetData'
import type { WidgetPartProps } from '@/lib/widgets/contracts'
import { NoteCovers } from './NoteCovers'
import { ReadingNote } from './ReadingNote'

export default function Page({ data, style, lang, land, href }: WidgetPartProps<NotesData>) {
  const t = useT()
  if (data.item) {
    const note = data.notes.find(n => n.id === data.item)
    const date = note?.at
      ? new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', { timeZone: land.timeZone, weekday: 'long', month: 'long', day: 'numeric' }).format(Date.parse(note.at))
      : ''
    return (
      <>
        <p><a href={href('/notes')}>{t('notes.all')}</a></p>
        {note ? <ReadingNote note={note} style={style ?? {}} lang={lang} date={date} /> : <h1>{t('notes.missing')}</h1>}
      </>
    )
  }
  return (
    <>
      <div className="ld-title"><h1>{t('notes.title')}</h1><p>{t('notes.hint')}</p></div>
      {data.notes.length
        ? <div className="ld-shelf"><NoteCovers notes={data.notes} lang={lang} timeZone={land.timeZone} href={href} /></div>
        : <p>{t('notes.none')}</p>}
    </>
  )
}
