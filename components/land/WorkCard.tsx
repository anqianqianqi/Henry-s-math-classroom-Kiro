'use client'

/** One homework as a student meets it: the scene, who is waiting, when it is due. */

import { useT } from '@/lib/i18n/LanguageProvider'
import type { MyWork } from '@/lib/land/view'
import { useLand, useWhen } from './LandContext'

export function StateLine({ mine }: { mine: MyWork }) {
  const { teacher } = useLand()
  const t = useT()
  const when = useWhen()
  return (
    <p className={`ld-state ld-state-${mine.state}`}>
      {(mine.state === 'todo' || mine.state === 'started') && mine.work.dueAt
        ? t('land.dueOn', { date: when.dayTime(mine.work.dueAt) })
        : t(`land.state.${mine.state}` as const, { teacher })}
    </p>
  )
}

export function Faces({ people }: { people: { name: string; picture: string | null }[] }) {
  return (
    <span className="ld-faces" aria-hidden="true">
      {people.map(p => p.picture && <img key={p.name} src={p.picture} alt="" />)}
    </span>
  )
}

const VERB = {
  todo: 'land.start', late: 'land.start', started: 'land.continue', waiting: 'land.open', returned: 'land.seeReport',
} as const

export function WorkCard({ mine }: { mine: MyWork }) {
  const { faces, lang, href } = useLand()
  const t = useT()
  const face = faces[mine.work.item]
  const over = mine.state === 'waiting' || mine.state === 'returned'
  return (
    <article className="ld-card ld-work">
      <div className="ld-work-pic">
        {face?.picture && <img src={face.picture} alt="" loading="lazy" />}
        {face && <Faces people={face.people} />}
      </div>
      <div className="ld-pad">
        <h3><a href={href(`/homework/${mine.work.id}`)}>{mine.work.title}</a></h3>
        {face && <p>{face.story[lang]}</p>}
        <StateLine mine={mine} />
        {/* The whole card is the title's link; this only shows what it does. */}
        <span className={over ? 'ld-btn ld-btn-plain' : 'ld-btn'} aria-hidden="true">{t(VERB[mine.state])}</span>
      </div>
    </article>
  )
}
