'use client'

/**
 * The header every admin page shares: Admin home > this page, and a box that
 * jumps to any other tool by name.
 *
 * The jump box matches both languages, so "tags" and "标签" find the same page
 * whichever language the site is in. Press "/" anywhere outside a text field to
 * focus it, Enter to open the first match, Escape to close.
 */

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/ui/PageHeader'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { translate } from '@/lib/i18n/catalog'
import { ADMIN_TOOLS } from '@/lib/admin/tools'
import { withoutOff } from '@/lib/widgets/registry'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

export function AdminHeader({ title, actions, maxWidth }: {
  title: string
  actions?: ReactNode
  maxWidth?: string
}) {
  const { t } = useLanguage()
  return (
    <PageHeader
      breadcrumbs={[{ label: t('adminHome.title'), href: '/admin' }, { label: title }]}
      maxWidth={maxWidth}
      actions={<>{actions}<AdminToolSearch /></>}
    />
  )
}

export function AdminToolSearch() {
  const { t } = useLanguage()
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const { isOn } = useWidgets()

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const tools = withoutOff(ADMIN_TOOLS, isOn)
    if (!q) return tools
    return tools.filter(tool =>
      translate(tool.label, 'en').toLowerCase().includes(q) ||
      translate(tool.label, 'zh').includes(q) ||
      tool.href.includes(q),
    )
  }, [query, isOn])

  useEffect(() => { setActive(0) }, [query])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function go(href: string) {
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
    router.push(href)
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={e => { setQuery(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, matches.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)) }
          else if (e.key === 'Enter' && matches[active]) { e.preventDefault(); go(matches[active].href) }
          else if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur() }
        }}
        placeholder={t('adminHeader.jumpPlaceholder')}
        aria-label={t('adminHeader.jumpLabel')}
        className="w-36 sm:w-52 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
      />
      {open && (
        <ul className="absolute right-0 mt-1 w-64 max-h-80 overflow-auto rounded-xl border border-gray-100 bg-white py-1 shadow-lg z-50">
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-gray-400">{t('adminHeader.noMatch')}</li>
          ) : matches.map((tool, i) => (
            <li key={tool.href}>
              <button
                type="button"
                onMouseDown={e => { e.preventDefault(); go(tool.href) }}
                onMouseEnter={() => setActive(i)}
                className={`block w-full text-left px-3 py-1.5 text-sm ${i === active ? 'bg-primary-50 text-primary-700' : 'text-gray-700'}`}
              >
                {t(tool.label)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
