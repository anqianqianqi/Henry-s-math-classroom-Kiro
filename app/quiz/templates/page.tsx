'use client'

export const dynamic = 'force-dynamic'

/**
 * /quiz/templates — quiz templates: the look, time, scoring and answer type a
 * quiz starts from. Built-in ones can be copied and changed. A quiz keeps its
 * own copy, so editing a template never changes a quiz already given.
 */

import { useEffect, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { ACCENTS, NUMBER_TYPES, type AnswerKind, type NumberType } from '@/lib/quiz/core'
import type { QuizTemplate } from '@/lib/quiz/server'
import { ACCENT_LABEL, NUMBER_TYPE_LABEL, accentOf, num, quizFetch } from '@/components/quiz/shared'

type Draft = Omit<QuizTemplate, 'id' | 'isBuiltin'> & { id?: string }

export default function QuizTemplatesPage() {
  const { t } = useLanguage()
  const [templates, setTemplates] = useState<QuizTemplate[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [draft, setDraft] = useState<Draft | null>(null)

  useEffect(() => {
    setFailed(false)
    quizFetch<{ templates: QuizTemplate[] }>('/api/quiz/templates').then(r => setTemplates(r.templates)).catch(() => setFailed(true))
  }, [nonce])

  if (failed) return <PageError onRetry={() => setNonce(n => n + 1)} />
  if (!templates) return <PageSkeleton variant="reading" />

  async function save() {
    if (!draft) return
    await quizFetch('/api/quiz/templates', { method: 'POST', body: JSON.stringify(draft) })
    setDraft(null)
    setNonce(n => n + 1)
  }
  async function remove(id: string) {
    await quizFetch(`/api/quiz/templates?id=${id}`, { method: 'DELETE' })
    setNonce(n => n + 1)
  }

  const blank: Draft = {
    name: '', badge: '', accent: 'blue', problemCount: 25, minutes: 40,
    scoring: { right: 1, blank: 0, wrong: 0 }, answerKind: 'choice', numberType: null,
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <PageHeader
        breadcrumbs={[{ label: t('quiz.title'), href: '/quiz' }, { label: t('quiz.templatesTitle') }]}
        maxWidth="max-w-4xl"
        actions={
          <button type="button" onClick={() => setDraft(blank)}
            className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700">
            {t('quiz.newTemplate')}
          </button>
        }
      />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <p className="mb-4 text-sm text-gray-600">{t('quiz.templatesHint')}</p>
        <ul className="flex flex-col gap-3">
          {templates.map(tpl => {
            const a = accentOf(tpl.accent)
            return (
              <li key={tpl.id} className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4">
                <span className={`rounded-lg ${a.band} px-2.5 py-1 text-xs font-bold text-white`}>{tpl.badge || tpl.name}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-900">
                    {tpl.name}
                    {tpl.isBuiltin && <span className="ml-2 text-xs font-normal text-gray-500">{t('quiz.builtin')}</span>}
                  </p>
                  <p className="text-sm text-gray-500">
                    {t('quiz.templateSummary', {
                      count: tpl.problemCount, minutes: tpl.minutes,
                      right: num(tpl.scoring.right), blank: num(tpl.scoring.blank), wrong: num(tpl.scoring.wrong),
                    })}
                    {' · '}
                    {tpl.answerKind === 'choice' ? t('quiz.answerChoice') : t(NUMBER_TYPE_LABEL[tpl.numberType || 'integer'])}
                  </p>
                </div>
                <button type="button" onClick={() => setDraft({ ...tpl, id: undefined, name: t('quiz.copyName', { name: tpl.name }) })}
                  className="text-sm font-semibold text-gray-600 hover:text-gray-900">{t('quiz.copy')}</button>
                {!tpl.isBuiltin && (
                  <>
                    <button type="button" onClick={() => setDraft(tpl)} className="text-sm font-semibold text-gray-600 hover:text-gray-900">{t('quiz.edit')}</button>
                    <button type="button" onClick={() => remove(tpl.id)} className="text-sm font-semibold text-red-600 hover:text-red-700">{t('quiz.delete')}</button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </main>

      {draft && <TemplateForm draft={draft} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} />}
    </div>
  )
}

function TemplateForm({ draft, onChange, onSave, onCancel }: {
  draft: Draft
  onChange: (d: Draft) => void
  onSave: () => void
  onCancel: () => void
}) {
  const { t } = useLanguage()
  const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-500 focus:outline-none'
  const label = 'block text-sm font-semibold text-gray-700'
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="grid grid-cols-2 gap-4">
          <label className={`${label} col-span-2`}>{t('quiz.templateName')}
            <input value={draft.name} onChange={e => set({ name: e.target.value })} className={input} />
          </label>
          <label className={label}>{t('quiz.templateBadge')}
            <input value={draft.badge} onChange={e => set({ badge: e.target.value })} className={input} />
          </label>
          <label className={label}>{t('quiz.templateAccent')}
            <select value={draft.accent} onChange={e => set({ accent: e.target.value })} className={input}>
              {ACCENTS.map(c => <option key={c} value={c}>{t(ACCENT_LABEL[c])}</option>)}
            </select>
          </label>
          <label className={label}>{t('quiz.templateCount')}
            <input type="number" min={1} max={100} value={draft.problemCount} onChange={e => set({ problemCount: Number(e.target.value) })} className={input} />
          </label>
          <label className={label}>{t('quiz.fieldMinutes')}
            <input type="number" min={1} max={600} value={draft.minutes} onChange={e => set({ minutes: Number(e.target.value) })} className={input} />
          </label>
          <label className={label}>{t('quiz.fieldRight')}
            <input type="number" step="0.5" value={draft.scoring.right} onChange={e => set({ scoring: { ...draft.scoring, right: Number(e.target.value) } })} className={input} />
          </label>
          <label className={label}>{t('quiz.fieldBlank')}
            <input type="number" step="0.5" value={draft.scoring.blank} onChange={e => set({ scoring: { ...draft.scoring, blank: Number(e.target.value) } })} className={input} />
          </label>
          <label className={label}>{t('quiz.fieldWrong')}
            <input type="number" step="0.5" value={draft.scoring.wrong} onChange={e => set({ scoring: { ...draft.scoring, wrong: Number(e.target.value) } })} className={input} />
          </label>
          <label className={label}>{t('quiz.templateAnswer')}
            <select value={draft.answerKind === 'choice' ? 'choice' : draft.numberType || 'integer'} className={input}
              onChange={e => e.target.value === 'choice'
                ? set({ answerKind: 'choice' as AnswerKind, numberType: null })
                : set({ answerKind: 'number' as AnswerKind, numberType: e.target.value as NumberType })}>
              <option value="choice">{t('quiz.answerChoice')}</option>
              {NUMBER_TYPES.map(nt => <option key={nt} value={nt}>{t(NUMBER_TYPE_LABEL[nt])}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700">{t('quiz.cancel')}</button>
          <button type="button" onClick={onSave} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">{t('quiz.saveTemplate')}</button>
        </div>
      </div>
    </div>
  )
}
