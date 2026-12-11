'use client'

/**
 * Admin home: what needs the teacher today, and one click to every tool.
 *
 * Read-only. Each count loads on its own, so one table that fails (or does not
 * exist on an older database) shows "could not load" on its own tile instead of
 * blanking the page. Counts use head-only queries: the number is all this page
 * needs, and downloading every row to count them gets slower every week.
 */

export const dynamic = 'force-dynamic'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { PageHeader } from '@/components/ui/PageHeader'
import { schoolDateOffset } from '@/lib/utils/timezone'
import { findScheduleGaps, shortDayLabel, type ScheduleGap } from '@/lib/admin/today'

/** A count still loading, loaded, or failed. */
type Count = { state: 'loading' } | { state: 'ok'; value: number } | { state: 'error' }

/** How many classes the gaps tile lists before folding the rest into "+N more". */
const GAP_CLASSES_SHOWN = 4

const TOOL_GROUPS: Array<{ title: TranslationKey; links: Array<{ href: string; label: TranslationKey }> }> = [
  {
    title: 'adminHome.groupProblems',
    links: [
      { href: '/challenges', label: 'adminHome.linkChallenges' },
      { href: '/admin/challenge-bank', label: 'adminHome.linkBank' },
      { href: '/grading', label: 'adminHome.linkGrading' },
      { href: '/admin/tags', label: 'adminHome.linkTags' },
      { href: '/admin/generative-templates', label: 'adminHome.linkTemplates' },
    ],
  },
  {
    title: 'adminHome.groupClasses',
    links: [
      { href: '/classes', label: 'adminHome.linkClasses' },
      { href: '/admin/schedules', label: 'adminHome.linkSchedules' },
      { href: '/students', label: 'adminHome.linkStudents' },
      { href: '/join-requests', label: 'adminHome.linkJoinRequests' },
    ],
  },
  {
    title: 'adminHome.groupStore',
    links: [
      { href: '/admin/shop', label: 'adminHome.linkShop' },
    ],
  },
  {
    title: 'adminHome.groupLooks',
    links: [
      { href: '/admin/book-skins', label: 'adminHome.linkBookSkins' },
      { href: '/admin/challenge-rooms', label: 'adminHome.linkRooms' },
      { href: '/admin/book-bundles', label: 'adminHome.linkBundles' },
      { href: '/admin/manga-studio', label: 'adminHome.linkManga' },
    ],
  },
]

