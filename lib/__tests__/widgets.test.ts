import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ADMIN_TOOLS } from '@/lib/admin/tools'
import { offFromRows, WIDGETS, widgetForPath, withoutOff, type WidgetId } from '@/lib/widgets/registry'

const allBut = (...off: WidgetId[]) => (id: WidgetId) => !off.includes(id)

describe('widgets', () => {
  it('finds the widget a page belongs to', () => {
    expect(widgetForPath('/shop')).toBe('shop')
    expect(widgetForPath('/admin/shop?tab=handout')).toBe('shop')
    expect(widgetForPath('/quiz/123/x')).toBe('quizzes')
    expect(widgetForPath('/classes/abc/bubble-room')).toBe('ask')
    expect(widgetForPath('/classes/explore')).toBe('explore')
    expect(widgetForPath('/decorations/pet-room')).toBe('pet')
  })

  it('leaves the pages that are always there alone', () => {
    for (const p of [null, '/', '/dashboard', '/challenges/1', '/classes', '/classes/abc', '/decorations', '/shopping', '/grading', '/admin', '/admin/widgets', '/settings']) {
      expect(widgetForPath(p), String(p)).toBeNull()
    }
  })

  it('owns only pages that exist', () => {
    for (const w of WIDGETS) for (const p of w.paths) {
      expect(existsSync(join(process.cwd(), 'app', p.replace('*', '[id]'), 'page.tsx')), p).toBe(true)
    }
  })

  it('takes exactly its own tools away, and gives them back', () => {
    for (const w of WIDGETS) {
      const gone = ADMIN_TOOLS.filter(tool => !withoutOff(ADMIN_TOOLS, allBut(w.id)).includes(tool))
      expect(gone.every(tool => widgetForPath(tool.href) === w.id), w.id).toBe(true)
    }
    expect(withoutOff(ADMIN_TOOLS, allBut('shop')).some(tool => tool.href === '/admin/shop')).toBe(false)
    expect(withoutOff(ADMIN_TOOLS, allBut())).toEqual(ADMIN_TOOLS)
  })

  it('counts a widget as on unless a row says otherwise', () => {
    expect(offFromRows([])).toEqual([])
    expect(offFromRows([
      { widget_id: 'shop', enabled: false },
      { widget_id: 'pet', enabled: true },
      { widget_id: 'retired-widget', enabled: false },
    ])).toEqual(['shop'])
  })
})
