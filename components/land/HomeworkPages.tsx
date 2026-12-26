'use client'

/** All homework, and the frame around one. The widget draws the inside; the base keeps the result. */

import { useT } from '@/lib/i18n/LanguageProvider'
import { isOn } from '@/lib/widgets/contracts'
import { doNext, isToDo, nextResult, type MyWork } from '@/lib/land/view'
import { canFinishWhenOff } from '@/widgets/web'
import { LandShell, PageTitle } from './LandShell'
import { NotFound } from './NotFound'
import { StateLine, WorkCard } from './WorkCard'
import { WidgetSlot } from './WidgetSlot'
import { useLand } from './LandContext'
import type { TalkPageData } from './widgetData'

export function HomeworkPage() {
  const { mine } = useLand()
  const t = useT()
  const groups: [string, MyWork[]][] = [
    [t('land.toDo'), doNext(mine)],
    [t('land.handedIn'), mine.filter(m => m.state === 'waiting')],
    [t('land.returned'), mine.filter(m => m.state === 'returned')],
  ]
  return (
    <LandShell path="/homework">
      <PageTitle title={t('land.homework')} hint={t('land.homeworkHint')} />
      {mine.length === 0 && <p>{t('land.noHomework')}</p>}
      {groups.map(([name, list], i) => list.length > 0 && (
        <section key={name}>
          <h2>{name}</h2>
          <div className={i ? 'ld-works' : 'ld-works ld-works-wide'}>{list.map(m => <WorkCard key={m.work.id} mine={m} />)}</div>
        </section>
      ))}
    </LandShell>
  )
}

export function WorkPage({ id }: { id: string }) {
  const { mine, land, faces, teacher, student, saveResult } = useLand()
  const t = useT()
  const m = mine.find(x => x.work.id === id)
  if (!m) return <NotFound path={`/homework/${id}`} />

  const open = isOn(land, m.work.widget) || (isToDo(m) && canFinishWhenOff(m.work.widget))
  const act = async (action: string, payload: object) => {
    if (!open) throw { error: 'widget-off' }
    const line = nextResult(m, student.id, action, payload, Date.now())
    if (line) await saveResult(line)
  }
  const data: TalkPageData = { mine: m, face: faces[m.work.item] ?? null, teacher }
  return (
    <LandShell path={`/homework/${id}`}>
      <PageTitle title={m.work.title}><StateLine mine={m} /></PageTitle>
      {open
        ? <WidgetSlot id={m.work.widget} part="Page" data={data} act={act} evenOff />
        : <p className="ld-card ld-pad">{t('land.off')}</p>}
    </LandShell>
  )
}