export default function AdminHomePage() {
  const { t, language } = useLanguage()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [allowed, setAllowed] = useState(false)
  const [handIns, setHandIns] = useState<Count>({ state: 'loading' })
  const [orders, setOrders] = useState<Count>({ state: 'loading' })
  const [joinRequests, setJoinRequests] = useState<Count>({ state: 'loading' })
  const [gaps, setGaps] = useState<{ state: 'loading' } | { state: 'ok'; value: ScheduleGap[] } | { state: 'error' }>({ state: 'loading' })

  const loadCount = useCallback(async (
    query: PromiseLike<{ count: number | null; error: unknown }>,
    set: (c: Count) => void,
  ) => {
    set({ state: 'loading' })
    try {
      const { count, error } = await query
      set(error ? { state: 'error' } : { state: 'ok', value: count ?? 0 })
    } catch {
      set({ state: 'error' })
    }
  }, [])

  const loadHandIns = useCallback(() => loadCount(
    supabase.from('challenge_submissions').select('id', { count: 'exact', head: true }).is('points', null),
    setHandIns,
  ), [supabase, loadCount])

  /*
    Counted on the server: redemptions are readable only by their buyer, and
    "waiting" (physical, not refunded, not handed out) is the store's own rule.
  */
  const loadOrders = useCallback(() => loadCount(
    fetch('/api/admin/orders-waiting', { cache: 'no-store' }).then(async res => {
      const body = await res.json().catch(() => ({}))
      return res.ok && typeof body.count === 'number'
        ? { count: body.count as number, error: null }
        : { count: null, error: body.error ?? res.status }
    }),
    setOrders,
  ), [loadCount])

  const loadJoinRequests = useCallback(() => loadCount(
    supabase.from('class_join_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    setJoinRequests,
  ), [supabase, loadCount])

  /*
    Same reading of "assigned" as the week grid on /challenges: a visible
    challenge dated that day, linked to the class through challenge_assignments.
    Challenges in the window are fetched first because that set is small, while
    challenge_assignments holds every assignment ever made.
  */
  const loadGaps = useCallback(async () => {
    setGaps({ state: 'loading' })
    try {
      const dates = Array.from({ length: 7 }, (_, i) => schoolDateOffset(i))
      const { data: classes, error: clErr } = await supabase
        .from('classes').select('id, name').eq('is_active', true).order('name')
      if (clErr) throw clErr
      const classList = (classes || []) as Array<{ id: string; name: string }>
      if (classList.length === 0) { setGaps({ state: 'ok', value: [] }); return }

      const { data: challenges, error: chErr } = await supabase
        .from('daily_challenges').select('id, challenge_date')
        .eq('is_hidden', false)
        .gte('challenge_date', dates[0])
        .lte('challenge_date', dates[dates.length - 1])
      if (chErr) throw chErr
      const challengeDates = new Map<string, string>(
        (challenges || []).map((c: { id: string; challenge_date: string }) => [c.id, c.challenge_date]),
      )

      let assignments: Array<{ class_id: string; challenge_id: string }> = []
      if (challengeDates.size > 0) {
        const { data, error } = await supabase
          .from('challenge_assignments').select('class_id, challenge_id')
          .in('challenge_id', Array.from(challengeDates.keys()))
          .in('class_id', classList.map(c => c.id))
        if (error) throw error
        assignments = data || []
      }
      setGaps({ state: 'ok', value: findScheduleGaps(dates, classList, assignments, challengeDates) })
    } catch {
      setGaps({ state: 'error' })
    }
  }, [supabase])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      const { data: roles } = await supabase
        .from('user_roles')
        .select('roles!inner(name)')
        .eq('user_id', user.id)
        .is('class_id', null)
      const isStaff = (roles as any[] | null)?.some(r =>
        r.roles?.name === 'teacher' || r.roles?.name === 'administrator',
      )
      if (cancelled) return
      if (!isStaff) { router.push('/dashboard'); return }
      setAllowed(true)
      loadHandIns()
      loadOrders()
      loadJoinRequests()
      loadGaps()
    })()
    return () => { cancelled = true }
  }, [supabase, router, loadHandIns, loadOrders, loadJoinRequests, loadGaps])

  if (!allowed) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-500">
        {t('status.loading')}
      </div>
    )
  }

  const gapDays = gaps.state === 'ok' ? gaps.value.reduce((n, g) => n + g.dates.length, 0) : 0
  const allClear =
    handIns.state === 'ok' && handIns.value === 0 &&
    orders.state === 'ok' && orders.value === 0 &&
    joinRequests.state === 'ok' && joinRequests.value === 0 &&
    gaps.state === 'ok' && gapDays === 0

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader breadcrumbs={[{ label: t('adminHome.title') }]} maxWidth="max-w-5xl" />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-bold text-gray-900">{t('adminHome.title')}</h1>
        <p className="text-gray-500 mt-1 mb-8">{t('adminHome.subtitle')}</p>

        <section className="mb-10">
          <h2 className="text-lg font-semibold text-gray-900 mb-3">{t('adminHome.today')}</h2>
          {allClear && (
            <p className="mb-4 rounded-xl bg-green-50 border border-green-100 text-green-700 px-4 py-3 text-sm">
              {t('adminHome.allClear')}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <CountTile
              href="/grading"
              title={t('adminHome.handIns')}
              hint={t('adminHome.handInsHint')}
              count={handIns}
              onRetry={loadHandIns}
            />
            <CountTile
              href="/admin/shop"
              title={t('adminHome.orders')}
              hint={t('adminHome.ordersHint')}
              count={orders}
              onRetry={loadOrders}
            />
            <CountTile
              href="/join-requests"
              title={t('adminHome.joinRequests')}
              hint={t('adminHome.joinRequestsHint')}
              count={joinRequests}
              onRetry={loadJoinRequests}
            />

            <div className={`rounded-2xl border bg-white p-5 shadow-sm ${gapDays > 0 ? 'border-amber-200' : 'border-gray-100'}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900">{t('adminHome.gaps')}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{t('adminHome.gapsHint')}</div>
                </div>
                <BigNumber count={gaps.state === 'ok' ? { state: 'ok', value: gapDays } : gaps} />
              </div>
              {gaps.state === 'error' && <RetryLine onRetry={loadGaps} />}
              {gaps.state === 'ok' && gaps.value.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {gaps.value.slice(0, GAP_CLASSES_SHOWN).map(g => (
                    <li key={g.classId} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium text-gray-800">{g.className}</span>
                      <span className="text-gray-500">
                        {g.dates.length === 7
                          ? t('adminHome.gapsDays', { count: 7 })
                          : g.dates.map(d => shortDayLabel(d, language)).join(' · ')}
                      </span>
                    </li>
                  ))}
                  {gaps.value.length > GAP_CLASSES_SHOWN && (
                    <li className="text-gray-400">
                      {t('adminHome.gapsMore', { count: gaps.value.length - GAP_CLASSES_SHOWN })}
                    </li>
                  )}
                </ul>
              )}
              <Link href="/challenges" className="inline-block mt-3 text-sm font-semibold text-primary-600 hover:text-primary-700">
                {t('adminHome.go')} →
              </Link>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">{t('adminHome.tools')}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TOOL_GROUPS.map(group => (
              <div key={group.title} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">{t(group.title)}</div>
                <ul className="space-y-1">
                  {group.links.map(link => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="block rounded-lg px-2 py-1.5 text-sm text-gray-700 hover:bg-primary-50 hover:text-primary-700 transition-colors"
                      >
                        {t(link.label)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}

function BigNumber({ count }: { count: Count }) {
  if (count.state === 'loading') return <span className="text-3xl font-bold text-gray-200">…</span>
  if (count.state === 'error') return <span className="text-3xl font-bold text-gray-300">–</span>
  return (
    <span className={`text-3xl font-bold ${count.value > 0 ? 'text-amber-600' : 'text-gray-300'}`}>
      {count.value}
    </span>
  )
}

function RetryLine({ onRetry }: { onRetry: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="mt-2 text-xs text-red-600">
      {t('adminHome.loadFailed')}{' '}
      <button onClick={onRetry} className="underline font-semibold">{t('adminHome.retry')}</button>
    </div>
  )
}

function CountTile({ href, title, hint, count, onRetry }: {
  href: string
  title: string
  hint: string
  count: Count
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const waiting = count.state === 'ok' && count.value > 0
  return (
    <div className={`rounded-2xl border bg-white p-5 shadow-sm ${waiting ? 'border-amber-200' : 'border-gray-100'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-semibold text-gray-900">{title}</div>
          <div className="text-xs text-gray-500 mt-0.5">{hint}</div>
        </div>
        <BigNumber count={count} />
      </div>
      {count.state === 'error' && <RetryLine onRetry={onRetry} />}
      <Link href={href} className="inline-block mt-3 text-sm font-semibold text-primary-600 hover:text-primary-700">
        {t('adminHome.go')} →
      </Link>
    </div>
  )
}
