'use client'

/**
 * The teacher's own pen marks. The style record says how this teacher marks a
 * new word, a key word, a phrase and a main idea; this draws it.
 */

import type { CSSProperties, ReactNode } from 'react'
import { markStyle, type LandStyle, type MarkJob } from '@/lib/land/style'

/** Drawn in a 100 x 40 box and stretched over the words; the pen keeps its width. */
const PATHS = {
  circle: 'M88 7 C68 0 24 0 9 9 C-3 17 0 32 18 36 C44 42 82 40 94 29 C104 19 94 6 70 3',
  box: 'M3 5 L97 3 L98 36 L2 37 L3 3',
  underline: 'M2 37 C30 33 66 39 98 35',
}

export function Mark({ job, style, children }: { job: MarkJob; style: LandStyle; children: ReactNode }) {
  const { kind, color } = markStyle(style, job)
  return (
    <span className={`ld-mark ld-mark-${kind}`} style={{ '--pen': color } as CSSProperties}>
      {children}
      {kind !== 'highlight' && kind !== 'bracket' && (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          <path d={PATHS[kind]} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </span>
  )
}

const JOBS: Record<string, MarkJob> = { '*': 'word', _: 'phrase', '[': 'key' }

/** Text where *word*, _phrase_ and [key] carry the teacher's marks. */
export function Marked({ text, style }: { text: string; style: LandStyle }) {
  return (
    <>
      {text.split(/(\*[^*]+\*|_[^_]+_|\[[^\]]+\])/).map((part, i) => i % 2
        ? <Mark key={i} job={JOBS[part[0]]} style={style}>{part.slice(1, -1)}</Mark>
        : part)}
    </>
  )
}
