'use client'

/**
 * A student's quiz: the page before Start, the timed quiz itself, and the
 * score once handed in. One component so moving between them never reloads.
 *
 * The clock on screen follows the server's deadline, corrected for the gap
 * between this device's clock and the server's, so changing the computer's
 * time changes nothing. When it reaches 0:00 the quiz hands itself in; the
 * server refuses later saves anyway.
 */

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { CHOICES, isValidNumber } from '@/lib/quiz/core'
import type { StudentQuizView } from '@/lib/quiz/server'
import { NUMBER_HINT, QuizRequestError, TestProblem, accentOf, clock, quizFetch } from './shared'
import { QuizScore } from './QuizScore'
import { QuizCover } from './QuizCover'
import { MathText } from '@/lib/mathtext'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'

type Answers = Record<number, { answer: string | null; flagged: boolean }>

export function StudentQuiz({ initial, onReload }: { initial: StudentQuizView; onReload: () => void }) {
  const [view, setView] = useState(initial)
  const [showScore, setShowScore] = useState(false)
  useEffect(() => setView(initial), [initial])

  if (showScore || view.attempt === 'handedIn') {
    return <QuizScore quizId={view.quiz.id} />
  }
  if (view.attempt === 'inProgress' && view.problems && view.deadlineAt) {
    return <TakeQuiz view={view} onDone={() => setShowScore(true)} />
  }
  return <Lobby view={view} onStarted={setView} onReload={onReload} />
}

// ── Before start ────────────────────────────────────────────────────────

function Lobby({ view, onStarted, onReload }: {
  view: StudentQuizView
  onStarted: (v: StudentQuizView) => void
  onReload: () => void
}) {
  const { t } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const a = accentOf(view.quiz.accent)

  async function start() {
    setBusy(true)
    setFailed(false)
    try {
      const res = await quizFetch<{ view: StudentQuizView }>(`/api/quiz/${view.quiz.id}/start`, { method: 'POST' })
      onStarted(res.view)
    } catch (err) {
      if (err instanceof QuizRequestError && err.code === 'notOpen') onReload()
      else setFailed(true)
      setBusy(false)
    }
  }

  return (
    <QuizCover view={view}>
      <div className="mx-auto max-w-sm">
        {view.state === 'open' ? (
          <button type="button" onClick={start} disabled={busy}
            className={`w-full rounded-2xl ${a.solid} py-4 text-lg font-bold text-white transition-colors disabled:opacity-60`}>
            {busy ? '…' : t('quiz.startButton')}
          </button>
        ) : (
          <p className="rounded-2xl bg-gray-100 py-4 text-center font-semibold text-gray-600">{t('quiz.closedNow')}</p>
        )}
        {failed && <p role="alert" className="mt-3 text-center text-sm text-red-600">{t('status.pageErrorBody')}</p>}
        <Link href="/quiz" className="mt-4 block text-center text-sm text-gray-500 hover:text-gray-700">{t('quiz.allQuizzes')}</Link>
      </div>
    </QuizCover>
  )
}

// ── Taking the quiz ─────────────────────────────────────────────────────

interface Pending { answer?: string | null; flagged?: boolean; seconds?: number }

/** A teacher trying the quiz as a student: nothing is sent, and handing in shows the answers given. */
export interface PreviewMode {
  onFinish: (answers: Record<number, string | null>) => void
  onExit: () => void
}

