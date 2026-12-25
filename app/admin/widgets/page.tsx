'use client'

/** Widgets: the teacher's switches for which features the classroom has. */

export const dynamic = 'force-dynamic'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { AdminHeader } from '@/components/admin/AdminHeader'
import { offFromRows, WIDGETS, type WidgetId } from '@/lib/widgets/registry'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

export default function WidgetsPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const supabase = useMemo(() => createClient() as any, [])
  const { setOn: remember } = useWidgets()

  const [state, setState] = useState<'loading' | 'ready' | 'notSetUp'>('loading')
  const [off, setOff] = useState<WidgetId[]>([])
  const [asking, setAsking] = useState<WidgetId | null>(null)
  const [saving, setSaving] = useState<WidgetId | null>(null)
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  /** Students with points to spend; null when the count could not be read. */
  const [unspent, setUnspent] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      const { data: roles } = await supabase
        .from('user_roles').select('roles!inner(name)').eq('user_id', user.id).is('class_id', null)
      const staff = (roles as any[] | null)?.some(r => r.roles?.name === 'teacher' || r.roles?.name === 'administrator')
      if (cancelled) return
      if (!staff) { router.push('/dashboard'); return }

      const [rows, wallets] = await Promise.all([
        supabase.from('site_widgets').select('widget_id, enabled'),
        supabase.from('student_wallets').select('user_id', { count: 'exact', head: true }).gt('spendable_balance', 0),
      ])
      if (cancelled) return
      if (!wallets.error) setUnspent(wallets.count ?? null)
      if (rows.error) { setState('notSetUp'); return }
      setOff(offFromRows(rows.data ?? []))
      setState('ready')
    })()
    return () => { cancelled = true }
  }, [supabase, router])

  async function change(id: WidgetId, on: boolean) {
    const name = t(WIDGETS.find(w => w.id === id)!.name)
    setSaving(id)
    setMessage(null)
    // The saved row comes back, so a write the database quietly refused is not reported as done.
    const { data, error } = await supabase
      .from('site_widgets')
      .upsert({ widget_id: id, enabled: on, updated_at: new Date().toISOString() })
      .select('enabled')
    setSaving(null)
    if (error || data?.[0]?.enabled !== on) {
      setMessage({ text: t('widget.saveFailed', { name }), failed: true })
      return
    }
    setOff(prev => (on ? prev.filter(x => x !== id) : [...prev, id]))
    remember(id, on)
    setAsking(null)
    setMessage({ text: t(on ? 'widget.nowOn' : 'widget.nowOff', { name }), failed: false })
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminHeader title={t('widget.title')} maxWidth="max-w-3xl" />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-bold text-gray-900">{t('widget.title')}</h1>
        <p className="text-gray-600 mt-1">{t('widget.subtitle')}</p>
        <p role="status" className={`min-h-[1.5rem] mt-3 mb-3 text-sm font-medium ${message?.failed ? 'text-red-700' : 'text-primary-700'}`}>
          {message?.text}
        </p>

        {state === 'loading' && <p className="text-gray-500">{t('status.loading')}</p>}
        {state === 'notSetUp' && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t('widget.notSetUp')}</p>
        )}
        {state === 'ready' && (
          <>
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white shadow-sm">
              {WIDGETS.map(w => {
                const on = !off.includes(w.id)
                return (
                  <li key={w.id} className="px-5 py-4">
                    <div className="flex items-center gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-gray-900">{t(w.name)}</div>
                        <div className="text-sm text-gray-600">{t(w.description)}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={t(w.name)}
                        disabled={saving !== null}
                        onClick={() => (on ? setAsking(asking === w.id ? null : w.id) : void change(w.id, true))}
                        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-600 ${on ? 'bg-primary-700' : 'bg-gray-400'}`}
                      >
                        <span aria-hidden="true" className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white transition-transform ${on ? 'translate-x-6' : ''}`} />
                      </button>
                    </div>
                    {asking === w.id && (
                      <div className="mt-3 rounded-xl bg-amber-50 p-4">
                        <p className="text-sm text-gray-900">
                          {t(w.removal)}
                          {w.id === 'shop' && !!unspent && <> {t('widget.unspent', { count: unspent })}</>}
                          {' '}{t('widget.kept')}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" disabled={saving !== null} onClick={() => void change(w.id, false)}
                            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                            {t('widget.remove')}
                          </button>
                          <button type="button" onClick={() => setAsking(null)}
                            className="rounded-lg border border-gray-400 bg-white px-4 py-2 text-sm font-semibold text-gray-900">
                            {t('widget.keep')}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="mt-4 text-sm text-gray-600">{t('widget.always')}</p>
          </>
        )}
      </main>
    </div>
  )
}
