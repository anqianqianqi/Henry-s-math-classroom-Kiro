'use client'

/**
 * The one screen for picking a bank problem and publishing it to a class on a
 * date. Used by the week grid on /challenges; anything else that assigns from
 * the bank should open this rather than grow its own list.
 *
 * Fast by construction: the list loads titles, tags and the small picture only
 * (no .henryproblem snapshots), and the full worksheet loads for the one
 * problem clicked. "Used on" dates come from one query over this class's
 * assignments, so repeats are obvious before anything is published.
 */

import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { HenryProblemSheet } from '@/components/HenryProblemSheet'
import { readStoredHenryProblem } from '@/lib/henryproblem'
import { bankUsedForClass, loadBankSnapshot, publishBankProblem } from '@/lib/challenges/publish'

export interface BankPickerTarget {
  classId: string
  className: string
  /** YYYY-MM-DD */
  date: string
}

export interface BankItem {
  id: string
  title: string
  description: string
  tag_ids: string[]
  image_url: string | null
  /** Snapshot name when the problem came from Problem Studio. */
  source: string | null
  /** Loaded on demand for the preview; undefined until then. */
  henryproblem?: unknown
}

interface Props {
  supabase: SupabaseClient<any, any, any>
  target: BankPickerTarget
  onClose: () => void
  /** Called after a successful publish with the new challenge's id. */
  onPublished: (item: BankItem, challengeId: string) => void
  onImageClick?: (url: string) => void
}

/** Every date each bank problem was given to this class, newest first. */
export function usedDatesByBank(rows: Array<{ daily_challenges: any }>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const row of rows) {
    const dc = Array.isArray(row.daily_challenges) ? row.daily_challenges[0] : row.daily_challenges
    if (!dc?.source_bank_id || dc.is_hidden) continue
    const list = out.get(dc.source_bank_id) || []
    if (!list.includes(dc.challenge_date)) list.push(dc.challenge_date)
    out.set(dc.source_bank_id, list)
  }
  for (const list of Array.from(out.values())) list.sort((a, b) => b.localeCompare(a))
  return out
}

/** Does the item match the search box: title, description or a tag name. */
export function matchesSearch(item: BankItem, query: string, tagNames: Record<string, string>): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return item.title.toLowerCase().includes(q)
    || (item.description || '').toLowerCase().includes(q)
    || item.tag_ids.some(id => (tagNames[id] || '').toLowerCase().includes(q))
}

