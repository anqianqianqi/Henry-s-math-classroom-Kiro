'use client'

/**
 * Daily problems | Mock tests — the two halves of the Problems tab.
 *
 * Mock tests live under Problems in the bottom bar (that tab already lights up
 * on /quiz), so they get a switch at the top of both pages instead of a
 * seventh tab or a new home card. A number on Mock tests shows how many are
 * open now and not yet handed in.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { isAnyTime } from '@/lib/quiz/core'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

/** Open, not handed in, and either dated or already started: open-any-time practice is not a to-do. */
export function waiting(q: { state: string; attempt: string; closesAt: string }): boolean {
  return q.state === 'open' && q.attempt !== 'handedIn' && (!isAnyTime(q.closesAt) || q.attempt === 'inProgress')
}

export function ProblemsSwitch({ current, openTests }: { current: 'daily' | 'mock'; openTests?: number }) {
  const { t } = useLanguage()
  const { isOn } = useWidgets()
  const [count, setCount] = useState(openTests ?? 0)

  useEffect(() => {
    if (openTests !== undefined) { setCount(openTests); return }
    let cancelled = false
    fetch('/api/quiz', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (cancelled || !Array.isArray(body?.quizzes)) return
        setCount(body.quizzes.filter(waiting).length)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [openTests])

  // One tab is not a choice.
  if (!isOn('quizzes')) return null

  const tab = (id: 'daily' | 'mock', href: string, label: string, badge?: number) => (
    <Link href={href} aria-current={current === id ? 'page' : undefined}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors sm:flex-none sm:px-6 ${
        current === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
      {label}
      {!!badge && (
        <span className="min-w-[1.25rem] rounded-full bg-primary-600 px-1.5 text-center text-xs font-bold leading-5 text-white">{badge}</span>
      )}
    </Link>
  )

  return (
    <nav aria-label={t('nav.problems')} className="mb-6 flex w-full rounded-full bg-gray-100 p-1 sm:inline-flex sm:w-auto">
      {tab('daily', '/challenges', t('nav.dailyProblems'))}
      {tab('mock', '/quiz', t('nav.mockTests'), count)}
    </nav>
  )
}
