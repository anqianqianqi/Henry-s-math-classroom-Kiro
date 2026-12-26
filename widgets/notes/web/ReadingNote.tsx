'use client'

/**
 * One reading lesson. This stands in for the class notes package's own page
 * and is the only file to replace when that arrives.
 */

import { useT } from '@/lib/i18n/LanguageProvider'
import type { DatedNote } from '@/components/land/widgetData'
import { Mark, Marked } from '@/components/land/Mark'
import type { LandStyle } from '@/lib/land/style'
import type { Lang } from '@/lib/widgets/contracts'
import { Words } from './Words'

const PARTS = ['who', 'what', 'how', 'why'] as const

export function ReadingNote({ note, style, lang, date }: { note: DatedNote; style: LandStyle; lang: Lang; date: string }) {
  const t = useT()
  return (
    <article className="ld-note">
      <header className="ld-cover ld-cover-note">
        {note.picture && <img className="ld-cover-pic" src={note.picture} alt="" />}
        <div className="ld-cover-text">
          <p>{date}</p>
          <h1>{note.title[lang]}</h1>
          <p className="ld-hand">{note.question[lang]}</p>
        </div>
      </header>
      <div className="ld-note-cols">
        <section className="ld-passage">
          <h2>{t('notes.page')}</h2>
          <div lang="en">{note.passage.map(p => <p key={p}><Marked text={p} style={style} /></p>)}</div>
          <h2>{t('notes.idea')}</h2>
          <p className="ld-idea"><Mark job="idea" style={style}>{note.idea[lang]}</Mark></p>
        </section>
        <section>
          <h2>{t('notes.words')}</h2>
          <Words words={note.words} style={style} lang={lang} examples />
        </section>
      </div>
      {note.built && (
        <section>
          <h2>{t('notes.howBuilt')}</h2>
          <dl className="ld-built">
            {PARTS.map(p => <div key={p}><dt>{t(`notes.${p}` as const)}</dt><dd>{note.built![p][lang]}</dd></div>)}
          </dl>
        </section>
      )}
    </article>
  )
}
