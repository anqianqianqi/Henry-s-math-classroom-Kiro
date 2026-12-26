'use client'

/**
 * One talking homework. The student page is a finished file that knows nothing
 * about students; this shows it in a frame and saves what it reports.
 */

import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/LanguageProvider'
import type { TalkPageData } from '@/components/land/widgetData'
import { Faces } from '@/components/land/WorkCard'
import { Levels } from '@/components/land/Levels'
import { isToDo } from '@/lib/land/view'
import type { Result, WidgetPartProps } from '@/lib/widgets/contracts'

/** What the student page says to the page around it. */
type TalkMessage = { widget: 'talking-homework'; hw: string } & (
  | { type: 'ready' | 'missing' | 'started' }
  | { type: 'height'; height: number }
  | { type: 'done'; result: Pick<Result, 'seconds' | 'score' | 'facts'> }
)

function Report({ result, land, lang }: { result: Result } & Pick<WidgetPartProps, 'land' | 'lang'>) {
  const t = useT()
  const { facts, score } = result
  return (
    <section className="ld-card ld-pad ld-report">
      <h2>{t('talk.report')}</h2>
      {score?.kind === 'skills' && <Levels levels={score.levels} skills={land.skills} lang={lang} />}
      {Number(facts.visitors) > 0 && <p>{t('talk.helped', { done: Number(facts.visitorsHelped ?? 0), count: Number(facts.visitors) })}</p>}
      {Number(facts.words) > 0 && <p>{t('talk.words', { done: Number(facts.wordsUsed ?? 0), count: Number(facts.words) })}</p>}
    </section>
  )
}

export default function Page({ data, act, land, lang }: WidgetPartProps<TalkPageData>) {
  const t = useT()
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(900)
  const [missing, setMissing] = useState(false)
  const [finished, setFinished] = useState(false)
  /** What could not be saved, kept so a student never has to do it twice. */
  const [unsaved, setUnsaved] = useState<object | null>(null)
  const { mine: { work, result, state }, face, teacher } = data
  const { item } = work

  const save = useRef(async (_action: string, _payload: object) => {})
  save.current = async (action, payload) => {
    try {
      await act(action, payload)
      if (action === 'done') { setFinished(true); setUnsaved(null) }
    } catch {
      if (action === 'done') setUnsaved(payload)
    }
  }

  useEffect(() => {
    const hear = (event: MessageEvent<TalkMessage>) => {
      // By window and not by origin: opened from a file, every page's origin is "null".
      if (!frame.current || event.source !== frame.current.contentWindow) return
      const m = event.data
      if (m?.widget !== 'talking-homework' || m.hw !== item) return
      if (m.type === 'height') setHeight(Math.min(Math.max(m.height, 300), 6000))
      if (m.type === 'missing') setMissing(true)
      if (m.type === 'started') void save.current('started', {})
      if (m.type === 'done') void save.current('done', m.result)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [item])

  return (
    <>
      {finished && <p role="status" className="ld-card ld-pad ld-good">{t('talk.finished', { teacher })}</p>}
      {unsaved && (
        <p role="alert" className="ld-card ld-pad">
          {t('talk.notSaved')}{' '}
          <button type="button" className="ld-btn" onClick={() => void save.current('done', unsaved)}>{t('talk.saveAgain')}</button>
        </p>
      )}
      {/* Skill levels stay with the teacher until the homework is sent back. */}
      {state === 'returned' && result && <Report result={result} land={land} lang={lang} />}
      {face?.page && !missing ? (
        <iframe ref={frame} className="ld-frame" src={face.page} title={t('talk.frame', { title: work.title })}
          allow="microphone; autoplay" style={{ height }} />
      ) : (
        <div className="ld-card ld-wait">
          {face?.picture && <img src={face.picture} alt="" />}
          <div className="ld-pad">
            {face && <><Faces people={face.people} /><p>{face.story[lang]}</p></>}
            {isToDo(data.mine) && <p><b>{t('talk.notReady')}</b></p>}
          </div>
        </div>
      )}
    </>
  )
}
