'use client'

/** From an address inside the land, such as /homework/w1, to its page. */

import { isOn } from '@/lib/widgets/contracts'
import { landWidgets } from '@/widgets/web'
import { ClassesPage, ClassPage } from './ClassPages'
import { HomePage } from './HomePage'
import { HomeworkPage, WorkPage } from './HomeworkPages'
import { LandShell } from './LandShell'
import { NotFound } from './NotFound'
import { WidgetSlot } from './WidgetSlot'
import { useWidgetData } from './widgetData'
import { useLand } from './LandContext'

function WidgetPage({ id, item }: { id: string; item?: string }) {
  const { land } = useLand()
  const dataFor = useWidgetData()
  const path = item ? `/${id}/${item}` : `/${id}`
  if (!landWidgets[id]?.about.web?.menu || !isOn(land, id)) return <NotFound path={path} />
  return (
    <LandShell path={path}>
      <WidgetSlot id={id} part="Page" data={{ ...dataFor(id), item: item ?? null }} />
    </LandShell>
  )
}

export function LandPage({ path }: { path: string }) {
  const [, first = '', second] = path.split('/')
  if (!first) return <HomePage />
  if (first === 'classes') return second ? <ClassPage key={second} id={second} /> : <ClassesPage />
  if (first === 'homework') return second ? <WorkPage key={second} id={second} /> : <HomeworkPage />
  return <WidgetPage id={first} item={second} />
}
