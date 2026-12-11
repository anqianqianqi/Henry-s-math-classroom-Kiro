'use client'

/**
 * Class progress, for teachers: one row per student over the last few weeks,
 * sorted so the students who need a look come first (most work not handed
 * in, then lowest average). A row opens that student's Progress page.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { fetchPageData } from '@/lib/net/fetchPageData'
import type { ClassProgressData } from '@/lib/progress/progressServer'

export function ClassOverview({ classes }: { classes: { id: string; name: string }[] }) {
  const { t, language } = useLanguage()
  const [classId, setClassId] = useState<string>(() => {
    try { return localStorage.getItem('progress_class') || classes[0]?.id || '' } catch (_) { return classes[0]?.id || '' }
  })
  const [data, setData] = useState<ClassProgressData | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!classId) return
    if (!classes.some(c => c.id === classId)) { setClassId(classes[0]?.id || ''); return }
    try { localStorage.setItem('progress_class', classId) } catch (_) {}
    const controller = new AbortController()
    setData(null)
    setFailed(false)
    fetchPageData<ClassProgressData>(`/api/page-data/progress/class?class=${classId}&lang=${language}`, { signal: controller.signal })
      .then(setData)
      .catch(err => { if (err?.name !== 'AbortError') setFailed(true) })
    return () => controller.abort()
  }, [classId, classes, language])

  if (classes.length === 0) return <p className="text-sm text-gray-500">{t('progress.noClasses')}</p>

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h2 className="text-base font-bold text-gray-900">{t('progress.classTitle')}</h2>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          {t('progress.classPick')}
          <select value={classId} onChange={e => setClassId(e.target.value)}
            className="border border-gray-200 rounded-lg px-2 py-1 text-sm">
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-gray-500 mb-3">{t('progress.classHint', { weeks: data?.weeks ?? 4 })}</p>

      {failed ? (
        <p className="text-sm text-red-600">{t('progress.loadFailed')}</p>
      ) : !data ? (
        <div className="space-y-2 animate-pulse">
          {[0, 1, 2].map(i => <div key={i} className="h-8 bg-gray-100 rounded" />)}
        </div>
      ) : data.rows.length === 0 ? (
        <p className="text-sm text-gray-500">{t('progress.noStudents')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-3 font-semibold">{t('progress.colStudent')}</th>
                <th className="py-2 pr-3 font-semibold">{t('progress.colWeek')}</th>
                <th className="py-2 pr-3 font-semibold">{t('progress.colMissing')}</th>
                <th className="py-2 pr-3 font-semibold">{t('progress.colAvg')}</th>
                <th className="py-2 font-semibold">{t('progress.colWeak')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {data.rows.map(r => (
                <tr key={r.studentId} className="hover:bg-gray-50">
                  <td className="py-2 pr-3">
                    <Link href={`/progress?student=${r.studentId}`} className="font-semibold text-primary-700 hover:text-primary-800">
                      {r.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{r.week.set > 0 ? `${r.week.handedIn}/${r.week.set}` : '–'}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {r.recent.missing > 0
                      ? <span className="font-semibold text-amber-700">{r.recent.missing}</span>
                      : <span className="text-gray-400">0</span>}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{r.recent.avgPct !== null ? `${r.recent.avgPct}%` : '–'}</td>
                  <td className="py-2 text-xs text-gray-700">{r.weakTopics.join(language === 'zh' ? '、' : ', ') || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
