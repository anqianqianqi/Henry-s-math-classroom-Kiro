'use client'

/**
 * EN / CN switcher.
 *
 * Two forms:
 *  - `inline`: sits in a page's own header row, beside Settings / Sign out.
 *    Used by the dashboard, PageHeader and the bubble room.
 *  - floating (default): mounted once in the root layout so pages with a
 *    bespoke header still have the control. It hides itself whenever an
 *    inline switcher is on screen, so the two never show together and the
 *    floating pill never covers header links.
 */

import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { LANGUAGES } from '@/lib/i18n/catalog'

const INLINE_FLAG = 'inlineLangSwitchers'

export function LanguageSwitcher({ inline = false }: { inline?: boolean }) {
  const { language, setLanguage } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const current = LANGUAGES.find(l => l.code === language) ?? LANGUAGES[0]
  const [code, name] = current.short.split(' | ')

  // Count inline switchers on <html> so CSS can hide the floating one.
  useEffect(() => {
    if (!inline) return
    const ds = document.documentElement.dataset
    ds[INLINE_FLAG] = String(Number(ds[INLINE_FLAG] || 0) + 1)
    return () => {
      const n = Number(ds[INLINE_FLAG] || 1) - 1
      if (n > 0) ds[INLINE_FLAG] = String(n)
      else delete ds[INLINE_FLAG]
    }
  }, [inline])

  // Click-away. A document listener rather than a fixed overlay: inside a
  // header with backdrop-blur a fixed overlay is clipped to the header.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const button = (
    <button
      type="button"
      onClick={() => setOpen(o => !o)}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={language === 'zh' ? '切换语言' : 'Change language'}
      className={
        inline
          ? 'flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-sm text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900'
          : 'flex items-center gap-1.5 rounded-full border border-gray-200 bg-white/90 px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-md backdrop-blur-sm transition-colors hover:bg-white'
      }
    >
      {inline ? (
        <>
          <span>{code}</span>
          <span className="hidden sm:inline">| {name}</span>
        </>
      ) : (
        current.short
      )}
      <span aria-hidden="true" className="text-[10px] opacity-60">▼</span>
    </button>
  )

  const menu = open && (
    <ul
      role="listbox"
      className="absolute right-0 top-full z-50 mt-1.5 w-44 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-lg"
    >
      {LANGUAGES.map(option => (
        <li key={option.code}>
          <button
            type="button"
            role="option"
            aria-selected={option.code === language}
            onClick={() => { setLanguage(option.code); setOpen(false) }}
            className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-base transition-colors hover:bg-gray-50 ${
              option.code === language ? 'font-semibold text-primary-600' : 'text-gray-700'
            }`}
          >
            {option.short}
            {option.code === language && <span aria-hidden="true">✓</span>}
          </button>
        </li>
      ))}
    </ul>
  )

  if (inline) {
    return (
      <div ref={rootRef} className="relative shrink-0 print:hidden">
        {button}
        {menu}
      </div>
    )
  }

  return (
    <div
      className="lang-switcher-floating fixed right-3 z-[70] print:hidden"
      // Below the safe-area inset so it clears a notch on iOS
      style={{ top: 'calc(env(safe-area-inset-top) + 0.75rem)' }}
    >
      <div ref={rootRef} className="relative">
        {button}
        {menu}
      </div>
    </div>
  )
}
