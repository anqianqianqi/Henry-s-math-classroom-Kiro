'use client'

/** The frame of every page in a land: the teacher's name, the menu and the language. */

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { LANGUAGES } from '@/lib/i18n/catalog'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { styleVars } from '@/lib/land/style'
import { isOn } from '@/lib/widgets/contracts'
import { landWidgets } from '@/widgets/web'
import { useLand } from './LandContext'
import './land.css'

const ICONS: Record<string, string> = {
  home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5',
  classes: 'M4 5h16v11H4zM9 20h6M12 16v4',
  homework: 'M4 5h16v11h-8l-5 4v-4H4z',
  notes: 'M12 6c-2-1.6-5-2-8-1.6V18c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6V4.4C17 4 14 4.4 12 6zm0 0v13.6',
  progress: 'M4 20V11M10 20V5M16 20v-7M21 20H3',
}

/** At most five places. Widgets come in the land's order; those that are off are absent. */
function useMenu() {
  const { land, lang } = useLand()
  const { t } = useLanguage()
  const on = Object.values(landWidgets).filter(w => isOn(land, w.about.id))
  const rank = (id: string) => (land.order.includes(id) ? land.order.indexOf(id) : land.order.length)
  return [
    { id: 'home', path: '/', name: t('land.home') },
    { id: 'classes', path: '/classes', name: t('land.classes') },
    ...(on.some(w => w.about.kind === 'homework') ? [{ id: 'homework', path: '/homework', name: t('land.homework') }] : []),
    ...on.filter(w => w.about.web?.menu)
      .sort((a, b) => rank(a.about.id) - rank(b.about.id))
      .map(w => ({ id: w.about.id, path: `/${w.about.id}`, name: w.about.name[lang] })),
  ].slice(0, 5)
}

export function LandShell({ path, children }: { path: string; children: ReactNode }) {
  const { land, style, lang, student, href } = useLand()
  const { t, language, setLanguage } = useLanguage()
  const menu = useMenu()
  const main = useRef<HTMLElement>(null)
  const here = `/${path.split('/')[1]}`

  // A new page starts at its top, and a screen reader starts reading there.
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [path])

  return (
    <div className="land" style={styleVars(style) as CSSProperties} lang={lang === 'zh' ? 'zh-Hans' : 'en'}>
      <a className="ld-skip" href="#land-main" onClick={e => { e.preventDefault(); main.current?.focus() }}>{t('land.skip')}</a>
      <header className="ld-top">
        <div className="ld-wrap ld-top-row">
          <a className="ld-brand" href={href('/')}>
            {style.teacher?.brand || land.name[lang]}
            <span>{land.subject[lang]}</span>
          </a>
          <nav className="ld-menu" aria-label={t('land.menu')}>
            {menu.map(item => (
              <a key={item.id} href={href(item.path)} aria-current={here === item.path ? 'page' : undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[item.id] ?? ICONS.notes} /></svg>
                {item.name}
              </a>
            ))}
          </nav>
          <div className="ld-top-end">
            <span className="ld-who">{student.name}</span>
            {LANGUAGES.filter(l => l.code !== language && land.languages.includes(l.code)).map(l => (
              <button key={l.code} type="button" className="ld-lang" lang={l.code === 'zh' ? 'zh-Hans' : 'en'}
                onClick={() => setLanguage(l.code)}>{l.label}</button>
            ))}
          </div>
        </div>
      </header>
      <main id="land-main" ref={main} tabIndex={-1} className="ld-wrap ld-main">{children}</main>
    </div>
  )
}

export function PageTitle({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="ld-title">
      <h1>{title}</h1>
      {hint && <p>{hint}</p>}
      {children}
    </div>
  )
}
