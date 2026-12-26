'use client'

/** /progress: what was handed in, and each skill in each homework that came back. */

import { useT } from '@/lib/i18n/LanguageProvider'
import { Level } from '@/components/land/Levels'
import type { ProgressData } from '@/components/land/widgetData'
import { practiseNext, skillRows } from '@/lib/land/view'
import type { WidgetPartProps } from '@/lib/widgets/contracts'

export default function Page({ data, land, lang, href }: WidgetPartProps<ProgressData>) {
  const t = useT()
  const rows = skillRows(data.mine)
  const next = practiseNext(land, rows)
  const handedIn = data.mine.filter(m => m.result?.handedInAt)
  const waiting = data.mine.filter(m => m.state === 'waiting').length
  const skills = land.skills.filter(s => rows.some(r => r.levels[s.id]))
  return (
    <>
      <div className="ld-title"><h1>{t('landProgress.title')}</h1><p>{t('landProgress.hint')}</p></div>
      <div className="ld-facts">
        <p><b>{t('landProgress.ofCount', { done: handedIn.length, count: data.mine.length })}</b> {t('landProgress.handedIn')}</p>
        <p><b>{t('landProgress.ofCount', { done: handedIn.filter(m => !m.result!.late).length, count: handedIn.length })}</b> {t('landProgress.onTime')}</p>
      </div>
      {rows.length > 0 && <p className="ld-advice">{next ? t('landProgress.practise', { skill: next.name[lang] }) : t('landProgress.allAlone')}</p>}
      {waiting > 0 && <p>{t('landProgress.wait', { teacher: data.teacher, count: waiting })}</p>}
      {rows.length === 0 ? <p>{t('landProgress.none')}</p> : (
        <section>
          <h2>{t('landProgress.skills')}</h2>
          <p className="ld-quiet">{t('landProgress.skillsHint')}</p>
          <table className="ld-card ld-table">
            <thead><tr><th scope="col">{t('landProgress.homework')}</th>{skills.map(s => <th key={s.id} scope="col">{s.name[lang]}</th>)}</tr></thead>
            <tbody>
              {rows.map(({ mine, levels }) => (
                <tr key={mine.work.id}>
                  <th scope="row"><a href={href(`/homework/${mine.work.id}`)}>{mine.work.title}</a></th>
                  {skills.map(s => <td key={s.id} data-skill={s.name[lang]}>{levels[s.id] && <Level level={levels[s.id]} />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
