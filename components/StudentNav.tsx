'use client'

/**
 * The same six tabs on every student page: Home, Problems, Ask, Progress,
 * Shop, Me.
 *
 * Before this, each page had its own header and its own way back, so moving
 * from the shop to a problem meant going home first. A bar docked at the
 * bottom works the same on a phone (where thumbs are), in the Capacitor app,
 * and on a computer, and it does not compete with each page's own header at
 * the top.
 *
 * Hidden where it would be in the way: signed out, the sign-in pages, a
 * problem page (it has its own reading layout and controls along the bottom),
 * and the teacher-only tools.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { withoutOff } from '@/lib/widgets/registry'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

const TABS: { href: string; icon: string; label: TranslationKey; match: string[] }[] = [
  { href: '/dashboard', icon: '🏠', label: 'nav.home', match: ['/dashboard'] },
  { href: '/challenges', icon: '✏️', label: 'nav.problems', match: ['/challenges', '/classes', '/solutions', '/problem-set', '/quiz'] },
  { href: '/bubble-room', icon: '💬', label: 'nav.ask', match: ['/bubble-room'] },
  { href: '/progress', icon: '📈', label: 'nav.progress', match: ['/progress'] },
  { href: '/shop', icon: '🛍️', label: 'nav.shop', match: ['/shop', '/decorations', '/pet', '/book-skins'] },
  { href: '/settings', icon: '🙂', label: 'nav.me', match: ['/settings'] },
]

/** Where the bar stays away. Prefixes, except '/' which is exact. */
const HIDDEN_PREFIXES = [
  '/login', '/signup', '/forgot-password', '/reset-password', '/auth',
  '/admin', '/studio', '/grading', '/students', '/join-requests', '/challenge-rooms',
]

export function shouldShowStudentNav(pathname: string | null): boolean {
  if (!pathname || pathname === '/') return false
  if (HIDDEN_PREFIXES.some(p => pathname === p || pathname.startsWith(`${p}/`))) return false
  // A problem page: /challenges/<id> and its edit page, but not /challenges/new.
  if (/^\/challenges\/(?!new$|batch-import|templates)[^/]+/.test(pathname)) return false
  // A quiz being taken is full screen: /quiz/<id>, but not the /quiz list.
  if (/^\/quiz\/[^/]+/.test(pathname)) return false
  return true
}

export function activeTab(pathname: string | null): string | null {
  if (!pathname) return null
  const tab = TABS.find(t => t.match.some(m => pathname === m || pathname.startsWith(`${m}/`)))
  return tab?.href ?? null
}

export function StudentNav() {
  const { t } = useLanguage()
  const pathname = usePathname()
  const { isOn } = useWidgets()
  const [signedIn, setSignedIn] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    // getSession reads the stored session: no network round trip.
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(Boolean(session)))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (!signedIn || !shouldShowStudentNav(pathname)) return null
  const active = activeTab(pathname)

  return (
    <>
      {/* Room at the end of the page so the bar never covers its last line. */}
      <div aria-hidden="true" className="h-20 print:hidden" />
      <nav
        aria-label={t('nav.mainMenu')}
        className="fixed z-[60] bottom-0 inset-x-0 sm:bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 print:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="flex justify-around sm:justify-center sm:gap-1 bg-white/95 backdrop-blur border-t border-gray-200 sm:border sm:rounded-2xl sm:shadow-lg sm:px-2">
          {withoutOff(TABS, isOn).map(tab => {
            const on = tab.href === active
            return (
              <li key={tab.href} className="flex-1 sm:flex-none">
                <Link
                  href={tab.href}
                  aria-current={on ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 px-2 sm:px-4 py-1.5 sm:py-2 rounded-xl text-[11px] font-semibold transition-colors ${
                    on ? 'text-primary-700 bg-primary-50' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <span className="text-lg leading-none" aria-hidden="true">{tab.icon}</span>
                  {t(tab.label)}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
