'use client'

/** Class notes as a shelf of magazine covers. */

import type { DatedNote } from '@/components/land/widgetData'
import type { Lang } from '@/lib/widgets/contracts'

export function NoteCovers({ notes, lang, timeZone, href }: {
  notes: DatedNote[]
  lang: Lang
  timeZone: string
  href: (path: string) => string
}) {
  const date = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', { timeZone, month: 'short', day: 'numeric' })
  return (
    <ul className="ld-covers">
      {notes.map(n => (
        <li key={n.id}>
          <a href={href(`/notes/${n.id}`)}>
            {n.picture && <img src={n.picture} alt="" loading="lazy" />}
            <span>{n.at && date.format(Date.parse(n.at))}</span>
            <b>{n.title[lang]}</b>
          </a>
        </li>
      ))}
    </ul>
  )
}
