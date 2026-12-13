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
import type { QuizTemplate, TeacherQuizDetail } from '@/lib/quiz/server'
import { ANY_TIME_CLOSES, isAnyTime } from '@/lib/quiz/core'
import { QuizRequestError, quizFetch } from './shared'
import { QuizPaper, answerOk, type ProblemDraft } from './QuizPaper'
import { QuizReview } from './QuizReview'

interface ClassDraft { classId: string; opensAt: string; closesAt: string; anyTime: boolean }
interface BankRow { id: string; title: string; description: string | null; image_url: string | null }

const ERRORS: Record<string, TranslationKey> = {
  noTitle: 'quiz.errNoTitle',
  noProblems: 'quiz.errNoProblems',
  missingAnswer: 'quiz.errMissingAnswer',
  badChoices: 'quiz.errBadChoices',
  needsChoicesSql: 'quiz.errNeedsChoicesSql',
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
    choices: p.choices ?? null,
    description: p.description,
    henryproblem: p.henryproblem,
  })).filter(p => p.bankId))
  const [windows, setWindows] = useState<ClassDraft[]>(() => (detail?.classes || []).map(c => ({
    classId: c.classId, opensAt: toLocalInput(c.opensAt), closesAt: toLocalInput(c.closesAt), anyTime: isAnyTime(c.closesAt),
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
        choices: p.answerKind === 'choice' ? p.choices : null,
      })),
      classes: windows.filter(w => w.classId).map(w => ({
        classId: w.classId, opensAt: fromLocalInput(w.opensAt),
        closesAt: w.anyTime ? ANY_TIME_CLOSES : fromLocalInput(w.closesAt),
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

      {/* ── Problems: the quiz paper ── */}
      {template && template.problemCount !== problems.length && (
        <p className="-mb-3 text-xs text-gray-500">{t('quiz.countHint', { count: template.problemCount })}</p>
      )}
      <QuizPaper problems={problems} setProblems={setProblems} onAdd={() => setPicking(true)} />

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
              <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-gray-700">
                <input type="checkbox" checked={w.anyTime}
                  onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? {
                    ...x, anyTime: e.target.checked,
                    // Back to a dated window: start from today's default rather than 2099.
                    ...(!e.target.checked && isAnyTime(fromLocalInput(x.closesAt)) ? { closesAt: defaultWindow().closesAt } : {}),
                  } : x)))} />
                {t('quiz.anyTime')}
              </label>
              <label className="text-xs font-semibold text-gray-600">
                {w.anyTime ? t('quiz.fieldOpensFrom') : t('quiz.fieldOpens')}
                <input type="datetime-local" value={w.opensAt} className={`mt-1 block ${input}`}
                  onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? { ...x, opensAt: e.target.value } : x)))} />
              </label>
              {!w.anyTime && (
                <label className="text-xs font-semibold text-gray-600">
                  {t('quiz.fieldCloses')}
                  <input type="datetime-local" value={w.closesAt} className={`mt-1 block ${input}`}
                    onChange={e => setWindows(prev => prev.map((x, j) => (j === i ? { ...x, closesAt: e.target.value } : x)))} />
                </label>
              )}
              <button type="button" onClick={() => setWindows(prev => prev.filter((_, j) => j !== i))}
                className="pb-2 text-sm text-gray-500 hover:text-red-600">{t('quiz.remove')}</button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setWindows(prev => [...prev, { classId: '', ...defaultWindow(), anyTime: false }])}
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
    answerKind: template?.answerKind ?? 'choice', answer: '', numberType: template?.numberType ?? 'integer', choices: null,
  }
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
