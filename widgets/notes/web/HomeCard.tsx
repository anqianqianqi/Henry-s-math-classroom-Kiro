'use client'

/** Home: the new words of the last class, and the latest notes. */

import { useT } from '@/lib/i18n/LanguageProvider'
import type { NotesData } from '@/components/land/widgetData'
import type { WidgetPartProps } from '@/lib/widgets/contracts'
import { NoteCovers } from './NoteCovers'
import { wordsOf } from './types'
import { Words } from './Words'

export default function HomeCard({ data, style, lang, land, href }: WidgetPartProps<NotesData>) {
  const t = useT()
  const [latest] = data.notes
  if (!latest) return null
  return (
    <section className="ld-notes-home">
      <div>
        <h2>{t('notes.words')}</h2>
        <p className="ld-quiet">{t('notes.wordsHint')}</p>
        <Words words={wordsOf(latest)} style={style ?? {}} lang={lang} />
      </div>
      <div>
        <div className="ld-headrow"><h2>{t('notes.title')}</h2><a href={href('/notes')}>{t('notes.all')}</a></div>
        <p className="ld-quiet">{t('notes.hint')}</p>
        <NoteCovers notes={data.notes.slice(0, 3)} lang={lang} timeZone={land.timeZone} href={href} />
      </div>
    </section>
  )
}
