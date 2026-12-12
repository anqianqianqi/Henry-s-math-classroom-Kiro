'use client'

/**
 * Building or changing a quiz on the site: title, template, time and scoring,
 * the problems in order with their answers, and the classes with their open
 * window. Problem Studio sends the same thing through /api/studio/quizzes.
 *
 * Saving after students have handed in marks everyone again, so fixing a
 * wrong answer here fixes every score.
 */

import { useEffect, useMemo, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { createClient } from '@/lib/supabase/client'
import { CHOICES, NUMBER_TYPES, isValidNumber, type AnswerKind, type NumberType } from '@/lib/quiz/core'
import type { QuizTemplate, TeacherQuizDetail } from '@/lib/quiz/server'
import { NUMBER_TYPE_LABEL, QuizRequestError, quizFetch } from './shared'
import { QuizReview } from './QuizReview'

interface ProblemDraft {
  bankId: string
  title: string
  imageUrl: string | null
  answerKind: AnswerKind
  answer: string
  numberType: NumberType
}
interface ClassDraft { classId: string; opensAt: string; closesAt: string }
interface BankRow { id: string; title: string; description: string | null; image_url: string | null }

const ERRORS: Record<string, TranslationKey> = {
  noTitle: 'quiz.errNoTitle',
  noProblems: 'quiz.errNoProblems',
  missingAnswer: 'quiz.errMissingAnswer',
  badWindow: 'quiz.errBadWindow',
  badMinutes: 'quiz.errBadMinutes',
}

/** ISO to the value a datetime-local input wants, in this device's time zone. */
function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : '')

function defaultWindow(): { opensAt: string; closesAt: string } {
  const open = new Date()
  open.setSeconds(0, 0)
  const close = new Date(open)
  close.setDate(close.getDate() + 2)
  close.setHours(21, 0, 0, 0)
  return { opensAt: toLocalInput(open.toISOString()), closesAt: toLocalInput(close.toISOString()) }
}

