'use client'

/** Home: how the last homework went, skill by skill, and what to practice. */

import { useT } from '@/lib/i18n/LanguageProvider'
import { Levels } from '@/components/land/Levels'
import type { ProgressData } from '@/components/land/widgetData'
import { practiseNext, skillRows } from '@/lib/land/view'
import type { WidgetPartProps } from '@/lib/widgets/contracts'

export default function HomeCard({ data, land, lang, href }: WidgetPartProps<ProgressData>) {
  const t = useT()
  const rows = skillRows(data.mine)
  const next = practiseNext(land, rows)
  return (
    <section className="ld-card ld-pad ld-progress-home">
      <div className="ld-headrow"><h2>{t('landProgress.title')}</h2><a href={href('/progress')}>{t('landProgress.seeAll')}</a></div>
      {rows[0] ? (
        <>
          <p className="ld-advice">{next ? t('landProgress.practise', { skill: next.name[lang] }) : t('landProgress.allAlone')}</p>
          <p className="ld-quiet">{rows[0].mine.work.title}</p>
          <Levels levels={rows[0].levels} skills={land.skills} lang={lang} />
        </>
      ) : <p>{t('landProgress.none')}</p>}
    </section>
  )
}
