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

export function ProblemsSwitch({ current, openTests }: { current: 'daily' | 'mock'; openTests?: number }) {
  const { t } = useLanguage()
  const [count, setCount] = useState(openTests ?? 0)

  useEffect(() => {
    if (openTests !== undefined) { setCount(openTests); return }
    let cancelled = false
    fetch('/api/quiz', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (cancelled || !Array.isArray(body?.quizzes)) return
        setCount(body.quizzes.filter((q: { state: string; attempt: string }) => q.state === 'open' && q.attempt !== 'handedIn').length)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [openTests])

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
