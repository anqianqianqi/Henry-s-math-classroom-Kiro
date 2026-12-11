'use client'

/**
 * One student's progress: the week, the trend, a level per topic, and the
 * work to fix. The same view for the student and for a teacher opening it
 * from Class progress, so they talk about the same picture.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import type { Mastery, ProgressSummary } from '@/lib/progress/progress'
import { TrendChart } from './TrendChart'

export const MASTERY: Record<Mastery, { icon: string; label: TranslationKey; chip: string }> = {
  practising: { icon: '🌱', label: 'progress.masteryPractising', chip: 'bg-amber-50 border-amber-200 text-amber-900' },
  gettingThere: { icon: '🌿', label: 'progress.masteryGettingThere', chip: 'bg-lime-50 border-lime-200 text-lime-900' },
  secure: { icon: '🌳', label: 'progress.masterySecure', chip: 'bg-green-50 border-green-300 text-green-900' },
  new: { icon: '⚪', label: 'progress.masteryNew', chip: 'bg-gray-50 border-gray-200 text-gray-700' },
}

const FIX_SHOWN = 5

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h2 className="text-base font-bold text-gray-900">{title}</h2>
      {hint && <p className="text-xs text-gray-500 mt-0.5 mb-3">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </section>
  )
}

export function StudentProgressView({ data }: { data: ProgressSummary }) {
  const { t, language } = useLanguage()
  const [showAllFix, setShowAllFix] = useState(false)
  const { week, totals, trend, topics, toFix } = data

  const weekPct = week.set > 0 ? Math.round((week.handedIn / week.set) * 100) : 0
  const weakest = topics.find(tp => tp.mastery === 'practising' || tp.mastery === 'gettingThere')
  const allSecure = topics.length > 0 && topics.every(tp => tp.mastery === 'secure' || tp.mastery === 'new')
  const shortDate = (ds: string) => new Date(`${ds}T12:00:00`).toLocaleDateString(
    language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })
  const fixShown = showAllFix ? toFix : toFix.slice(0, FIX_SHOWN)

  return (
    <div className="space-y-5">
      {/* ── The week and all time, as two plain tiles ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-gray-500">{t('progress.thisWeek')}</p>
          {week.set > 0 ? (
            <>
              <p className="text-2xl font-bold text-gray-900 mt-1">{t('progress.handedIn', { done: week.handedIn, set: week.set })}</p>
              <div className="h-2 rounded-full bg-gray-100 overflow-hidden mt-2" role="progressbar"
                aria-valuemin={0} aria-valuemax={week.set} aria-valuenow={week.handedIn}>
                <div className="h-full rounded-full bg-primary-600" style={{ width: `${weekPct}%` }} />
              </div>
              <p className="text-sm text-gray-600 mt-2">{t('progress.fullMarks', { count: week.fullMarks })}</p>
            </>
          ) : (
            <p className="text-lg text-gray-600 mt-1">{t('progress.weekNone')}</p>
          )}
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-gray-500">{t('progress.allTime')}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{t('progress.handedIn', { done: totals.handedIn, set: totals.set })}</p>
          <p className="text-sm text-gray-600 mt-2">
            {totals.avgPct !== null ? t('progress.avgScore', { pct: totals.avgPct }) : t('progress.avgNone')}
          </p>
        </div>
      </div>

      <Section title={t('progress.trendTitle')} hint={t('progress.trendHint')}>
        <TrendChart trend={trend} />
      </Section>

      <Section title={t('progress.topicsTitle')} hint={t('progress.topicsHint')}>
        {topics.length === 0 ? (
          <p className="text-sm text-gray-500">{t('progress.noTopics')}</p>
        ) : (
          <>
            {(weakest || allSecure) && (
              <p className="text-sm font-semibold text-gray-800 bg-primary-50 rounded-xl px-3 py-2 mb-3">
                {weakest ? t('progress.tipFocus', { topic: weakest.name }) : t('progress.tipAllSecure')}
              </p>
            )}
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {topics.map(tp => {
                const m = MASTERY[tp.mastery]
                return (
                  <li key={tp.tagId} className={`rounded-xl border px-3 py-2 ${m.chip}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm truncate">{tp.name}</span>
                      <span className="shrink-0 text-xs font-semibold whitespace-nowrap">
                        <span aria-hidden="true">{m.icon} </span>{t(m.label)}
                      </span>
                    </div>
                    <div className="text-xs opacity-80 mt-0.5">
                      {tp.avgPct !== null
                        ? t('progress.topicDetail', { done: tp.handedIn, assigned: tp.assigned, pct: tp.avgPct })
                        : t('progress.topicDetailNoMark', { done: tp.handedIn, assigned: tp.assigned })}
                    </div>
                  </li>
                )
              })}
            </ul>
            <p className="text-[11px] text-gray-500 mt-3">{t('progress.legend')}</p>
          </>
        )}
      </Section>

      <Section title={t('progress.toFixTitle')} hint={t('progress.toFixHint')}>
        {toFix.length === 0 ? (
          <p className="text-sm text-gray-600">🎉 {t('progress.toFixNone')}</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100">
              {fixShown.map(f => (
                <li key={f.id} className="flex items-center gap-3 py-2">
                  <span className="text-xs text-gray-500 w-14 shrink-0">{shortDate(f.challenge_date)}</span>
                  <span className="flex-1 min-w-0 text-sm font-semibold text-gray-900 truncate">{f.title}</span>
                  <span className="text-xs text-gray-600 shrink-0">{f.points}/{f.maxPoints}</span>
                  <Link href={`/challenges/${f.id}`}
                    className="text-xs font-semibold text-primary-700 hover:text-primary-800 shrink-0">
                    {t('progress.open')} →
                  </Link>
                </li>
              ))}
            </ul>
            {toFix.length > FIX_SHOWN && !showAllFix && (
              <button type="button" onClick={() => setShowAllFix(true)} className="text-xs text-gray-500 mt-2">
                ▼ {t('progress.toFixMore', { count: toFix.length - FIX_SHOWN })}
              </button>
            )}
          </>
        )}
      </Section>
    </div>
  )
}