export function TakeQuiz({ view, onDone, preview }: { view: StudentQuizView; onDone: () => void; preview?: PreviewMode }) {
  const { t } = useLanguage()
  const problems = view.problems!
  const total = problems.length
  const a = accentOf(view.quiz.accent)
  const deadline = new Date(view.deadlineAt!).getTime()
  // Server time minus device time, so the countdown ignores a wrong device clock.
  const skew = useMemo(() => new Date(view.serverNow).getTime() - Date.now(), [view.serverNow])

  const [answers, setAnswers] = useState<Answers>(view.answers || {})
  const [index, setIndex] = useState(0)
  const [left, setLeft] = useState(deadline - (Date.now() + skew))
  const [confirming, setConfirming] = useState(false)
  const [finished, setFinished] = useState<'none' | 'timeUp'>('none')
  const [unsaved, setUnsaved] = useState(false)

  // Saves go out one problem at a time; anything that fails is retried.
  const pending = useRef<Record<number, Pending>>({})
  const flushing = useRef(false)
  const enteredAt = useRef(Date.now())
  const stopped = useRef(false)

  const answersRef = useRef<Answers>(answers)
  answersRef.current = answers
  const previewRef = useRef(preview)
  previewRef.current = preview

  const flush = useCallback(async () => {
    if (previewRef.current) { pending.current = {}; return }
    if (flushing.current || stopped.current) return
    flushing.current = true
    try {
      for (const key of Object.keys(pending.current)) {
        const position = Number(key)
        const body = pending.current[position]
        delete pending.current[position]
        try {
          await quizFetch(`/api/quiz/${view.quiz.id}/answer`, {
            method: 'POST',
            body: JSON.stringify({ position, ...body }),
          })
        } catch (err) {
          if (err instanceof QuizRequestError && (err.code === 'timeUp' || err.code === 'handedIn')) {
            stopped.current = true
            setFinished('timeUp')
            return
          }
          // Put it back, merged with anything newer, and try again shortly.
          const newer = pending.current[position] || {}
          pending.current[position] = {
            ...body, ...newer,
            seconds: (body.seconds || 0) + (newer.seconds || 0),
          }
        }
      }
    } finally {
      flushing.current = false
      setUnsaved(Object.keys(pending.current).length > 0)
    }
  }, [view.quiz.id])

  const queue = useCallback((position: number, patch: Pending) => {
    const prev = pending.current[position] || {}
    pending.current[position] = { ...prev, ...patch, seconds: (prev.seconds || 0) + (patch.seconds || 0) }
    setUnsaved(true)
    void flush()
  }, [flush])

  // Retry anything unsaved every few seconds.
  useEffect(() => {
    const id = setInterval(() => { if (Object.keys(pending.current).length) void flush() }, 3000)
    return () => clearInterval(id)
  }, [flush])

  const finish = useCallback(async (reason: 'timeUp' | 'handIn') => {
    if (stopped.current && reason === 'handIn') return
    if (previewRef.current) {
      stopped.current = true
      const given: Record<number, string | null> = {}
      for (const [k, v] of Object.entries(answersRef.current)) given[Number(k)] = v.answer
      previewRef.current.onFinish(given)
      return
    }
    await flush()
    stopped.current = true
    try { await quizFetch(`/api/quiz/${view.quiz.id}/hand-in`, { method: 'POST' }) } catch { /* the server closes it anyway */ }
    if (reason === 'timeUp') setFinished('timeUp')
    else onDone()
  }, [flush, onDone, view.quiz.id])

  // The countdown.
  useEffect(() => {
    const id = setInterval(() => {
      const ms = deadline - (Date.now() + skew)
      setLeft(ms)
      if (ms <= 0 && !stopped.current) void finish('timeUp')
    }, 250)
    return () => clearInterval(id)
  }, [deadline, skew, finish])

  function go(next: number) {
    if (next < 0 || next >= total || next === index) return
    const secs = Math.round((Date.now() - enteredAt.current) / 1000)
    if (secs > 0) queue(problems[index].position, { seconds: secs })
    enteredAt.current = Date.now()
    setIndex(next)
  }

  const problem = problems[index]
  const current = answers[problem.position] || { answer: null, flagged: false }

  function setAnswer(answer: string | null) {
    setAnswers(prev => ({ ...prev, [problem.position]: { ...current, answer } }))
    queue(problem.position, { answer })
  }
  function toggleFlag() {
    const flagged = !current.flagged
    setAnswers(prev => ({ ...prev, [problem.position]: { ...current, flagged } }))
    queue(problem.position, { flagged })
  }

  const blank = problems.filter(p => !answers[p.position]?.answer).length
  const flagged = problems.filter(p => answers[p.position]?.flagged).length
  const urgent = left <= 60_000 ? 'bg-red-100 text-red-700 border-red-300' : left <= 5 * 60_000 ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-gray-900 border-gray-200'

  if (finished === 'timeUp') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-lg" role="alert">
          <div className="text-5xl mb-3" aria-hidden="true">⏰</div>
          <h1 className="text-xl font-bold text-gray-900">{t('quiz.timeUpTitle')}</h1>
          <p className="mt-2 text-gray-600">{t('quiz.timeUpBody')}</p>
          <button type="button" onClick={onDone}
            className={`mt-6 w-full rounded-2xl ${a.solid} py-3 font-bold text-white`}>
            {t('quiz.viewScore')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-40">
      {/* ── Top bar: title, clock, hand in ── */}
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur">
        <div className={`h-1.5 ${a.band}`} />
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            {view.quiz.badge && <p className={`text-[10px] font-bold uppercase tracking-widest ${a.text}`}>{view.quiz.badge}</p>}
            <p className="truncate font-semibold text-gray-900">{view.quiz.title}</p>
          </div>
          {preview && (
            <button type="button" onClick={preview.onExit} title={t('quiz.previewExit')}
              className="rounded-full bg-gray-900 px-3 py-1 text-xs font-semibold text-white hover:bg-gray-700">
              {t('quiz.previewBadge')} ✕
            </button>
          )}
          <LanguageSwitcher inline />
          <div role="timer" aria-label={t('quiz.timeLeft')}
            className={`rounded-xl border px-3 py-1.5 font-mono text-lg font-bold tabular-nums ${urgent}`}>
            {clock(left)}
          </div>
          <button type="button" onClick={() => setConfirming(true)}
            className={`rounded-xl ${a.solid} px-4 py-2 text-sm font-bold text-white`}>
            {t('quiz.handIn')}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-4">
        <p className="mb-2 text-sm text-gray-500">{t('quiz.problemOf', { n: index + 1, total })}</p>
        <TestProblem problem={problem} number={index + 1} />

        {/* ── Answer ── */}
        <div className="mt-5">
          {problem.answerKind === 'choice' && problem.choices ? (
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t('quiz.answerLabel')}>
              {CHOICES.map(c => {
                const on = current.answer === c
                return (
                  <button key={c} type="button" role="radio" aria-checked={on}
                    onClick={() => setAnswer(on ? null : c)}
                    className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition-colors ${on ? `${a.ring} ${a.soft} ring-2` : 'border-gray-300 bg-white hover:border-gray-400'}`}>
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg font-bold ${on ? `${a.solid} text-white` : 'bg-gray-100 text-gray-800'}`}>{c}</span>
                    <MathText text={problem.choices![c]} className="text-base text-gray-900" />
                  </button>
                )
              })}
            </div>
          ) : problem.answerKind === 'choice' ? (
            <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={t('quiz.answerLabel')}>
              {CHOICES.map(c => {
                const on = current.answer === c
                return (
                  <button key={c} type="button" role="radio" aria-checked={on}
                    onClick={() => setAnswer(on ? null : c)}
                    className={`h-14 w-14 sm:h-16 sm:w-16 rounded-2xl border-2 text-xl font-bold transition-colors ${on ? `${a.ring} ${a.soft} ${a.text} ring-2` : 'border-gray-300 bg-white text-gray-800 hover:border-gray-400'}`}>
                    {c}
                  </button>
                )
              })}
            </div>
          ) : (
            <NumberAnswer key={problem.position} value={current.answer} type={problem.numberType || 'fraction'}
              onCommit={setAnswer} />
          )}
        </div>

        {/* ── Previous / Flag / Next ── */}
        <div className="mt-5 flex items-center gap-2">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0}
            className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 font-semibold text-gray-800 disabled:opacity-40">
            ← {t('quiz.previous')}
          </button>
          <button type="button" onClick={toggleFlag} aria-pressed={current.flagged}
            className={`rounded-xl border px-4 py-2.5 font-semibold ${current.flagged ? 'border-amber-400 bg-amber-100 text-amber-800' : 'border-gray-300 bg-white text-gray-800'}`}>
            ⚑ {current.flagged ? t('quiz.unflag') : t('quiz.flag')}
          </button>
          <button type="button" onClick={() => go(index + 1)} disabled={index === total - 1}
            className="ml-auto rounded-xl border border-gray-300 bg-white px-4 py-2.5 font-semibold text-gray-800 disabled:opacity-40">
            {t('quiz.next')} →
          </button>
        </div>
        {unsaved && <p className="mt-3 text-xs text-amber-700" role="status">{t('quiz.saveFailed')}</p>}
      </main>

      {/* ── Number strip ── */}
      <nav aria-label={t('quiz.jumpTo')} className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-3xl px-4 py-2.5">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {problems.map((p, i) => {
              const ans = answers[p.position]
              const cls = i === index
                ? `${a.ring} ring-2 bg-white text-gray-900`
                : ans?.flagged ? 'border-amber-300 bg-amber-200 text-amber-900'
                  : ans?.answer ? `border-transparent ${a.band} text-white`
                    : 'border-gray-300 bg-white text-gray-600'
              return (
                <button key={p.position} type="button" onClick={() => go(i)}
                  aria-label={t('quiz.jumpToN', { n: i + 1 })} aria-current={i === index ? 'step' : undefined}
                  className={`h-8 min-w-[2rem] shrink-0 rounded-lg border text-xs font-bold ${cls}`}>
                  {i + 1}
                </button>
              )
            })}
          </div>
          <div className="mt-1 flex gap-4 text-[11px] text-gray-500">
            <span><span className={`mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle ${a.band}`} />{t('quiz.legendAnswered')}</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-200 align-middle" />{t('quiz.legendFlagged')}</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-gray-300 align-middle" />{t('quiz.legendNotYet')}</span>
          </div>
        </div>
      </nav>

      {/* ── Hand in? ── */}
      {confirming && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true" aria-labelledby="quiz-confirm-title">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
            <h2 id="quiz-confirm-title" className="text-lg font-bold text-gray-900">{t('quiz.confirmTitle')}</h2>
            <p className="mt-2 text-gray-700">{t('quiz.confirmBody', { blank, flagged })}</p>
            <div className="mt-6 flex gap-2">
              <button type="button" onClick={() => setConfirming(false)}
                className="flex-1 rounded-xl border border-gray-300 py-2.5 font-semibold text-gray-800">
                {t('quiz.keepWorking')}
              </button>
              <button type="button" onClick={() => { setConfirming(false); void finish('handIn') }}
                className={`flex-1 rounded-xl ${a.solid} py-2.5 font-bold text-white`}>
                {t('quiz.handIn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** A number box that only accepts the problem's number type, saved when valid. */
function NumberAnswer({ value, type, onCommit }: {
  value: string | null
  type: keyof typeof NUMBER_HINT
  onCommit: (v: string | null) => void
}) {
  const { t } = useLanguage()
  const [text, setText] = useState(value ?? '')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saved = useRef<string | null>(value ?? null)
  const latest = useRef<{ next: string | null; valid: boolean }>({ next: value ?? null, valid: true })
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit
  const trimmed = text.trim()
  const valid = trimmed === '' || isValidNumber(trimmed, type)
  latest.current = { next: trimmed === '' ? null : trimmed, valid }

  const commitNow = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    const { next, valid: ok } = latest.current
    if (!ok || next === saved.current) return
    saved.current = next
    commitRef.current(next)
  }, [])

  // Save a moment after typing stops, and at once when leaving the problem.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(commitNow, 600)
  }, [trimmed, commitNow])
  useEffect(() => commitNow, [commitNow])

  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700" htmlFor="quiz-number">{t('quiz.answerLabel')}</label>
      <input id="quiz-number" value={text} onChange={e => setText(e.target.value)} onBlur={commitNow}
        onKeyDown={e => { if (e.key === 'Enter') commitNow() }}
        inputMode={type === 'fraction' ? 'text' : 'decimal'} autoComplete="off" spellCheck={false}
        placeholder={t(NUMBER_HINT[type])}
        className={`mt-1 w-full max-w-xs rounded-2xl border-2 px-4 py-3 text-xl font-semibold outline-none focus:ring-2 ${valid ? 'border-gray-300 focus:border-gray-500 focus:ring-gray-200' : 'border-red-400 ring-red-200'}`} />
      <p className={`mt-1 text-xs ${valid ? 'text-gray-500' : 'text-red-600'}`}>
        {valid ? t(NUMBER_HINT[type]) : t('quiz.numberInvalid')}
      </p>
    </div>
  )
}
