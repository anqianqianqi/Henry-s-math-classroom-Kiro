'use client'

/** New words, marked the way this teacher marks them, with the browser's own voice to listen to. */

import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/LanguageProvider'
import { Mark } from '@/components/land/Mark'
import type { LandStyle } from '@/lib/land/style'
import type { Lang } from '@/lib/widgets/contracts'
import type { NoteWord } from './types'

function say(word: string) {
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(word)
  u.lang = 'en-US'
  u.rate = 0.85
  speechSynthesis.speak(u)
}

export function Words({ words, style, lang }: {
  words: NoteWord[]
  style: LandStyle
  lang: Lang
}) {
  const t = useT()
  // Some browsers have no voice; then there is no button to disappoint.
  const [canSay, setCanSay] = useState(false)
  useEffect(() => setCanSay('speechSynthesis' in window), [])
  return (
    <dl className="ld-words">
      {words.map(w => (
        <div key={w.w}>
          <dt lang="en">
            <Mark job="word" style={style}>{w.w}</Mark>
            <span className="ld-say">{w.say}</span> <i>{w.pos}</i>
            {canSay && (
              <button type="button" onClick={() => say(w.w)} aria-label={t('notes.hear', { word: w.w })}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>
              </button>
            )}
          </dt>
          <dd>{w.m[lang]}</dd>
        </div>
      ))}
    </dl>
  )
}
