'use client'

/**
 * Where a widget appears on a page. A widget that is off, or has no such part,
 * leaves nothing behind; one that breaks says so in its own place and the rest
 * of the page keeps working.
 */

import { Component, type ReactNode } from 'react'
import { isOn, type WidgetPartProps } from '@/lib/widgets/contracts'
import { useT } from '@/lib/i18n/LanguageProvider'
import { landWidgets, type WidgetPart } from '@/widgets/web'
import { useLand } from './LandContext'

class Guard extends Component<{ name: string; message: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  componentDidCatch(error: Error) { console.error(`[widget ${this.props.name}]`, error) }
  render() {
    return this.state.failed ? <p className="ld-card ld-pad ld-quiet">{this.props.message}</p> : this.props.children
  }
}

const refuse: WidgetPartProps['act'] = () => Promise.reject({ error: 'not-supported' })

export function WidgetSlot({ id, part, data, act = refuse, evenOff = false }: {
  id: string
  part: WidgetPart
  data: unknown
  act?: WidgetPartProps['act']
  /** For homework that was started before its widget was turned off. */
  evenOff?: boolean
}) {
  const { land, style, lang, student, href } = useLand()
  const t = useT()
  const widget = landWidgets[id]
  const Part = widget?.[part]
  if (!Part || !(evenOff || isOn(land, id))) return null
  const choice = land.widgets[id]
  const defaults = Object.fromEntries(widget.about.settings.map(s => [s.key, s.default]))
  return (
    <Guard key={student.id} name={id} message={t('land.widgetFailed')}>
      <Part
        land={land} style={style} lang={lang} student={student} data={data} href={href} act={act}
        form={choice?.form ?? null} settings={{ ...defaults, ...choice?.settings }}
      />
    </Guard>
  )
}
