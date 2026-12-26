'use client'

/** New words, marked the way this teacher marks them, with the browser's own voice to listen to. */

import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/LanguageProvider'
import { Mark } from '@/components/land/Mark'
import type { LandNote } from '@/lib/land/snapshot'
import type { LandStyle } from '@/lib/land/style'
import type { Lang } from '@/lib/widgets/contracts'

function say(word: string) {
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(word)
  u.lang = 'en-US'
  u.rate = 0.85
  speechSynthesis.speak(u)
}

export function Words({ words, style, lang, examples = false }: {
  words: LandNote['words']
  style: LandStyle
  lang: Lang
  examples?: boolean
}) {
  const t = useT()
  // Some browsers have no voice; then there is no button to disappoint.
  const [canSay, setCanSay] = useState(false)
  useEffect(() => setCanSay('speechSynthesis' in window), [])
  return (
    <dl className="ld-words">
      {words.map(w => (
        <div key={w.word}>
          <dt lang="en">
            <Mark job="word" style={style}>{w.word}</Mark>
            <span className="ld-say">{w.say}</span> <i>{w.part}</i>
            {canSay && (
              <button type="button" onClick={() => say(w.word)} aria-label={t('notes.hear', { word: w.word })}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>
              </button>
            )}
          </dt>
          <dd>{w.meaning[lang]}</dd>
          {examples && <dd className="ld-quiet" lang="en">{w.example}</dd>}
        </div>
      ))}
    </dl>
  )
}
