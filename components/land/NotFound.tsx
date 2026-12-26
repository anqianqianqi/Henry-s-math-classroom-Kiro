'use client'

import { useT } from '@/lib/i18n/LanguageProvider'
import { LandShell, PageTitle } from './LandShell'
import { useLand } from './LandContext'

export function NotFound({ path }: { path: string }) {
  const { href } = useLand()
  const t = useT()
  return (
    <LandShell path={path}>
      <PageTitle title={t('land.notFound')} />
      <p><a className="ld-btn" href={href('/')}>{t('land.backHome')}</a></p>
    </LandShell>
  )
}
