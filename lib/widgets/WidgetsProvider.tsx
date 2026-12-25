'use client'

/**
 * Which widgets are on, for every page.
 *
 * Anything unknown counts as on: signed out, not loaded yet, a failed request,
 * or the site_widgets table not created. A problem here must look like the full
 * site, never like missing features.
 */

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { offFromRows, WIDGETS, type WidgetId } from './registry'

/** Last known answer, so a page opened later starts right instead of flashing. */
const CACHE_KEY = 'widgets_off_v1'

interface WidgetsValue {
  isOn: (id: WidgetId) => boolean
  /** Record a change this browser just saved. */
  setOn: (id: WidgetId, on: boolean) => void
}

const WidgetsContext = createContext<WidgetsValue>({ isOn: () => true, setOn: () => {} })

export const useWidgets = () => useContext(WidgetsContext)

function readCache(): WidgetId[] {
  try {
    const ids = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]')
    return WIDGETS.map(w => w.id).filter(id => Array.isArray(ids) && ids.includes(id))
  } catch { return [] }
}

export function WidgetsProvider({ children }: { children: ReactNode }) {
  const [off, setOff] = useState<WidgetId[]>([])

  const save = useCallback((next: WidgetId[]) => {
    setOff(next)
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)) } catch { /* private mode */ }
  }, [])

  useEffect(() => {
    setOff(readCache())
    const supabase = createClient()
    let cancelled = false
    async function load() {
      const { data, error } = await (supabase as any).from('site_widgets').select('widget_id, enabled')
      if (!cancelled && !error && data) save(offFromRows(data))
    }
    supabase.auth.getSession().then(({ data }) => { if (data.session) void load() })
    const { data: sub } = supabase.auth.onAuthStateChange(event => {
      // Not awaited inside the callback: supabase-js holds its auth lock here.
      if (event === 'SIGNED_IN') setTimeout(() => void load(), 0)
    })
    return () => { cancelled = true; sub.subscription.unsubscribe() }
  }, [save])

  const value = useMemo<WidgetsValue>(() => ({
    isOn: id => !off.includes(id),
    setOn: (id, on) => save(on ? off.filter(x => x !== id) : [...off.filter(x => x !== id), id]),
  }), [off, save])

  return <WidgetsContext.Provider value={value}>{children}</WidgetsContext.Provider>
}
