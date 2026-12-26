'use client'

/** Skill levels in words, with three steps beside them. Never a number, never an average. */

import { useT } from '@/lib/i18n/LanguageProvider'
import type { Land, Lang, SkillLevel } from '@/lib/widgets/contracts'

export function Level({ level }: { level: SkillLevel }) {
  const t = useT()
  return (
    <span className={`ld-level ld-level-${level}`}>
      <span aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={n <= level ? 'on' : undefined} />)}</span>
      {t(`land.level.${level}` as const)}
    </span>
  )
}

export function Levels({ levels, skills, lang }: { levels: Record<string, SkillLevel>; skills: Land['skills']; lang: Lang }) {
  return (
    <dl className="ld-levels">
      {skills.filter(s => levels[s.id]).map(s => (
        <div key={s.id}><dt>{s.name[lang]}</dt><dd><Level level={levels[s.id]} /></dd></div>
      ))}
    </dl>
  )
}
