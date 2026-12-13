'use client'

/**
 * The quiz builder's problem list, shown as the quiz paper: each problem as a
 * block with the problem itself, its answer, and its A–E text. Blocks can be
 * dragged to a new place (or moved with the arrows). "Check with AI" solves
 * every problem and flags answers that differ or problems that can't be
 * solved; "Make trap choices" writes A–E from the answer and the wrong answers
 * students most often reach.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { createClient } from '@/lib/supabase/client'
import { MathText } from '@/lib/mathtext'
import { CHOICES, NUMBER_TYPES, isValidNumber, type AnswerKind, type Choice, type NumberType } from '@/lib/quiz/core'
import { buildChoices, judge, type CheckResult, type Choices, type Solve } from '@/lib/quiz/aiCheck'
import { NUMBER_TYPE_LABEL, QuizProblem, QuizRequestError, quizFetch } from './shared'

export interface ProblemDraft {
  bankId: string
  title: string
  imageUrl: string | null
  answerKind: AnswerKind
  answer: string
  numberType: NumberType
  choices: Choices | null
  description?: string | null
  henryproblem?: unknown
}

type CheckState = { status: 'loading' } | { status: 'error'; code: string } | { status: 'done'; solves: Solve[] }

const EMPTY_CHOICES: Choices = { A: '', B: '', C: '', D: '', E: '' }

export function answerOk(p: ProblemDraft): boolean {
  if (p.answerKind === 'choice') {
    if (!(CHOICES as readonly string[]).includes(p.answer)) return false
    return !p.choices || CHOICES.every(c => p.choices![c].trim())
  }
  return !!p.answer && isValidNumber(p.answer, p.numberType)
}

const keyOf = (p: ProblemDraft) => ({ answerKind: p.answerKind, answer: p.answer, numberType: p.numberType, choices: p.choices })

/** Run at most n jobs at once. */
async function pool<T>(items: T[], n: number, run: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) await run(items[next++])
  }))
}

