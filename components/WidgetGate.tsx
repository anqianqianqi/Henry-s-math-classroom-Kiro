'use client'

/** Shows a plain note in place of any page whose widget is switched off. */

import { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { widgetForPath } from '@/lib/widgets/registry'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

export function WidgetGate({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  const { isOn } = useWidgets()
  const id = widgetForPath(usePathname())
  if (!id || isOn(id)) return <>{children}</>

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-5 bg-gray-50 px-6 text-center">
      <h1 className="text-xl font-bold text-gray-900">{t('widget.notUsed')}</h1>
      <Link href="/dashboard" className="rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800">
        {t('widget.backHome')}
      </Link>
    </main>
  )
}
