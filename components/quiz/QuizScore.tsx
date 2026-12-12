'use client'

/**
 * View score: the total, the topics to work on, then each problem with the
 * student's answer and the right one. Topics come from the tags on the bank
 * problems, weakest first, each with a button to practise it.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import type { ScoreView } from '@/lib/quiz/server'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { QuizProblem, accentOf, num, quizFetch } from './shared'

const LEVEL: Record<string, { label: TranslationKey; cls: string; bar: string }> = {
  needsWork: { label: 'quiz.levelNeedsWork', cls: 'bg-red-50 text-red-700', bar: 'bg-red-400' },
  ok: { label: 'quiz.levelOk', cls: 'bg-amber-50 text-amber-800', bar: 'bg-amber-400' },
  strong: { label: 'quiz.levelStrong', cls: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-500' },
}

export function QuizScore({ quizId }: { quizId: string }) {
  const { t, language } = useLanguage()
  const [data, setData] = useState<ScoreView | null>(null)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [topicFilter, setTopicFilter] = useState<string | null>(null)

  useEffect(() => {
    setFailed(false)
    quizFetch<{ score: ScoreView }>(`/api/quiz/${quizId}/score?lang=${language}`)
      .then(r => setData(r.score))
      .catch(() => setFailed(true))
  }, [quizId, language, nonce])

  if (failed) return <PageError onRetry={() => setNonce(n => n + 1)} />
  if (!data) return <PageSkeleton variant="reading" />

  const a = accentOf(data.quiz.accent)
  const pct = data.maxScore > 0 ? Math.round((data.score / data.maxScore) * 100) : 0

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className={`${a.band} px-4 pb-10 pt-6 text-white`}>
        <div className="mx-auto max-w-3xl">
          <Link href="/quiz" className="text-sm opacity-90 hover:opacity-100">← {t('quiz.allQuizzes')}</Link>
          {data.quiz.badge && <p className="mt-3 text-xs font-bold uppercase tracking-widest opacity-90">{data.quiz.badge}</p>}
          <h1 className="text-2xl font-bold">{data.quiz.title}</h1>
        </div>
      </div>

      <main className="mx-auto -mt-6 max-w-3xl px-4">
        {/* ── Score ── */}
        <section className="rounded-3xl bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-gray-500">{t('quiz.yourScore')}</p>
          <p className={`mt-1 text-5xl font-bold ${a.text}`}>
            {t('quiz.scoreOf', { score: num(data.score), max: num(data.maxScore) })}
          </p>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100">
            <div className={`h-full rounded-full ${a.band}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-3 text-gray-700">{t('quiz.counts', { right: data.right, wrong: data.wrong, blank: data.blank })}</p>
          {data.autoClosed && <p className="mt-1 text-sm text-gray-500">{t('quiz.autoClosedNote')}</p>}
        </section>

        {/* ── Topics to work on ── */}
        <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900">{t('quiz.topicsTitle')}</h2>
          {data.topics.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">{t('quiz.topicsNone')}</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-3">
              {data.topics.map(topic => {
                const lv = LEVEL[topic.level]
                return (
                  <li key={topic.tagId} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-semibold text-gray-900">{topic.name}</span>
                        <span className="shrink-0 text-sm text-gray-600">{t('quiz.topicRight', { right: topic.right, total: topic.total })}</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
                        <div className={`h-full rounded-full ${lv.bar}`} style={{ width: `${topic.pct}%` }} />
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${lv.cls}`}>{t(lv.label)}</span>
                    {topic.right < topic.total && (
                      <a href="#quiz-problems" onClick={() => { setTopicFilter(topic.tagId); setOpen(null) }}
                        className="shrink-0 rounded-full border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                        {t('quiz.reviewTopic')}
                      </a>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* ── Each problem ── */}
        <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 id="quiz-problems" className="text-lg font-bold text-gray-900">{t('quiz.eachProblem')}</h2>
          {topicFilter && (
            <p className="mt-2 text-sm text-gray-600">
              {t('quiz.reviewingTopic', { topic: data.topics.find(x => x.tagId === topicFilter)?.name ?? '' })}{' '}
              <button type="button" onClick={() => setTopicFilter(null)} className="font-semibold text-gray-900 underline">
                {t('quiz.showAll')}
              </button>
            </p>
          )}
          <ol className="mt-3 flex flex-col divide-y divide-gray-100">
            {data.problems.map((p, i) => ({ p, i }))
              .filter(({ p }) => !topicFilter || (p.tagIds.includes(topicFilter) && p.mark !== 'right'))
              .map(({ p, i }) => {
              const mark = p.mark === 'right'
                ? { icon: '✓', cls: 'bg-emerald-100 text-emerald-700', label: t('quiz.markRight') }
                : p.mark === 'wrong'
                  ? { icon: '✗', cls: 'bg-red-100 text-red-700', label: t('quiz.markWrong') }
                  : { icon: '–', cls: 'bg-gray-100 text-gray-500', label: t('quiz.blank') }
              return (
                <li key={p.position} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${mark.cls}`}
                      aria-label={mark.label}>{mark.icon}</span>
                    <span className="w-6 shrink-0 text-sm font-semibold text-gray-500">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-sm text-gray-800">
                      {t('quiz.yourAnswer', { answer: p.given ?? t('quiz.blank') })}
                      {p.mark !== 'right' && (
                        <span className="ml-3 font-semibold text-gray-900">{t('quiz.rightAnswer', { answer: p.correctAnswer })}</span>
                      )}
                    </span>
                    <button type="button" onClick={() => setOpen(open === p.position ? null : p.position)}
                      className="shrink-0 text-xs font-semibold text-gray-500 hover:text-gray-800">
                      {open === p.position ? t('quiz.hideProblem') : t('quiz.showProblem')}
                    </button>
                  </div>
                  {(open === p.position || topicFilter) && <div className="mt-3"><QuizProblem problem={p} /></div>}
                </li>
              )
            })}
          </ol>
        </section>
      </main>
    </div>
  )
}
