'use client'

/**
 * One class note, drawn by the same code as the app's editor and the PDFs.
 *
 * It lives in a shadow root, so the site's styles and the note's never meet.
 * The drawing code and its fonts load only when a note is opened.
 */

import { useEffect, useRef } from 'react'
import type { Lang, SharedNote } from './types'

interface Props {
  note: SharedNote
  /** The teacher's style record. */
  style: unknown
  lang: Lang
  /** The address of one of this widget's files, such as <note id>/pics/bat.svg. */
  href: (path: string) => string
}

export default function NoteView({ note, style, lang, href }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const address = useRef(href)
  address.current = href

  useEffect(() => {
    let left = false
    async function draw() {
      const { default: kit } = await import('../page/index.js')
      if (note.body.layout === 'math') {
        // MathML needs no stylesheet, which a shadow root could not reach.
        const katex = await import('katex')
        ;(globalThis as { katex?: unknown }).katex = katex.default
        kit.mathOutput = 'mathml'
      }
      if (left || !host.current) return
      const look = kit.fromRecord(style, note.body.layout)
      // A browser ignores @font-face inside a shadow root, so the fonts go on the page, once each.
      const fonts = kit.fontsFor(look)
      if (fonts && ![...document.head.querySelectorAll('style[data-note-fonts]')].some(s => s.textContent === fonts)) {
        const sheet = document.createElement('style')
        sheet.dataset.noteFonts = ''
        sheet.textContent = fonts
        document.head.append(sheet)
      }
      const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: 'open' })
      const css = document.createElement('style')
      css.textContent = kit.cssFor(note.body)
      const page = document.createElement('div')
      page.className = `web ${note.body.layout}`
      page.lang = lang === 'zh' ? 'zh-Hans' : 'en'
      page.style.cssText = kit.vars(look)
      const paper = document.createElement('article')
      paper.className = 'paper'
      paper.innerHTML = kit.render(note.body, {
        mode: 'student', lang, style: look,
        pic: (key, ink) => {
          const pic = note.pics[key]
          return pic ? address.current(`${note.id}/pics/${(ink && pic.ink) || pic.file}`) : ''
        },
      })
      page.append(paper)
      root.replaceChildren(css, page)
    }
    void draw()
    return () => { left = true }
  }, [note, style, lang])

  return <div ref={host} />
}