export function BankPicker({ supabase, target, onClose, onPublished, onImageClick }: Props) {
  const { t, language } = useLanguage()
  const [items, setItems] = useState<BankItem[]>([])
  const [tagNames, setTagNames] = useState<Record<string, string>>({})
  const [usedIds, setUsedIds] = useState<Set<string>>(new Set())
  const [usedDates, setUsedDates] = useState<Map<string, string[]>>(new Map())
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [search, setSearch] = useState('')
  const [showUsed, setShowUsed] = useState(false)
  const [selected, setSelected] = useState<BankItem | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const locale = language === 'zh' ? 'zh-CN' : 'en-US'
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale, { month: 'short', day: 'numeric' })

  async function load() {
    setState('loading')
    try {
      const [bank, tags, used, history] = await Promise.all([
        supabase
          .from('challenge_bank')
          .select('id, title, description, tag_ids, image_url, source:henryproblem->>source_basename')
          .order('created_at', { ascending: false }),
        supabase.from('challenge_tags').select('id, challenge_tag_names(language, name)'),
        bankUsedForClass(supabase, target.classId),
        supabase
          .from('challenge_assignments')
          .select('daily_challenges:challenge_id(challenge_date, source_bank_id, is_hidden)')
          .eq('class_id', target.classId),
      ])
      if (bank.error) throw bank.error
      setItems(((bank.data as any[]) || []).map(r => ({
        id: r.id, title: r.title || '', description: r.description || '', tag_ids: r.tag_ids || [],
        image_url: r.image_url ?? null, source: r.source ?? null,
      })))
      const names: Record<string, string> = {}
      for (const tag of (tags.data as any[]) || []) {
        const all = tag.challenge_tag_names || []
        names[tag.id] = all.find((n: any) => n.language === language)?.name || all.find((n: any) => n.language === 'en')?.name || all[0]?.name || ''
      }
      setTagNames(names)
      setUsedIds(used)
      setUsedDates(usedDatesByBank(((history.data as any[]) || [])))
      setState('ready')
    } catch (err) {
      console.error('[BankPicker]', err)
      setState('error')
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.classId])

  const visible = useMemo(
    () => items.filter(item => matchesSearch(item, search, tagNames) && (showUsed || !usedIds.has(item.id))),
    [items, search, tagNames, showUsed, usedIds],
  )
  const hiddenUsed = useMemo(() => items.filter(item => usedIds.has(item.id)).length, [items, usedIds])

  async function select(item: BankItem) {
    setSelected(item)
    setPublishError(null)
    if (item.henryproblem !== undefined) return
    const henryproblem = await loadBankSnapshot(supabase, item.id)
    setSelected(prev => (prev && prev.id === item.id ? { ...prev, henryproblem } : prev))
    setItems(prev => prev.map(p => (p.id === item.id ? { ...p, henryproblem } : p)))
  }

  async function publish() {
    if (!selected) return
    setPublishing(true)
    setPublishError(null)
    try {
      const challengeId = await publishBankProblem(supabase, {
        bankId: selected.id, date: target.date, classIds: [target.classId], replacePrevious: true,
      })
      onPublished(selected, challengeId)
    } catch (err: any) {
      setPublishError(t('bankPicker.publishError', { message: err?.message || String(err) }))
    } finally {
      setPublishing(false)
    }
  }

  const sheet = selected ? readStoredHenryProblem(selected.henryproblem) : null
  const dates = (id: string) => (usedDates.get(id) || []).slice(0, 3).map(day).join(', ')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className={`bg-white rounded-2xl shadow-2xl w-full flex flex-col max-h-[88vh] ${selected ? 'max-w-2xl' : 'max-w-xl'}`}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-6 py-4 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{t('challenge.assignFromBank')}</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              <span className="font-medium text-gray-700">{target.className}</span>
              {' · '}
              {new Date(`${target.date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })}
            </p>
          </div>
          <button onClick={onClose} aria-label={t('bankPicker.close')} className="text-gray-400 hover:text-gray-600 text-xl leading-none mt-0.5">×</button>
        </div>

        {selected ? (
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="p-4 rounded-xl bg-primary-50 border border-primary-200">
              {sheet ? (
                <HenryProblemSheet problem={sheet.problem} graphUrl={selected.image_url} onGraphClick={onImageClick} zoomable />
              ) : selected.henryproblem === undefined ? (
                <p className="text-sm text-gray-500">{t('bankPicker.previewLoading')}</p>
              ) : (
                <>
                  <p className="font-bold text-gray-900">{selected.title}</p>
                  <p className="text-sm text-gray-600 mt-1 whitespace-pre-line">{selected.description}</p>
                  {selected.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={selected.image_url}
                      alt={t('bankPicker.thumbnail')}
                      onClick={() => onImageClick?.(selected.image_url!)}
                      className="mt-3 w-full rounded-lg object-contain max-h-64 bg-white border border-primary-100 cursor-zoom-in"
                    />
                  )}
                </>
              )}
            </div>
            {usedIds.has(selected.id) && (
              <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-700">{t('bankPicker.usedWarning')}</p>
            )}
            {publishError && <p className="text-sm text-red-600">{publishError}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setSelected(null)}
                className="flex-1 py-2.5 text-sm font-medium text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50"
              >
                {t('bankPicker.back')}
              </button>
              <button
                onClick={publish}
                disabled={publishing}
                className="flex-1 py-2.5 text-sm font-semibold text-white bg-primary-600 rounded-xl hover:bg-primary-700 disabled:opacity-50"
              >
                {publishing ? t('bankPicker.publishing') : t('bankPicker.publish', { date: day(target.date) })}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="px-6 py-3 border-b border-gray-100 shrink-0 space-y-2">
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t('challenge.searchWithTag')}
                aria-label={t('challenge.searchWithTag')}
                autoFocus
                className="w-full px-3 py-2 border-2 border-gray-200 rounded-xl text-sm focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
              />
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>{t('bankPicker.count', { count: visible.length })}</span>
                {hiddenUsed > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input type="checkbox" checked={showUsed} onChange={e => setShowUsed(e.target.checked)} className="w-3.5 h-3.5 rounded text-primary-600" />
                    {t('bankPicker.showUsed', { count: hiddenUsed })}
                  </label>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2">
              {state === 'loading' ? (
                <p className="text-center text-gray-400 py-10 text-sm">{t('bankPicker.loading')}</p>
              ) : state === 'error' ? (
                <div className="text-center py-10 text-sm text-gray-500 space-y-3">
                  <p>{t('bankPicker.loadError')}</p>
                  <button onClick={load} className="px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">{t('bankPicker.retry')}</button>
                </div>
              ) : visible.length === 0 ? (
                <p className="text-center text-gray-400 py-10 text-sm">{t('challenge.noneFound')}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {visible.map(item => (
                    <li key={item.id}>
                      <button
                        onClick={() => select(item)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 text-left rounded-xl hover:bg-primary-50/50"
                      >
                        <span className="w-14 h-14 shrink-0 rounded-lg bg-gray-50 border border-gray-100 overflow-hidden flex items-center justify-center">
                          {item.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.image_url} alt={t('bankPicker.thumbnail')} loading="lazy" className="w-full h-full object-contain" />
                          )}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold text-gray-900 text-sm truncate">{item.title}</span>
                          <span className="flex flex-wrap items-center gap-1 mt-1">
                            {item.source && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">{t('bankPicker.fromStudio')}</span>
                            )}
                            {item.tag_ids.slice(0, 3).map(id => tagNames[id] ? (
                              <span key={id} className="px-1.5 py-0.5 rounded-full bg-primary-50 text-primary-600 text-[10px]">{tagNames[id]}</span>
                            ) : null)}
                            {usedDates.has(item.id) && (
                              <span className="text-[10px] text-amber-700">{t('bankPicker.usedOn', { dates: dates(item.id) })}</span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
