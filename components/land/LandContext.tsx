'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { LandHost } from '@/lib/land/snapshot'
import { myClasses, myWork, sessionsOf } from '@/lib/land/view'
import { canFinishWhenOff } from '@/widgets/web'
import { useLanguage } from '@/lib/i18n/LanguageProvider'

const Context = createContext<LandHost | null>(null)

export const LandProvider = ({ host, children }: { host: LandHost; children: ReactNode }) =>
  <Context.Provider value={host}>{children}</Context.Provider>

/** What every page of a land works from: this student's classes, lessons and homework. */
export function useLand() {
  const host = useContext(Context)
  if (!host) throw new Error('useLand needs a LandProvider above it')
  const { land, student, work, results } = host.snapshot
  const classes = myClasses(land, student, host.now)
  return {
    ...host,
    ...host.snapshot,
    classes,
    sessions: sessionsOf(classes),
    mine: myWork(land, student, work, results, host.now, canFinishWhenOff),
    teacher: host.snapshot.style.teacher?.name || land.teachers[0]?.name || '',
  }
}

/** Dates on the land's own clock, in the reader's language. */
export function useWhen() {
  const { land } = useLand()
  const { language } = useLanguage()
  const format = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', { timeZone: land.timeZone, ...options })
    return (time: string | number) => f.format(typeof time === 'number' ? time : Date.parse(time))
  }
  return {
    day: format({ weekday: 'long', month: 'long', day: 'numeric' }),
    shortDay: format({ month: 'short', day: 'numeric' }),
    time: format({ hour: 'numeric', minute: '2-digit' }),
    dayTime: format({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
    weekday: format({ weekday: 'short' }),
  }
}
