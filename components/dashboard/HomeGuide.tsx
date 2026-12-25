'use client'

/**
 * "How this page works": one panel that says what every part of the student
 * home is for.
 *
 * The cards are painted pictures whose labels appear on hover, so a new
 * student could see a page of icons and not know which one held their
 * homework. The panel opens by itself the first time (remembered in this
 * browser) and comes back from the button above the cards.
 */

import { useEffect, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import type { WidgetId } from '@/lib/widgets/registry'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'
import { dashboardEmoji } from '@/lib/ui/dashboardCardArt'

const SEEN_KEY = 'home_guide_seen_v1'

interface GuideRow { icon?: string; emoji?: string; title: TranslationKey; text: TranslationKey; anyOf?: WidgetId[] }

const ROWS: GuideRow[] = [
  { emoji: '✅', title: 'dash.doNext', text: 'dash.guideDoNext' },
  { emoji: '📅', title: 'dash.calendar', text: 'dash.guideCalendar' },
  { emoji: '📊', title: 'dash.sectionProgress', text: 'dash.guideProgress', anyOf: ['progress'] },
  { icon: 'challenges', title: 'nav.challenges', text: 'dash.purposeChallenges' },
  { icon: 'classes', title: 'nav.classes', text: 'dash.purposeClasses' },
  { icon: 'explore', title: 'dash.explore', text: 'dash.purposeExplore', anyOf: ['explore'] },
  { icon: 'bubble-room', title: 'nav.bubbleRoom', text: 'dash.purposeBubble', anyOf: ['ask'] },
  { icon: 'problem-points', title: 'dash.totalScore', text: 'dash.purposeScore' },
  { icon: 'shop-points', title: 'nav.shop', text: 'dash.purposeShop', anyOf: ['shop'] },
  { icon: 'decorations', title: 'nav.decorations', text: 'dash.purposeDecorations', anyOf: ['pet', 'looks'] },
]

export function HomeGuide({ paletteId }: { paletteId: string }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const { isOn } = useWidgets()

  useEffect(() => {
    try {
      if (!localStorage.getItem(SEEN_KEY)) setOpen(true)
    } catch (_) { /* private mode: just don't auto-open */ }
  }, [])

  function close() {
    setOpen(false)
    try { localStorage.setItem(SEEN_KEY, new Date().toISOString()) } catch (_) {}
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 bg-white/80 border border-gray-200 rounded-full px-3 py-1 hover:bg-white"
      >
        <span aria-hidden="true">❓</span>{t('dash.guideButton')}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={close}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="home-guide-title"
            className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-5"
            onClick={e => e.stopPropagation()}
          >
            <h2 id="home-guide-title" className="text-lg font-bold text-gray-900 mb-3">{t('dash.guideTitle')}</h2>
            <ul className="divide-y divide-gray-100">
              {ROWS.filter(row => !row.anyOf || row.anyOf.some(isOn)).map(row => (
                <li key={row.title} className="flex items-center gap-3 py-2">
                  <span className="w-10 h-10 shrink-0 flex items-center justify-center text-2xl" aria-hidden="true">
                    {row.icon
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={dashboardEmoji(row.icon, paletteId)} alt="" className="h-9 w-auto" />
                      : row.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900">{t(row.title)}</span>
                    <span className="block text-xs text-gray-600">{t(row.text === 'dash.purposeChallenges' && !isOn('quizzes') ? 'dash.purposeChallengesNoQuizzes' : row.text)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="text-right mt-3">
              <button type="button" onClick={close}
                className="px-4 py-1.5 rounded-full bg-gray-900 text-white text-sm font-semibold">
                {t('dash.guideClose')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
