'use client'

/**
 * The quiz builder's Review drawer (plan Phase 13): compares the quiz with the
 * real contest's blueprint and suggests a better order, missing topics, and
 * where to ease difficulty, with a short- and long-term topic trend. The rules
 * are lib/quiz/review.ts (the same ones Problem Studio uses); each problem's
 * topics and level come from /api/quiz/review.
 */

import { useEffect, useMemo, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import blueprintJson from '@/lib/quiz/blueprints.json'
import { TESTS, reviewQuiz, testForTemplate, trendSummary, type Blueprint, type ReviewItem, type TrendPaper } from '@/lib/quiz/review'
import { quizFetch } from './shared'

const blueprint = blueprintJson as unknown as Blueprint

export interface ReviewRecordView {
  bankId: string
  title: string
  topics: string[]
  families: string[]
  level: number | null
  source: string
}

const FAMILY: Record<string, TranslationKey> = {
  arith: 'quiz.reviewFamArith', alg: 'quiz.reviewFamAlg', geo: 'quiz.reviewFamGeo', nt: 'quiz.reviewFamNt', cp: 'quiz.reviewFamCp',
}
const LEVEL: Record<number, TranslationKey> = {
  1: 'quiz.reviewLevel1', 2: 'quiz.reviewLevel2', 3: 'quiz.reviewLevel3', 4: 'quiz.reviewLevel4', 5: 'quiz.reviewLevel5', 6: 'quiz.reviewLevel6',
}
const SOURCE: Record<string, TranslationKey> = {
  henry: 'quiz.reviewSourceHenry', contest: 'quiz.reviewSourceContest', estimate: 'quiz.reviewSourceEstimate',
}

export function QuizReview({ problems, template, onReorder, onAdd, onSwap, onClose }: {
  problems: { bankId: string; title: string }[]
  template: { name?: string; badge?: string; problemCount?: number } | null
  onReorder: (bankIds: string[]) => void
  onAdd: (row: { id: string; title: string }) => void
  onSwap: (position: number, row: { id: string; title: string }) => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const [test, setTest] = useState<string>(() => testForTemplate(template) || 'AMC10')
  const [records, setRecords] = useState<Record<string, ReviewRecordView>>({})
  const [library, setLibrary] = useState<ReviewRecordView[]>([])
  const [papers, setPapers] = useState<TrendPaper[]>([])
  const [saved, setSaved] = useState(true)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  const ids = problems.map(p => p.bankId)
  const missing = ids.filter(id => !records[id])
  const missingKey = missing.join(',')

  useEffect(() => {
    if (!missing.length) return
    let live = true
    setLoading(true)
    setFailed(false)
    quizFetch<{ records: ReviewRecordView[]; library: ReviewRecordView[]; papers: TrendPaper[]; saved: boolean }>('/api/quiz/review', {
      method: 'POST', body: JSON.stringify({ bankIds: ids }),
    }).then(r => {
      if (!live) return
      setRecords(prev => ({ ...prev, ...Object.fromEntries(r.records.map(x => [x.bankId, x])) }))
      setLibrary(r.library)
      setPapers(r.papers)
      setSaved(r.saved)
    }).catch(() => live && setFailed(true)).finally(() => live && setLoading(false))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey])

  const items: ReviewItem[] = problems.map(p => {
    const r = records[p.bankId]
    return { key: p.bankId, name: r?.title || p.title, level: r?.level ?? null, families: r?.families || [] }
  })
  const libraryItems: ReviewItem[] = useMemo(() => library.map(r => ({ key: r.bankId, name: r.title, level: r.level, families: r.families })), [library])
  const review = reviewQuiz({ blueprint, test, items, library: libraryItems })
  const trend = trendSummary({ blueprint, test, papers, quizItems: items })
  const testName = blueprint.tests[test].name
  const famName = (id: string) => (FAMILY[id] ? t(FAMILY[id]) : id)
  const ready = !loading && !missing.length

  async function setLevel(bankId: string, level: number) {
    setRecords(prev => ({ ...prev, [bankId]: { ...prev[bankId], level, source: 'henry' } }))
    await quizFetch('/api/quiz/review', { method: 'PATCH', body: JSON.stringify({ bankId, level }) }).catch(() => setFailed(true))
  }

  return (
    <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md overflow-y-auto border-l border-gray-200 bg-white p-5 shadow-2xl" aria-label={t('quiz.review')}>
      <div className="flex items-end gap-3">
        <h2 className="flex-1 text-lg font-bold text-gray-900">{t('quiz.review')}</h2>
        <label className="text-xs font-semibold text-gray-500">
          {t('quiz.reviewCompare')}
          <select value={test} onChange={e => setTest(e.target.value)} className="mt-1 block rounded-lg border border-gray-300 px-2 py-1.5 text-sm">
            {TESTS.map(id => <option key={id} value={id}>{blueprint.tests[id].name}</option>)}
          </select>
        </label>
        <button type="button" onClick={onClose} aria-label={t('quiz.reviewClose')} className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100">✕</button>
      </div>

      {loading && <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">{t('quiz.reviewLoading')}</p>}
      {failed && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{t('quiz.reviewFailed')}</p>}
      {!saved && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{t('quiz.reviewNotSaved')}</p>}
      {!problems.length && <p className="mt-4 text-sm text-gray-500">{t('quiz.reviewEmpty')}</p>}

      {ready && problems.length > 0 && (
        <>
          <p className={`mt-4 rounded-lg p-3 text-sm font-semibold ${review.issues ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
            {review.issues ? t('quiz.reviewIssues', { count: review.issues, test: testName }) : t('quiz.reviewFits', { test: testName })}
          </p>

          <Section title={t('quiz.reviewDifficulty')}>
            <Strip strip={review.strip} names={items.map(i => i.name || '')} />
            <p className="mt-1 text-xs text-gray-500">{t('quiz.reviewLegend')}</p>
          </Section>

          {review.order.changed && (
            <Section title={t('quiz.reviewOrder')}>
              <ul className="list-disc pl-5 text-sm text-gray-700">
                {review.order.flags.slice(0, 4).map((f: any) => (
                  <li key={f.at}>{t('quiz.reviewOrderFlag', { at: f.at + 1, name: items[f.at].name || '', level: f.level, easier: f.easierAt + 1, easierLevel: f.easierLevel })}</li>
                ))}
              </ul>
              <button type="button" onClick={() => onReorder(review.order.suggested)}
                className="mt-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">{t('quiz.reviewApplyOrder')}</button>
            </Section>
          )}

          {review.topics.some((x: any) => x.status !== 'ok') && (
            <Section title={t('quiz.reviewTopics')}>
              {review.topics.filter((x: any) => x.status !== 'ok').map((x: any) => (
                <div key={x.family} className="mb-3">
                  <p className="text-sm text-gray-800">
                    {t('quiz.reviewTopicRow', { name: famName(x.family), have: x.have, range: x.min === x.max ? x.min : `${x.min}–${x.max}` })}
                    {x.status === 'over' && <> {t('quiz.reviewTooMany')}</>}
                  </p>
                  {x.status === 'missing' && !x.ideas.length && <p className="text-xs text-gray-500">{t('quiz.reviewNoIdeas')}</p>}
                  {x.ideas.map((c: ReviewItem) => (
                    <Idea key={c.key} label={t('quiz.reviewIdea', { name: c.name || '', level: c.level ?? '' })} action={t('quiz.reviewAdd')}
                      onClick={() => onAdd({ id: c.key, title: c.name || '' })} />
                  ))}
                </div>
              ))}
            </Section>
          )}

          {review.ease.length > 0 && (
            <Section title={t('quiz.reviewEase')}>
              {review.ease.map((e: any) => (
                <div key={e.first} className="mb-3">
                  <p className="text-sm text-gray-800">{t('quiz.reviewEaseRow', {
                    range: e.first === e.last ? e.first : `${e.first}–${e.last}`, avg: e.average, target: e.target,
                    pos: e.hardest.position, name: e.hardest.name || '', level: e.hardest.level,
                  })}</p>
                  {e.swaps.map((c: ReviewItem) => (
                    <Idea key={c.key} label={t('quiz.reviewIdea', { name: c.name || '', level: c.level ?? '' })} action={t('quiz.reviewSwap')}
                      onClick={() => onSwap(e.hardest.position - 1, { id: c.key, title: c.name || '' })} />
                  ))}
                </div>
              ))}
            </Section>
          )}

          {review.unknown > 0 && <p className="mt-4 text-sm text-gray-600">{t('quiz.reviewUnknown', { count: review.unknown })}</p>}

          <details className="mt-5 border-t border-gray-100 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-gray-800">{t('quiz.reviewLevels')}</summary>
            {problems.map((p, i) => {
              const r = records[p.bankId]
              return (
                <div key={`${p.bankId}-${i}`} className="flex items-center gap-2 border-b border-gray-50 py-1.5">
                  <span className="w-6 text-center text-sm font-bold text-gray-400">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900">{p.title}</span>
                    <span className="block truncate text-xs text-gray-500">
                      {[r?.families.length ? r.families.map(famName).join(', ') : t('quiz.reviewNoTopic'), r && SOURCE[r.source] ? t(SOURCE[r.source]) : '']
                        .filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <select value={r?.level ?? ''} onChange={e => setLevel(p.bankId, Number(e.target.value))}
                    className="rounded-lg border border-gray-300 px-2 py-1 text-xs">
                    {r?.level == null && <option value="">{t('quiz.reviewUnknownLevel')}</option>}
                    {[1, 2, 3, 4, 5, 6].map(l => <option key={l} value={l}>{t(LEVEL[l])}</option>)}
                  </select>
                </div>
              )
            })}
          </details>

          <details className="mt-3 border-t border-gray-100 pt-3" open>
            <summary className="cursor-pointer text-sm font-semibold text-gray-800">{t('quiz.reviewTrend')}</summary>
            {trend.families.length ? (
              <>
                <table className="mt-2 w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-gray-500">
                      <th className="py-1 pr-2 font-semibold">{t('quiz.reviewTrendHead', { test: testName })}</th>
                      <th className="py-1 pr-2 font-semibold">{t('quiz.reviewShort', { from: trend.shortFrom, to: trend.newest })}</th>
                      <th className="py-1 pr-2 font-semibold">{t('quiz.reviewLong', { from: trend.longFrom, to: trend.newest })}</th>
                      <th />
                      <th className="py-1 font-semibold">{t('quiz.reviewThisQuiz')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trend.families.map((f: any) => (
                      <tr key={f.family} className="border-b border-gray-50">
                        <td className="py-1 pr-2">{famName(f.family)}</td>
                        <td className="py-1 pr-2">{f.short.toFixed(1)}</td>
                        <td className="py-1 pr-2">{f.long.toFixed(1)}</td>
                        <td className={`py-1 pr-2 ${f.trend === 'up' ? 'text-red-500' : f.trend === 'down' ? 'text-blue-500' : 'text-gray-300'}`}>
                          {f.trend === 'up' ? '▲' : f.trend === 'down' ? '▼' : '–'}
                        </td>
                        <td className="py-1">{f.quiz % 1 ? f.quiz.toFixed(1) : f.quiz}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1 text-xs text-gray-500">{t('quiz.reviewTrendNote', { count: trend.longPapers, test: testName })}</p>
              </>
            ) : <p className="mt-2 text-xs text-gray-500">{t('quiz.reviewNoTrend', { test: testName })}</p>}
          </details>
        </>
      )}
    </aside>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 border-t border-gray-100 pt-3">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">{title}</h3>
      {children}
    </section>
  )
}

function Idea({ label, action, onClick }: { label: string; action: string; onClick: () => void }) {
  return (
    <div className="ml-1 flex items-center justify-between gap-3 border-l-2 border-gray-200 py-1 pl-3 text-xs text-gray-700">
      <span className="truncate">{label}</span>
      <button type="button" onClick={onClick} className="shrink-0 rounded-md border border-gray-300 px-2.5 py-1 font-semibold hover:bg-gray-50">{action}</button>
    </div>
  )
}

/** One dot per problem at its level, over the shaded target level for each position. */
function Strip({ strip, names }: { strip: { level: number | null; target: number; over: boolean; under: boolean }[]; names: string[] }) {
  const w = 18, h = 16, left = 20, top = 4
  const width = left + strip.length * w + 4
  const height = top + 6 * h + 18
  const y = (level: number) => top + (6 - level) * h + h / 2
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" role="img">
      {[1, 2, 3, 4, 5, 6].map(l => <text key={l} x={4} y={y(l) + 4} className="fill-gray-400" fontSize={9}>{l}</text>)}
      {strip.map((s, i) => (
        <g key={i}>
          <rect x={left + i * w} y={y(s.target) - h / 2} width={w} height={h} className="fill-emerald-50" />
          {(i === 0 || (i + 1) % 5 === 0) && <text x={left + i * w + w / 2} y={height - 3} textAnchor="middle" className="fill-gray-400" fontSize={9}>{i + 1}</text>}
        </g>
      ))}
      {strip.map((s, i) => s.level == null ? null : (
        <circle key={`d${i}`} cx={left + i * w + w / 2} cy={y(s.level)} r={5} stroke="white" strokeWidth={1.5}
          className={s.over ? 'fill-red-500' : s.under ? 'fill-blue-400' : 'fill-emerald-700'}>
          <title>{`#${i + 1} ${names[i]}: ${s.level} / ${s.target}`}</title>
        </circle>
      ))}
    </svg>
  )
}
