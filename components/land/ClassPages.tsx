'use client'

/** The student's classes, and one class with every lesson so far. */

import { useT } from '@/lib/i18n/LanguageProvider'
import { isOn } from '@/lib/widgets/contracts'
import { nextSession, type LandSession } from '@/lib/land/view'
import { LandShell, PageTitle } from './LandShell'
import { NotFound } from './NotFound'
import { StateLine } from './WorkCard'
import { bigQuestion } from '@/widgets/notes/web/types'
import { WidgetSlot } from './WidgetSlot'
import { useWidgetData } from './widgetData'
import { useLand, useWhen } from './LandContext'

function NextClass({ sessions, meetingUrl }: { sessions: LandSession[]; meetingUrl: string | null }) {
  const { now } = useLand()
  const t = useT()
  const when = useWhen()
  const next = nextSession(sessions, now)
  if (!next) return <p className="ld-quiet">{t('land.noNextClass')}</p>
  return (
    <div className="ld-nextclass">
      <p>{t(Date.parse(next.startsAt) <= now ? 'land.now' : 'land.nextClass')}<b>{when.dayTime(next.startsAt)}</b></p>
      {meetingUrl && <a className="ld-btn" href={meetingUrl} target="_blank" rel="noopener">{t('land.join')}</a>}
    </div>
  )
}

/** One class: its lessons, the ones already held (newest first) and their notes. */
function useClass(id: string) {
  const { sessions, notes, land, now } = useLand()
  const lessons = sessions.filter(s => s.class.id === id)
  const past = lessons.filter(s => Date.parse(s.endsAt) <= now).reverse()
  const noteFor = (s: LandSession) =>
    isOn(land, 'notes') ? notes.find(n => n.class === id && n.session === s.id) : undefined
  return { lessons, past, noteFor }
}

function ClassCard({ id }: { id: string }) {
  const { classes, href } = useLand()
  const t = useT()
  const { lessons, past, noteFor } = useClass(id)
  const c = classes.find(x => x.id === id)!
  const pictures = past.map(s => noteFor(s)?.picture).filter(Boolean).slice(0, 3) as string[]
  return (
    <article className="ld-card ld-class">
      {pictures.length > 0 && <div className="ld-class-pics">{pictures.map(p => <img key={p} src={p} alt="" />)}</div>}
      <div className="ld-pad">
        <h2><a href={href(`/classes/${id}`)}>{c.name}</a></h2>
        <p className="ld-quiet">{t('land.lessonsSoFar', { count: past.length })}</p>
        <NextClass sessions={lessons} meetingUrl={c.meetingUrl} />
      </div>
    </article>
  )
}

export function ClassesPage() {
  const { classes } = useLand()
  const t = useT()
  return (
    <LandShell path="/classes">
      <PageTitle title={t('land.classes')} hint={t('land.classesHint')} />
      {classes.length === 0 && <p>{t('land.noClasses')}</p>}
      <div className="ld-classes">{classes.map(c => <ClassCard key={c.id} id={c.id} />)}</div>
    </LandShell>
  )
}

export function ClassPage({ id }: { id: string }) {
  const { classes, mine, land, lang, href } = useLand()
  const t = useT()
  const when = useWhen()
  const dataFor = useWidgetData()
  const { lessons, past, noteFor } = useClass(id)
  const here = classes.find(c => c.id === id)
  if (!here) return <NotFound path={`/classes/${id}`} />
  return (
    <LandShell path={`/classes/${id}`}>
      <PageTitle title={here.name} />
      <div className="ld-card ld-pad"><NextClass sessions={lessons} meetingUrl={here.meetingUrl} /></div>
      <section>
        <h2>{t('land.lessons')}</h2>
        {past.length === 0 && <p>{t('land.noLessons')}</p>}
        <ol className="ld-lessons">
          {past.map(s => {
            const note = noteFor(s)
            return (
              <li key={s.id}>
                <p className="ld-when">{when.shortDay(s.startsAt)}</p>
                <div className="ld-card ld-lesson-card">
                  {note?.picture && <img src={note.picture} alt="" loading="lazy" />}
                  <div className="ld-pad">
                    <h3>{note ? <a href={href(`/notes/${note.id}`)}>{note.body.title[lang]}</a> : t('land.lessonOn', { date: when.day(s.startsAt) })}</h3>
                    {note && <p className="ld-hand">{bigQuestion(note)?.[lang]}</p>}
                    {mine.filter(m => m.work.class === id && m.work.session === s.id).map(m => (
                      <div key={m.work.id} className="ld-lesson-work">
                        <a href={href(`/homework/${m.work.id}`)}>{m.work.title}</a><StateLine mine={m} />
                      </div>
                    ))}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </section>
      {land.order.map(w => <WidgetSlot key={w} id={w} part="ClassSection" data={dataFor(w, id)} />)}
    </LandShell>
  )
}
