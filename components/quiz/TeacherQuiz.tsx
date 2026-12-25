'use client'

/**
 * A teacher's view of one quiz, in three tabs:
 *   Setup    the quiz itself (components/quiz/QuizSetup.tsx)
 *   Live     every student: not started, in progress with time left, handed in;
 *            +5 min and Reset per student. Refreshes itself while open.
 *   Results  scores, then each problem: % right, how the class split across
 *            the answers, who answered what, average time; class topics; CSV.
 */

import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { BLANK, isCorrect } from '@/lib/quiz/core'
import type { TeacherQuizDetail, TeacherStudentRow } from '@/lib/quiz/server'
import { QuizSetup } from './QuizSetup'
import { QuizPreview } from './QuizPreview'
import { accentOf, clock, num, quizFetch } from './shared'

type Tab = 'setup' | 'live' | 'results'

export function TeacherQuiz({ detail, onReload }: { detail: TeacherQuizDetail; onReload: () => void }) {
  const { t } = useLanguage()
  const anyTaken = detail.students.some(s => s.status !== 'none')
  const [tab, setTab] = useState<Tab>(anyTaken ? 'results' : 'setup')
  // ?preview=1 (the Studio's "Preview as student") opens straight into the student view.
  const params = useSearchParams()
  const [previewing, setPreviewing] = useState(params?.get('preview') === '1')

  // Live keeps itself current.
  useEffect(() => {
    if (tab !== 'live') return
    const id = setInterval(onReload, 15000)
    return () => clearInterval(id)
  }, [tab, onReload])

  const tabs: { id: Tab; label: string }[] = [
    { id: 'setup', label: t('quiz.tabSetup') },
    { id: 'live', label: t('quiz.tabLive') },
    { id: 'results', label: t('quiz.tabResults') },
  ]
  const a = accentOf(detail.quiz.accent)

  if (previewing) return <QuizPreview detail={detail} onExit={() => setPreviewing(false)} />

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <PageHeader breadcrumbs={[{ label: t('quiz.title'), href: '/quiz' }, { label: detail.quiz.title }]} maxWidth="max-w-5xl" />
      <div className={`h-1 ${a.band}`} />
      <main className="mx-auto max-w-5xl px-4 py-5">
        <div className="mb-5 flex gap-6 border-b border-gray-200" role="tablist">
          {tabs.map(x => (
            <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
              className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${tab === x.id ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
              {x.label}
            </button>
          ))}
          <button type="button" onClick={() => setPreviewing(true)} disabled={!detail.problems.length}
            className="mb-1.5 ml-auto rounded-full border border-gray-300 bg-white px-3 py-1 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40">
            {t('quiz.previewButton')}
          </button>
        </div>
        {tab === 'setup' && <QuizSetup detail={detail} onSaved={onReload} />}
        {tab === 'live' && <Live detail={detail} onReload={onReload} />}
        {tab === 'results' && <Results detail={detail} />}
      </main>
    </div>
  )
}

// ── Live ────────────────────────────────────────────────────────────────