export function QuizSetup({ detail, onSaved }: { detail: TeacherQuizDetail | null; onSaved: (id: string) => void }) {
  const { t } = useLanguage()
  const [templates, setTemplates] = useState<QuizTemplate[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [title, setTitle] = useState(detail?.quiz.title ?? '')
  const [templateId, setTemplateId] = useState<string | null>(detail?.quiz.templateId ?? null)
  const [minutes, setMinutes] = useState(detail?.quiz.minutes ?? 40)
  const [scoring, setScoring] = useState(detail?.quiz.scoring ?? { right: 1, blank: 0, wrong: 0 })
  const [problems, setProblems] = useState<ProblemDraft[]>(() => (detail?.problems || []).map(p => ({
    bankId: p.bankId || '',
    title: p.title,
    imageUrl: p.imageUrl,
    answerKind: p.answerKind,
    answer: p.answer,
    numberType: p.numberType || 'integer',
  })).filter(p => p.bankId))
  const [windows, setWindows] = useState<ClassDraft[]>(() => (detail?.classes || []).map(c => ({
    classId: c.classId, opensAt: toLocalInput(c.opensAt), closesAt: toLocalInput(c.closesAt),
  })))
  const [picking, setPicking] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    quizFetch<{ templates: QuizTemplate[]; classes: { id: string; name: string }[] }>('/api/quiz/options')
      .then(r => {
        setTemplates(r.templates)
        setClasses(r.classes)
        if (!detail && r.templates[0]) applyTemplate(r.templates[0])
      })
      .catch(() => setMessage({ ok: false, text: t('quiz.setupNeeded') }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const template = templates.find(x => x.id === templateId) || null

  function applyTemplate(tpl: QuizTemplate) {
    setTemplateId(tpl.id)
    setMinutes(tpl.minutes)
    setScoring(tpl.scoring)
  }

  function patchProblem(i: number, patch: Partial<ProblemDraft>) {
    setProblems(prev => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  }
  function move(i: number, d: -1 | 1) {
    setProblems(prev => {
      const next = [...prev]
      const j = i + d
      if (j < 0 || j >= next.length) return prev
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  async function save() {
    setSaving(true)
    setMessage(null)
    const body = {
      title,
      templateId,
      minutes,
      scoring,
      badge: template?.badge,
      accent: template?.accent,
      problems: problems.map(p => ({
        bankId: p.bankId, answerKind: p.answerKind, answer: p.answer,
        numberType: p.answerKind === 'number' ? p.numberType : null,
      })),
      classes: windows.filter(w => w.classId).map(w => ({
        classId: w.classId, opensAt: fromLocalInput(w.opensAt), closesAt: fromLocalInput(w.closesAt),
      })),
    }
    try {
      const url = detail ? `/api/quiz/${detail.quiz.id}` : '/api/quiz'
      const res = await quizFetch<{ id: string }>(url, { method: 'POST', body: JSON.stringify(body) })
      setMessage({ ok: true, text: t('quiz.savedOk') })
      onSaved(res.id)
    } catch (err) {
      const code = err instanceof QuizRequestError ? err.code : ''
      setMessage({ ok: false, text: t(ERRORS[code] || 'quiz.errGeneric') })
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!detail || !window.confirm(t('quiz.confirmDelete'))) return
    await quizFetch(`/api/quiz/${detail.quiz.id}`, { method: 'DELETE' })
    window.location.href = '/quiz'
  }

  const missing = problems.filter(p => !answerOk(p)).length
  const input = 'rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none'

  return (
    <div className="flex flex-col gap-5">
      {/* ── Title, template, time, scoring ── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldTitle')}
            <input value={title} onChange={e => setTitle(e.target.value)} className={`mt-1 w-full ${input}`} />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldTemplate')}
            <select value={templateId ?? ''} className={`mt-1 w-full ${input}`}
              onChange={e => { const tpl = templates.find(x => x.id === e.target.value); if (tpl) applyTemplate(tpl) }}>
              {!templateId && <option value="">—</option>}
              {templates.map(tpl => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldMinutes')}
            <input type="number" min={1} max={600} value={minutes} onChange={e => setMinutes(Number(e.target.value))} className={`mt-1 w-full ${input}`} />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldRight')}
            <input type="number" step="0.5" value={scoring.right} onChange={e => setScoring({ ...scoring, right: Number(e.target.value) })} className={`mt-1 w-full ${input}`} />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldBlank')}
            <input type="number" step="0.5" value={scoring.blank} onChange={e => setScoring({ ...scoring, blank: Number(e.target.value) })} className={`mt-1 w-full ${input}`} />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            {t('quiz.fieldWrong')}
            <input type="number" step="0.5" value={scoring.wrong} onChange={e => setScoring({ ...scoring, wrong: Number(e.target.value) })} className={`mt-1 w-full ${input}`} />
          </label>
        </div>
      </section>

      {/* ── Problems ── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-bold text-gray-900">{t('quiz.problemsTitle', { count: problems.length })}</h2>
          {template && template.problemCount !== problems.length && (
            <span className="text-xs text-gray-500">{t('quiz.countHint', { count: template.problemCount })}</span>
          )}
        </div>
        <ol className="mt-3 flex flex-col gap-2">
          {problems.map((p, i) => (
            <li key={`${p.bankId}-${i}`}
              className={`flex flex-wrap items-center gap-3 rounded-xl border p-2.5 ${answerOk(p) ? 'border-gray-200' : 'border-red-300 bg-red-50/40'}`}>
              <span className="w-6 text-center text-sm font-bold text-gray-500">{i + 1}</span>
              {p.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={p.imageUrl} alt="" className="h-10 w-14 shrink-0 rounded border border-gray-200 object-cover" />
                : <span className="h-10 w-14 shrink-0 rounded bg-gray-100" />}
              <span className="min-w-[8rem] flex-1 truncate text-sm font-semibold text-gray-900">{p.title}</span>

              <div className="flex rounded-lg border border-gray-300 p-0.5 text-xs">
                {(['choice', 'number'] as AnswerKind[]).map(kind => (
                  <button key={kind} type="button" onClick={() => patchProblem(i, { answerKind: kind, answer: '' })}
                    className={`rounded-md px-2 py-1 font-semibold ${p.answerKind === kind ? 'bg-gray-900 text-white' : 'text-gray-600'}`}>
                    {kind === 'choice' ? t('quiz.answerChoice') : t('quiz.answerNumber')}
                  </button>
                ))}
              </div>
              {p.answerKind === 'choice' ? (
                <div className="flex gap-1">
                  {CHOICES.map(c => (
                    <button key={c} type="button" onClick={() => patchProblem(i, { answer: c })} aria-pressed={p.answer === c}
                      className={`h-8 w-8 rounded-lg border text-sm font-bold ${p.answer === c ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 text-gray-700'}`}>
                      {c}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex gap-1">
                  <input value={p.answer} onChange={e => patchProblem(i, { answer: e.target.value })} aria-label={t('quiz.answerNumber')}
                    className={`w-24 ${input} ${p.answer && !isValidNumber(p.answer, p.numberType) ? 'border-red-400' : ''}`} />
                  <select value={p.numberType} onChange={e => patchProblem(i, { numberType: e.target.value as NumberType })} className={input}>
                    {NUMBER_TYPES.map(nt => <option key={nt} value={nt}>{t(NUMBER_TYPE_LABEL[nt])}</option>)}
                  </select>
                </div>
              )}
              <div className="ml-auto flex gap-1">
                <button type="button" onClick={() => move(i, -1)} aria-label={t('quiz.moveUp')} className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100">↑</button>
                <button type="button" onClick={() => move(i, 1)} aria-label={t('quiz.moveDown')} className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100">↓</button>
                <button type="button" onClick={() => setProblems(prev => prev.filter((_, j) => j !== i))} aria-label={t('quiz.remove')}
                  className="rounded px-2 py-1 text-gray-500 hover:bg-red-50 hover:text-red-600">✕</button>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => setPicking(true)}
          className="mt-3 rounded-lg border border-dashed border-gray-400 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          + {t('quiz.addProblems')}
        </button>
      </section>

      {/* ── Classes ── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="font-bold text-gray-900">{t('quiz.fieldClasses')}</h2>
        <div className="mt-3 flex flex-col gap-3">
          {windows.map((w, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3">
              <label className="text-sm font-semibold text-gray-700">
                <span className="sr-only">{t('quiz.pickClass')}</span>
                <select value={w.classId} className={`w-48 ${input}`}
                  onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? { ...x, classId: e.target.value } : x)))}>
                  <option value="">{t('quiz.pickClass')}</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-gray-600">
                {t('quiz.fieldOpens')}
                <input type="datetime-local" value={w.opensAt} className={`mt-1 block ${input}`}
                  onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? { ...x, opensAt: e.target.value } : x)))} />
              </label>
              <label className="text-xs font-semibold text-gray-600">
                {t('quiz.fieldCloses')}
                <input type="datetime-local" value={w.closesAt} className={`mt-1 block ${input}`}
                  onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? { ...x, closesAt: e.target.value } : x)))} />
              </label>
              <button type="button" onClick={() => setWindows(prev => prev.filter((_, j) => j !== i))}
                className="pb-2 text-sm text-gray-500 hover:text-red-600">{t('quiz.remove')}</button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setWindows(prev => [...prev, { classId: '', ...defaultWindow() }])}
          className="mt-3 rounded-lg border border-dashed border-gray-400 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          + {t('quiz.addClass')}
        </button>
      </section>

      {/* ── Save ── */}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={saving}
          className="rounded-xl bg-primary-600 px-6 py-2.5 font-bold text-white hover:bg-primary-700 disabled:opacity-60">
          {saving ? t('quiz.saving') : t('quiz.save')}
        </button>
        <button type="button" onClick={() => setReviewing(true)} disabled={!problems.length} title={t('quiz.reviewHint')}
          className="rounded-xl border border-gray-300 px-5 py-2.5 font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50">
          {t('quiz.review')}
        </button>
        {missing > 0 && <span className="text-sm text-red-600">{t('quiz.errMissingAnswer')}</span>}
        {message && <span role="status" className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</span>}
        {detail && (
          <button type="button" onClick={remove} className="ml-auto text-sm font-semibold text-red-600 hover:text-red-700">
            {t('quiz.deleteQuiz')}
          </button>
        )}
      </div>

      {reviewing && (
        <QuizReview
          problems={problems}
          template={template}
          onClose={() => setReviewing(false)}
          onReorder={ids => setProblems(prev => {
            const rest = [...prev]
            const next = ids.map(id => rest.splice(rest.findIndex(p => p.bankId === id), 1)[0]).filter(Boolean)
            return [...next, ...rest]
          })}
          onAdd={row => setProblems(prev => [...prev, newDraft(row, template)])}
          onSwap={(i, row) => setProblems(prev => prev.map((p, j) => (j === i ? newDraft(row, template) : p)))}
        />
      )}

      {picking && (
        <BankChooser
          chosen={new Set(problems.map(p => p.bankId))}
          onAdd={row => setProblems(prev => [...prev, newDraft(row, template)])}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

function newDraft(row: { id: string; title: string; image_url?: string | null }, template: QuizTemplate | null): ProblemDraft {
  return {
    bankId: row.id, title: row.title, imageUrl: row.image_url ?? null,
    answerKind: template?.answerKind ?? 'choice', answer: '', numberType: template?.numberType ?? 'integer',
  }
}

function answerOk(p: ProblemDraft): boolean {
  if (p.answerKind === 'choice') return (CHOICES as readonly string[]).includes(p.answer)
  return !!p.answer && isValidNumber(p.answer, p.numberType)
}

/** The bank, searchable, with Add per problem. */
function BankChooser({ chosen, onAdd, onClose }: {
  chosen: Set<string>
  onAdd: (row: BankRow) => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const supabase = useMemo(() => createClient(), [])
  const [rows, setRows] = useState<BankRow[] | null>(null)
  const [query, setQuery] = useState('')
  const [added, setAdded] = useState<Set<string>>(new Set())

  useEffect(() => {
    supabase.from('challenge_bank').select('id, title, description, image_url')
      .order('updated_at', { ascending: false }).limit(1000)
      .then(({ data }) => setRows((data || []) as BankRow[]))
  }, [supabase])

  const q = query.trim().toLowerCase()
  const shown = (rows || []).filter(r => !q || r.title.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q)).slice(0, 200)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('quiz.searchBank')}
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none" />
          <button type="button" onClick={onClose} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">{t('quiz.done')}</button>
        </div>
        <ul className="mt-3 max-h-[60vh] divide-y divide-gray-100 overflow-y-auto">
          {rows == null && <li className="py-6 text-center text-gray-400">…</li>}
          {shown.map(r => {
            const isIn = chosen.has(r.id) || added.has(r.id)
            return (
              <li key={r.id} className="flex items-center gap-3 py-2">
                {r.image_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={r.image_url} alt="" className="h-10 w-14 shrink-0 rounded border border-gray-200 object-cover" />
                  : <span className="h-10 w-14 shrink-0 rounded bg-gray-100" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-900">{r.title}</span>
                  {r.description && <span className="block truncate text-xs text-gray-500">{r.description}</span>}
                </span>
                <button type="button" disabled={isIn}
                  onClick={() => { onAdd(r); setAdded(prev => new Set(prev).add(r.id)) }}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${isIn ? 'bg-gray-100 text-gray-400' : 'bg-primary-600 text-white hover:bg-primary-700'}`}>
                  {isIn ? t('quiz.added') : t('quiz.add')}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
