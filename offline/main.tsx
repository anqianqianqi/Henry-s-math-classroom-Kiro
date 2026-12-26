/** The offline website: the same land pages as the live site, with files as their data. */

import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LandProvider } from '@/components/land/LandContext'
import { LandPage } from '@/components/land/LandPage'
import { LanguageProvider, useLanguage } from '@/lib/i18n/LanguageProvider'
import { saveResult } from '@/lib/land/view'
import { LandProblem, loadLand, readTried, withTried, writeTried, type OfflineLand, type Tried } from './source'
import './offline.css'

const name = new URLSearchParams(location.search).get('land') ?? ''
const here = () => location.hash.replace(/^#/, '') || '/'

function usePath() {
  const [path, setPath] = useState(here)
  useEffect(() => {
    const move = () => setPath(here())
    addEventListener('hashchange', move)
    return () => removeEventListener('hashchange', move)
  }, [])
  return path
}

function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

function Site({ data }: { data: OfflineLand }) {
  const { t, language } = useLanguage()
  const [tried, setTried] = useState<Tried>(() => readTried(name))
  const path = usePath()
  const now = useNow()
  const student = data.students.find(s => s.id === tried.student) ?? data.students[0]
  useEffect(() => { document.title = data.land.name[language] }, [data, language])

  const keep = (next: Tried) => { writeTried(name, next); setTried(next) }
  return (
    <>
      <div className="preview-bar">
        <span>{t('landPreview.label')}</span>
        <label>
          {t('landPreview.viewAs')}{' '}
          <select value={student.id} onChange={e => keep({ ...tried, student: e.target.value })}>
            {data.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {tried.results.length > 0 && (
          <button type="button" onClick={() => keep({ ...tried, results: [] })}>{t('landPreview.reset')}</button>
        )}
      </div>
      <LandProvider host={{
        snapshot: { ...data, student, results: withTried(data.results, tried) },
        now,
        lang: language,
        href: p => `#${p}`,
        saveResult: async result => {
          // Read again first: another tab may have saved something meanwhile.
          const latest = readTried(name)
          keep({ student: student.id, results: saveResult(latest.results, result) })
        },
      }}>
        <LandPage path={path} />
      </LandProvider>
    </>
  )
}

function Start() {
  const { t } = useLanguage()
  const [data, setData] = useState<OfflineLand | null>(null)
  const [problem, setProblem] = useState<unknown>(null)
  useEffect(() => { loadLand(name).then(setData, setProblem) }, [])
  if (problem) {
    const reason = problem instanceof LandProblem ? t(`landPreview.${problem.code}` as const, problem.params) : String(problem)
    return <p className="preview-problem" role="alert">{t('landPreview.failed', { reason })}</p>
  }
  return data && <Site data={data} />
}

createRoot(document.getElementById('root')!).render(<LanguageProvider><Start /></LanguageProvider>)