function Live({ detail, onReload }: { detail: TeacherQuizDetail; onReload: () => void }) {
  const { t } = useLanguage()
  const [now, setNow] = useState(() => Date.now())
  const skew = useMemo(() => new Date(detail.serverNow).getTime() - Date.now(), [detail.serverNow])
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  async function act(row: TeacherStudentRow, action: 'addTime' | 'reset') {
    if (!row.attemptId) return
    if (action === 'reset' && !window.confirm(t('quiz.confirmReset'))) return
    await quizFetch(`/api/quiz/${detail.quiz.id}/attempt`, {
      method: 'POST', body: JSON.stringify({ action, attemptId: row.attemptId, minutes: 5 }),
    })
    onReload()
  }

  if (detail.students.length === 0) return <p className="rounded-2xl bg-white p-8 text-center text-gray-500">{t('quiz.liveEmpty')}</p>
  const className = new Map(detail.classes.map(c => [c.classId, c.name]))

  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-2">{t('quiz.colStudent')}</th>
            <th className="px-4 py-2">{t('quiz.colStatus')}</th>
            <th className="px-4 py-2">{t('quiz.colScore')}</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {detail.students.map(s => {
            const left = s.deadlineAt ? new Date(s.deadlineAt).getTime() - (now + skew) : 0
            const status = s.status === 'none' ? t('quiz.statusNone')
              : s.status === 'inProgress' ? t('quiz.statusInProgress', { time: clock(left) })
                : s.autoClosed ? t('quiz.statusAuto') : t('quiz.statusHandedIn')
            const dot = s.status === 'none' ? 'bg-gray-300' : s.status === 'inProgress' ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'
            return (
              <tr key={s.userId}>
                <td className="px-4 py-2.5">
                  <span className="font-semibold text-gray-900">{s.name}</span>
                  {detail.classes.length > 1 && <span className="ml-2 text-xs text-gray-500">{className.get(s.classId)}</span>}
                </td>
                <td className="px-4 py-2.5 text-gray-700"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${dot}`} />{status}</td>
                <td className="px-4 py-2.5 font-semibold text-gray-900">{s.score != null ? num(s.score) : ''}</td>
                <td className="px-4 py-2.5 text-right">
                  {s.attemptId && (
                    <span className="inline-flex gap-2">
                      <button type="button" onClick={() => act(s, 'addTime')} title={t('quiz.addTimeLabel')}
                        className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                        {t('quiz.addTime')}
                      </button>
                      <button type="button" onClick={() => act(s, 'reset')}
                        className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">
                        {t('quiz.reset')}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Results ─────────────────────────────────────────────────────────────

function Results({ detail }: { detail: TeacherQuizDetail }) {
  const { t } = useLanguage()
  const router = useRouter()
  const [openPos, setOpenPos] = useState<number | null>(null)
  const [only, setOnly] = useState<string>('') // one student's results, or '' for everyone
  const done = detail.students.filter(s => s.status === 'handedIn')
  const picked = done.find(s => s.userId === only) || null
  const maxScore = detail.quiz.problemCount * detail.quiz.scoring.right
  const names = new Map(detail.students.map(s => [s.userId, s.name]))
  const a = accentOf(detail.quiz.accent)

  function downloadCsv() {
    const header = ['Student', 'Score', 'Right', 'Blank', 'Minutes', ...detail.problems.map((_, i) => `Q${i + 1}`)]
    const byUser = new Map<string, Record<number, string>>()
    for (const st of detail.stats) {
      for (const [answer, users] of Object.entries(st.who)) {
        for (const u of users) {
          const m = byUser.get(u) || {}
          m[st.position] = answer === BLANK ? '' : answer
          byUser.set(u, m)
        }
      }
    }
    const lines = [header, ...done.map(s => [
      s.name, num(s.score ?? 0), String(s.right ?? ''), String(s.blank ?? ''), String(s.minutesUsed ?? ''),
      ...detail.problems.map(p => byUser.get(s.userId)?.[p.position] ?? ''),
    ])]
    const csv = lines.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${detail.quiz.title}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (done.length === 0) return <p className="rounded-2xl bg-white p-8 text-center text-gray-500">{t('quiz.noTakers')}</p>

  const picker = (
    <label className="flex items-center gap-2 self-start text-sm font-semibold text-gray-700">
      {t('quiz.showResultsFor')}
      <select value={only} onChange={e => setOnly(e.target.value)}
        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-900">
        <option value="">{t('quiz.everyone')}</option>
        {done.map(s => <option key={s.userId} value={s.userId}>{s.name}</option>)}
      </select>
    </label>
  )

  if (picked) {
    return (
      <div className="flex flex-col gap-5">
        {picker}
        <OneStudent detail={detail} student={picked} onProgress={() => router.push(`/progress?student=${picked.userId}`)} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {picker}
      {/* ── Scores ── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold text-gray-900">{t('quiz.colScore')}</h2>
          <button type="button" onClick={downloadCsv}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            {t('quiz.downloadCsv')}
          </button>
        </div>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="py-1.5">{t('quiz.colStudent')}</th>
              <th className="py-1.5">{t('quiz.colScore')}</th>
              <th className="py-1.5">{t('quiz.colBlank')}</th>
              <th className="py-1.5">{t('quiz.colTime')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {done.map(s => (
              <tr key={s.userId} className="cursor-pointer hover:bg-gray-50" onClick={() => setOnly(s.userId)}>
                <td className="py-2 font-semibold text-gray-900">{s.name}</td>
                <td className="py-2">
                  <span className="font-semibold text-gray-900">{t('quiz.scoreOf', { score: num(s.score ?? 0), max: num(maxScore) })}</span>
                </td>
                <td className="py-2 text-gray-700">{s.blank}</td>
                <td className="py-2 text-gray-700">
                  {s.minutesUsed != null ? t('quiz.minutesUsed', { minutes: s.minutesUsed }) : ''}
                  {s.autoClosed && <span className="ml-2 text-xs text-gray-500">{t('quiz.statusAuto')}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* ── Each problem ── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="font-bold text-gray-900">{t('quiz.eachProblem')}</h2>
        <ol className="mt-3 flex flex-col divide-y divide-gray-100">
          {detail.stats.map((st, i) => {
            const p = detail.problems[i]
            const most = Math.max(1, ...st.split.map(x => x.count))
            return (
              <li key={st.position} className="py-3">
                <button type="button" onClick={() => setOpenPos(openPos === st.position ? null : st.position)}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-left">
                  <span className="w-7 text-sm font-bold text-gray-500">#{i + 1}</span>
                  <span className="min-w-[8rem] flex-1 truncate text-sm font-semibold text-gray-900">{p?.title}</span>
                  <span className="text-xs text-gray-500">{t('quiz.answerKey', { answer: p?.answer ?? '' })}</span>
                  <span className={`w-28 text-sm font-semibold ${(st.pctRight ?? 0) < 50 ? 'text-red-600' : 'text-gray-900'}`}>
                    {t('quiz.pctRight', { pct: st.pctRight ?? 0 })}
                  </span>
                  <span className="w-40 text-xs text-gray-500">{st.topWrong ? t('quiz.mostWrong', { answer: st.topWrong }) : ''}</span>
                  <span className="w-20 text-xs text-gray-500">{st.avgSeconds != null ? t('quiz.avgTime', { time: clock(st.avgSeconds * 1000) }) : ''}</span>
                </button>
                {/* How the class split, one bar per answer */}
                <div className="mt-2 ml-11 flex flex-wrap gap-3">
                  {st.split.filter(x => x.count > 0 || x.correct || p?.answerKind === 'choice').slice(0, 8).map(x => (
                    <div key={x.answer} className="flex items-center gap-1.5 text-xs">
                      <span className={`w-8 text-right font-bold ${x.correct ? 'text-emerald-700' : 'text-gray-600'}`}>
                        {x.answer === BLANK ? t('quiz.blank') : x.answer}
                      </span>
                      <span className="h-2.5 w-16 overflow-hidden rounded-full bg-gray-100">
                        <span className={`block h-full rounded-full ${x.correct ? 'bg-emerald-500' : x.answer === BLANK ? 'bg-gray-300' : a.band}`}
                          style={{ width: `${(x.count / most) * 100}%` }} />
                      </span>
                      <span className="w-4 text-gray-500">{x.count}</span>
                    </div>
                  ))}
                </div>
                {openPos === st.position && (
                  <div className="mt-3 ml-11 rounded-xl bg-gray-50 p-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('quiz.whoPicked')}</p>
                    <ul className="mt-2 flex flex-col gap-1 text-sm">
                      {Object.entries(st.who).map(([answer, users]) => (
                        <li key={answer}>
                          <span className="font-bold text-gray-900">{answer === BLANK ? t('quiz.blank') : answer}</span>
                          <span className="text-gray-700"> · {users.map(u => names.get(u) || '').join(', ')}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </section>

      {/* ── Class topics ── */}
      {detail.topics.length > 0 && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="font-bold text-gray-900">{t('quiz.classTopics')}</h2>
          <ul className="mt-3 flex flex-col gap-2.5">
            {detail.topics.map(topic => (
              <li key={topic.tagId} className="flex items-center gap-3 text-sm">
                <span className="w-40 truncate font-semibold text-gray-900">{topic.name}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <span className={`block h-full rounded-full ${topic.level === 'needsWork' ? 'bg-red-400' : topic.level === 'ok' ? 'bg-amber-400' : 'bg-emerald-500'}`}
                    style={{ width: `${topic.pct}%` }} />
                </span>
                <span className="w-24 text-right text-gray-600">{t('quiz.pctRight', { pct: topic.pct })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// ── One student's results ───────────────────────────────────────────────

function OneStudent({ detail, student, onProgress }: {
  detail: TeacherQuizDetail
  student: TeacherStudentRow
  onProgress: () => void
}) {
  const { t } = useLanguage()
  const { isOn } = useWidgets()
  const a = accentOf(detail.quiz.accent)
  const maxScore = detail.quiz.problemCount * detail.quiz.scoring.right
  const pct = maxScore > 0 ? Math.round(((student.score ?? 0) / maxScore) * 100) : 0
  const rows = detail.problems.map((p, i) => {
    const given = student.answers[p.position]?.answer ?? null
    const mark: 'right' | 'wrong' | 'blank' = given == null || given === '' ? 'blank' : isCorrect(given, p) ? 'right' : 'wrong'
    return { p, n: i + 1, given, mark, seconds: student.answers[p.position]?.seconds ?? 0 }
  })
  // Topics from this student's answers alone, weakest first; names come from the class topics.
  const names = new Map(detail.topics.map(x => [x.tagId, x.name]))
  const totals = new Map<string, { right: number; total: number }>()
  for (const r of rows) {
    for (const tag of r.p.tagIds || []) {
      if (!names.has(tag)) continue
      const tt = totals.get(tag) ?? { right: 0, total: 0 }
      tt.total++
      if (r.mark === 'right') tt.right++
      totals.set(tag, tt)
    }
  }
  const topics = [...totals.entries()].map(([tagId, x]) => ({ tagId, name: names.get(tagId)!, ...x, pct: Math.round((x.right / x.total) * 100) }))
    .sort((x, y) => x.pct - y.pct)
  const markStyle = {
    right: { icon: '✓', cls: 'bg-emerald-100 text-emerald-700', label: t('quiz.markRight') },
    wrong: { icon: '✗', cls: 'bg-red-100 text-red-700', label: t('quiz.markWrong') },
    blank: { icon: '–', cls: 'bg-gray-100 text-gray-500', label: t('quiz.blank') },
  }

  return (
    <>
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-gray-900">{student.name}</h2>
          {isOn('progress') && (
            <button type="button" onClick={onProgress} className="text-sm font-semibold text-gray-600 hover:text-gray-900">
              {t('quiz.openProgress')} →
            </button>
          )}
        </div>
        <p className={`mt-2 text-4xl font-bold ${a.text}`}>{t('quiz.scoreOf', { score: num(student.score ?? 0), max: num(maxScore) })}</p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100">
          <div className={`h-full rounded-full ${a.band}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-3 text-sm text-gray-700">
          {t('quiz.counts', { right: rows.filter(r => r.mark === 'right').length, wrong: rows.filter(r => r.mark === 'wrong').length, blank: rows.filter(r => r.mark === 'blank').length })}
          {student.minutesUsed != null && <span className="ml-3 text-gray-500">{t('quiz.minutesUsed', { minutes: student.minutesUsed })}</span>}
          {student.autoClosed && <span className="ml-2 text-xs text-gray-500">{t('quiz.statusAuto')}</span>}
        </p>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="font-bold text-gray-900">{t('quiz.eachProblem')}</h2>
        <ol className="mt-3 flex flex-col divide-y divide-gray-100">
          {rows.map(r => {
            const m = markStyle[r.mark]
            return (
              <li key={r.p.position} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${m.cls}`} aria-label={m.label}>{m.icon}</span>
                <span className="w-7 text-sm font-bold text-gray-500">#{r.n}</span>
                <span className="min-w-[8rem] flex-1 truncate text-sm font-semibold text-gray-900">{r.p.title}</span>
                <span className="text-sm text-gray-700">{t('quiz.theirAnswer', { answer: r.given ?? t('quiz.blank') })}</span>
                {r.mark !== 'right' && <span className="text-sm font-semibold text-gray-900">{t('quiz.rightAnswer', { answer: r.p.answer })}</span>}
                <span className="w-16 text-right text-xs text-gray-500">{r.seconds > 0 ? clock(r.seconds * 1000) : ''}</span>
              </li>
            )
          })}
        </ol>
      </section>

      {topics.length > 0 && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="font-bold text-gray-900">{t('quiz.studentTopics')}</h2>
          <ul className="mt-3 flex flex-col gap-2.5">
            {topics.map(topic => (
              <li key={topic.tagId} className="flex items-center gap-3 text-sm">
                <span className="w-40 truncate font-semibold text-gray-900">{topic.name}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <span className={`block h-full rounded-full ${topic.pct < 50 ? 'bg-red-400' : topic.pct < 80 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                    style={{ width: `${topic.pct}%` }} />
                </span>
                <span className="w-24 text-right text-gray-600">{t('quiz.topicRight', { right: topic.right, total: topic.total })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