export function QuizPaper({ problems, setProblems, onAdd }: {
  problems: ProblemDraft[]
  setProblems: (update: (prev: ProblemDraft[]) => ProblemDraft[]) => void
  onAdd: () => void
}) {
  const { t } = useLanguage()
  const supabase = useMemo(() => createClient(), [])
  const [checks, setChecks] = useState<Record<string, CheckState>>({})
  const [running, setRunning] = useState(false)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const problemsRef = useRef(problems)
  problemsRef.current = problems

  // Problem wording for blocks added from the bank (the chooser only reads titles).
  const missing = problems.filter(p => p.henryproblem === undefined).map(p => p.bankId).join(',')
  useEffect(() => {
    const ids = missing ? missing.split(',') : []
    if (!ids.length) return
    supabase.from('challenge_bank').select('id, description, image_url, henryproblem').in('id', ids)
      .then(({ data }) => {
        const byId = new Map(((data || []) as any[]).map(r => [r.id, r]))
        setProblems(prev => prev.map(p => {
          const r = byId.get(p.bankId)
          return p.henryproblem === undefined
            ? { ...p, henryproblem: r?.henryproblem ?? null, description: r?.description ?? null, imageUrl: p.imageUrl ?? r?.image_url ?? null }
            : p
        }))
      })
  }, [missing, supabase, setProblems])

  function patch(i: number, change: Partial<ProblemDraft>) {
    setProblems(prev => prev.map((p, j) => (j === i ? { ...p, ...change } : p)))
  }
  function moveTo(from: number, to: number) {
    if (from === to || to < 0 || to >= problems.length) return
    setProblems(prev => {
      const next = [...prev]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })
  }

  async function checkOne(p: ProblemDraft, fresh = false) {
    setChecks(prev => ({ ...prev, [p.bankId]: { status: 'loading' } }))
    try {
      const res = await quizFetch<{ solves: Solve[] }>('/api/quiz/check', {
        method: 'POST', body: JSON.stringify({ bankId: p.bankId, ...keyOf(p), fresh }),
      })
      setChecks(prev => ({ ...prev, [p.bankId]: { status: 'done', solves: res.solves } }))
      return res.solves
    } catch (err) {
      const code = err instanceof QuizRequestError ? err.code : 'server'
      setChecks(prev => ({ ...prev, [p.bankId]: { status: 'error', code } }))
      return null
    }
  }

  async function checkAll() {
    setRunning(true)
    setNotice(null)
    await pool(problemsRef.current.filter(p => checks[p.bankId]?.status !== 'done'), 3, async p => { await checkOne(p) })
    setRunning(false)
  }

  /** The AI's result for a block, judged against the answer as it is now. */
  function resultFor(p: ProblemDraft): CheckResult | null {
    const c = checks[p.bankId]
    return c?.status === 'done' && c.solves.length ? judge(c.solves, keyOf(p)) : null
  }

  function applyAiAnswer(i: number) {
    const p = problems[i]
    const r = resultFor(p)
    if (!r) return
    if (p.answerKind === 'choice' && (CHOICES as readonly string[]).includes(r.aiAnswer)) patch(i, { answer: r.aiAnswer })
    else if (p.answerKind === 'number') patch(i, { answer: r.aiValue })
  }

  /** Fill every blank answer the AI is sure of (same answer twice, or a printed letter). */
  function fillBlanks() {
    let filled = 0
    const next = problemsRef.current.map(p => {
      if (p.answer) return p
      const r = resultFor(p)
      if (!r || r.verdict === 'unsolvable') return p
      if (p.answerKind === 'choice' && (CHOICES as readonly string[]).includes(r.aiAnswer) && (r.hasChoices || p.choices)) { filled++; return { ...p, answer: r.aiAnswer } }
      if (p.answerKind === 'number' && r.aiValue && isValidNumber(r.aiValue, p.numberType)) { filled++; return { ...p, answer: r.aiValue } }
      return p
    })
    setProblems(() => next)
    setNotice(t('quiz.ai.filled', { count: filled }))
  }

  async function makeTraps(i: number) {
    const p = problems[i]
    let r = resultFor(p)
    if (!r) {
      const solves = await checkOne(p)
      if (!solves) return
      r = judge(solves, keyOf(p))
    }
    if (r.hasChoices && !problemsRef.current[i].choices) { setNotice(t('quiz.ai.hasOwnChoices')); return }
    // The right value: the teacher's when it is a number answer, else what the AI reached.
    const current = problemsRef.current[i]
    const right = current.answerKind === 'number' && current.answer ? current.answer
      : current.choices && current.answer ? current.choices[current.answer as Choice] : r.aiValue
    const made = right ? buildChoices(right, r.traps.map(x => x.value), current.bankId) : null
    if (!made) { setNotice(t('quiz.ai.noTraps')); return }
    patch(i, { answerKind: 'choice', choices: made.choices, answer: made.answer })
  }

  const counts = useMemo(() => {
    const c = { agrees: 0, differs: 0, unsolvable: 0, unsure: 0 }
    for (const p of problems) { const r = resultFor(p); if (r) c[r.verdict]++ }
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problems, checks])
  const checked = counts.agrees + counts.differs + counts.unsolvable + counts.unsure
  const loading = Object.values(checks).filter(c => c.status === 'loading').length
  const blanks = problems.filter(p => !p.answer).length

  const input = 'rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none'

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-bold text-gray-900">{t('quiz.problemsTitle', { count: problems.length })}</h2>
        <span className="flex-1" />
        <button type="button" onClick={checkAll} disabled={running || !problems.length}
          className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60">
          {running ? t('quiz.ai.checking', { done: checked, total: problems.length }) : t('quiz.ai.checkAll')}
        </button>
        {blanks > 0 && checked > 0 && !running && (
          <button type="button" onClick={fillBlanks}
            className="rounded-lg border border-violet-300 px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50">
            {t('quiz.ai.fillBlanks', { count: blanks })}
          </button>
        )}
      </div>
      {(checked > 0 || loading > 0) && (
        <p className="mt-2 text-sm text-gray-600">
          {t('quiz.ai.summary', { agrees: counts.agrees, differs: counts.differs, unsolvable: counts.unsolvable, unsure: counts.unsure })}
        </p>
      )}
      {notice && <p role="status" className="mt-2 text-sm text-violet-700">{notice}</p>}
      <p className="mt-1 text-xs text-gray-500">{t('quiz.paper.dragHint')}</p>

      <ol className="mt-4 flex flex-col gap-4">
        {problems.map((p, i) => {
          const r = resultFor(p)
          const state = checks[p.bankId]
          const ok = answerOk(p)
          return (
            <li key={`${p.bankId}-${i}`}
              draggable
              onDragStart={e => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move' }}
              onDragOver={e => { if (dragFrom == null) return; e.preventDefault(); setDragOver(i) }}
              onDrop={e => { e.preventDefault(); if (dragFrom != null) moveTo(dragFrom, i); setDragFrom(null); setDragOver(null) }}
              onDragEnd={() => { setDragFrom(null); setDragOver(null) }}
              className={`rounded-2xl border-2 bg-white transition-shadow ${dragOver === i && dragFrom !== i ? 'border-violet-400 shadow-lg' : ok ? 'border-gray-200' : 'border-red-300'} ${dragFrom === i ? 'opacity-50' : ''}`}>
              {/* Header: handle, number, title, AI chip, order */}
              <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2">
                <span className="cursor-grab select-none px-1 text-lg text-gray-400" aria-hidden="true">⠿</span>
                <span className="w-7 text-lg font-black text-gray-900">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-700">{p.title}</span>
                <AiChip state={state} result={r} />
                <button type="button" onClick={() => moveTo(i, i - 1)} aria-label={t('quiz.moveUp')} className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100">↑</button>
                <button type="button" onClick={() => moveTo(i, i + 1)} aria-label={t('quiz.moveDown')} className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100">↓</button>
                <button type="button" onClick={() => setProblems(prev => prev.filter((_, j) => j !== i))} aria-label={t('quiz.remove')}
                  className="rounded px-2 py-1 text-gray-500 hover:bg-red-50 hover:text-red-600">✕</button>
              </div>

              {/* The problem as students see it */}
              <div className="px-4 pt-3">
                {p.henryproblem === undefined
                  ? <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
                  : <QuizProblem problem={{ title: p.title, description: p.description ?? null, imageUrl: p.imageUrl, henryproblem: p.henryproblem }} />}
              </div>

              {/* Answer */}
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="flex rounded-lg border border-gray-300 p-0.5 text-xs">
                  {(['choice', 'number'] as AnswerKind[]).map(kind => (
                    <button key={kind} type="button" onClick={() => patch(i, { answerKind: kind, answer: '', choices: kind === 'number' ? null : p.choices })}
                      className={`rounded-md px-2 py-1 font-semibold ${p.answerKind === kind ? 'bg-gray-900 text-white' : 'text-gray-600'}`}>
                      {kind === 'choice' ? t('quiz.answerChoice') : t('quiz.answerNumber')}
                    </button>
                  ))}
                </div>
                {p.answerKind === 'choice' && !p.choices && (
                  <div className="flex gap-1">
                    {CHOICES.map(c => (
                      <button key={c} type="button" onClick={() => patch(i, { answer: c })} aria-pressed={p.answer === c}
                        className={`h-8 w-8 rounded-lg border text-sm font-bold ${p.answer === c ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 text-gray-700'}`}>
                        {c}
                      </button>
                    ))}
                  </div>
                )}
                {p.answerKind === 'number' && (
                  <div className="flex gap-1">
                    <input value={p.answer} onChange={e => patch(i, { answer: e.target.value })} aria-label={t('quiz.answerNumber')}
                      className={`w-24 ${input} ${p.answer && !isValidNumber(p.answer, p.numberType) ? 'border-red-400' : ''}`} />
                    <select value={p.numberType} onChange={e => patch(i, { numberType: e.target.value as NumberType })} className={input}>
                      {NUMBER_TYPES.map(nt => <option key={nt} value={nt}>{t(NUMBER_TYPE_LABEL[nt])}</option>)}
                    </select>
                  </div>
                )}
                <span className="flex-1" />
                {p.answerKind === 'choice' && !p.choices && (
                  <button type="button" onClick={() => patch(i, { choices: { ...EMPTY_CHOICES } })}
                    className="text-sm font-semibold text-gray-600 hover:text-gray-900">{t('quiz.paper.writeChoices')}</button>
                )}
                <button type="button" onClick={() => makeTraps(i)} disabled={state?.status === 'loading'}
                  className="rounded-lg border border-violet-300 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-60">
                  {t('quiz.ai.makeTraps')}
                </button>
                <button type="button" onClick={() => checkOne(p, state?.status === 'done')} disabled={state?.status === 'loading'}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                  {state?.status === 'done' ? t('quiz.ai.checkAgain') : t('quiz.ai.check')}
                </button>
              </div>

              {/* Written A–E choices, editable; the radio marks the right one */}
              {p.answerKind === 'choice' && p.choices && (
                <div className="grid gap-2 px-4 pb-3 sm:grid-cols-2">
                  {CHOICES.map(c => (
                    <label key={c} className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${p.answer === c ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200'}`}>
                      <input type="radio" name={`right-${p.bankId}-${i}`} checked={p.answer === c} onChange={() => patch(i, { answer: c })}
                        aria-label={t('quiz.paper.markRight', { letter: c })} />
                      <span className="w-5 font-bold text-gray-800">{c}</span>
                      <input value={p.choices![c]} onChange={e => patch(i, { choices: { ...p.choices!, [c]: e.target.value } })}
                        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm focus:border-gray-300 focus:bg-white focus:outline-none" />
                      {p.choices![c] && /[\\^_]/.test(p.choices![c]) && <MathText text={`$${p.choices![c]}$`} className="shrink-0 text-sm text-gray-700" />}
                      {r?.traps.find(x => x.value === p.choices![c]) && (
                        <span className="shrink-0 text-[11px] text-violet-600" title={r.traps.find(x => x.value === p.choices![c])!.mistake}>
                          {t('quiz.ai.trap')}
                        </span>
                      )}
                    </label>
                  ))}
                  <button type="button" onClick={() => patch(i, { choices: null })}
                    className="justify-self-start text-xs font-semibold text-gray-500 hover:text-red-600">{t('quiz.paper.removeChoices')}</button>
                </div>
              )}

              {/* What the AI found */}
              {state?.status === 'error' && (
                <p className="mx-4 mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{t(errorKey(state.code))}</p>
              )}
              {r && <AiFinding result={r} answerKind={p.answerKind} onUse={() => applyAiAnswer(i)} />}
            </li>
          )
        })}
      </ol>
      <button type="button" onClick={onAdd}
        className="mt-4 rounded-lg border border-dashed border-gray-400 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
        + {t('quiz.addProblems')}
      </button>
    </section>
  )
}

function errorKey(code: string): TranslationKey {
  if (code === 'aiOff') return 'quiz.ai.errOff'
  if (code === 'noProblemText') return 'quiz.ai.errNoText'
  return 'quiz.ai.errGeneric'
}

function AiChip({ state, result }: { state: CheckState | undefined; result: CheckResult | null }) {
  const { t } = useLanguage()
  if (state?.status === 'loading') return <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">{t('quiz.ai.chipChecking')}</span>
  if (!result) return null
  const style: Record<CheckResult['verdict'], string> = {
    agrees: 'bg-emerald-50 text-emerald-700',
    differs: 'bg-red-50 text-red-700',
    unsolvable: 'bg-amber-50 text-amber-800',
    unsure: 'bg-gray-100 text-gray-700',
  }
  const label: Record<CheckResult['verdict'], TranslationKey> = {
    agrees: 'quiz.ai.chipAgrees', differs: 'quiz.ai.chipDiffers', unsolvable: 'quiz.ai.chipUnsolvable', unsure: 'quiz.ai.chipUnsure',
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style[result.verdict]}`}>{t(label[result.verdict])}</span>
}

function AiFinding({ result, answerKind, onUse }: { result: CheckResult; answerKind: AnswerKind; onUse: () => void }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(result.verdict !== 'agrees')
  const usable = answerKind === 'number' ? !!result.aiValue : (CHOICES as readonly string[]).includes(result.aiAnswer)
  const tone = result.verdict === 'differs' ? 'border-red-200 bg-red-50/50'
    : result.verdict === 'unsolvable' ? 'border-amber-200 bg-amber-50/50' : 'border-gray-200 bg-gray-50'
  return (
    <div className={`mx-4 mb-3 rounded-xl border px-3 py-2 text-sm ${tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-gray-900">
          {t(result.sameTwice ? 'quiz.ai.gotTwice' : 'quiz.ai.got')}
        </span>
        <MathText text={result.aiAnswer === result.aiValue ? `$${result.aiValue}$` : `${result.aiAnswer} ($${result.aiValue}$)`} className="font-semibold text-gray-900" />
        {result.verdict !== 'agrees' && usable && (
          <button type="button" onClick={onUse} className="rounded-md bg-gray-900 px-2 py-0.5 text-xs font-semibold text-white">{t('quiz.ai.useAnswer')}</button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={() => setOpen(o => !o)} className="text-xs font-semibold text-gray-600 hover:text-gray-900">
          {open ? t('quiz.ai.hideSolution') : t('quiz.ai.showSolution')}
        </button>
      </div>
      {result.concern && <p className="mt-1 text-amber-800">⚠ <MathText text={result.concern} /></p>}
      {open && result.solution && <MathText text={result.solution} className="mt-2 block whitespace-pre-line text-gray-700" />}
    </div>
  )
}
