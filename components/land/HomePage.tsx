'use client'

/**
 * The land's home, like the cover of a magazine: the last class as the cover
 * story, what to do next beside it, the week, then the teacher's widgets.
 */

import { useT } from '@/lib/i18n/LanguageProvider'
import { isOn } from '@/lib/widgets/contracts'
import { dayOf, doNext, isToDo, justReturned, weekOf } from '@/lib/land/view'
import { landWidgets } from '@/widgets/web'
import { LandShell } from './LandShell'
import { Mark } from './Mark'
import { StateLine, WorkCard } from './WorkCard'
import { bigQuestion, wordsOf } from '@/widgets/notes/web/types'
import { WidgetSlot } from './WidgetSlot'
import { useWidgetData } from './widgetData'
import { useLand, useWhen } from './LandContext'

function Cover() {
  const { classes, sessions, now, notes, land, style, lang, href, student } = useLand()
  const t = useT()
  const when = useWhen()
  const past = sessions.filter(s => Date.parse(s.endsAt) <= now).reverse()
  const noteFor = (s?: (typeof past)[number]) =>
    s && isOn(land, 'notes') ? notes.find(n => n.session === s.id && n.class === s.class.id) : undefined
  // The newest lesson with a note, because a note may arrive a day after class.
  const last = past.find(noteFor) ?? past[0]
  const note = noteFor(last)
  if (!note) {
    return (
      <section className="ld-cover ld-cover-plain">
        <div className="ld-cover-text">
          <p>{t('land.hello', { name: student.name })}</p>
          <h1>{last ? classes[0].name : t('land.welcomeTitle')}</h1>
          {last && <p>{t('land.lastClass', { date: when.day(last.startsAt) })}</p>}
        </div>
      </section>
    )
  }
  return (
    <section className="ld-cover">
      {note.picture && <img className="ld-cover-pic" src={note.picture} alt="" />}
      <div className="ld-cover-text">
        <p>{t('land.lastClass', { date: when.day(last.startsAt) })}</p>
        <h1>{note.body.title[lang]}</h1>
        <p className="ld-hand">{bigQuestion(note)?.[lang]}</p>
      </div>
      <div className="ld-cover-foot">
        <ul lang="en">
          {wordsOf(note).slice(0, 4).map(w => <li key={w.w}><Mark job="word" style={style}>{w.w}</Mark></li>)}
        </ul>
        <a className="ld-btn" href={href(`/notes/${note.id}`)}>{t('land.readNote')}</a>
      </div>
    </section>
  )
}

function DoNext() {
  const { mine, now, land, sessions, href, teacher } = useLand()
  const t = useT()
  const next = doNext(mine)
  const back = justReturned(mine, now)
  const due = weekOf(land, sessions, mine, now).flatMap(d => d.due)
  const done = due.filter(m => !isToDo(m)).length
  return (
    <section className="ld-next">
      <h2>{t('land.doNext')}</h2>
      {next[0] ? <WorkCard mine={next[0]} /> : <p className="ld-card ld-pad">{t('land.nothingToDo')}</p>}
      <ul className="ld-rows">
        {next.slice(1, 4).map(m => (
          <li key={m.work.id}><a href={href(`/homework/${m.work.id}`)}>{m.work.title}</a><StateLine mine={m} /></li>
        ))}
        {back && (
          <li><a href={href(`/homework/${back.work.id}`)}>{t('land.cameBack', { teacher, title: back.work.title })}</a></li>
        )}
      </ul>
      {due.length > 0 && (
        <div className="ld-weekbar">
          <div><i style={{ width: `${(done / due.length) * 100}%` }} /></div>
          <p>{t('land.weekDone', { done, count: due.length })}</p>
        </div>
      )}
    </section>
  )
}

function Week() {
  const { land, sessions, mine, now, href } = useLand()
  const t = useT()
  const when = useWhen()
  const today = dayOf(now, land.timeZone)
  return (
    <section>
      <h2>{t('land.thisWeek')}</h2>
      <ol className="ld-week">
        {weekOf(land, sessions, mine, now).map(({ day, noon, sessions: lessons, due }) => {
          const empty = !lessons.length && !due.length
          return (
            <li key={day} className={[day === today && 'ld-today', day < today && 'ld-past', empty && 'ld-free'].filter(Boolean).join(' ')}>
              <p className="ld-daynum"><b>{Number(day.slice(8))}</b> {day === today ? t('land.today') : when.weekday(noon)}</p>
              {lessons.map(s => (
                <a key={s.class.id + s.id} className="ld-lesson" href={href(`/classes/${s.class.id}`)}>
                  <b>{when.time(s.startsAt)}</b> {s.class.name}
                </a>
              ))}
              {due.map(m => (
                <a key={m.work.id} className={isToDo(m) ? 'ld-due' : 'ld-due ld-due-done'} href={href(`/homework/${m.work.id}`)}>
                  {t(isToDo(m) ? 'land.due' : 'land.dueDone', { title: m.work.title })}
                </a>
              ))}
              {empty && <span className="ld-quiet">{t('land.nothingDay')}</span>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function HomePage() {
  const { land } = useLand()
  const dataFor = useWidgetData()
  const ids = [...land.order, ...Object.keys(landWidgets).filter(id => !land.order.includes(id))]
  return (
    <LandShell path="/">
      <div className="ld-lead"><Cover /><DoNext /></div>
      <Week />
      <div className="ld-home-cards">
        {ids.map(id => <WidgetSlot key={id} id={id} part="HomeCard" data={dataFor(id)} />)}
      </div>
    </LandShell>
  )
}
