/**
 * Each widget off, one at a time, for a student and for a teacher: its own
 * pages say so, every other page still works, and nothing links to it. Then
 * the switches themselves: off and on again loses no saved work.
 *
 * The widgets come from the registry, so a new one is tested by being there.
 */

import { WIDGETS, widgetForPath, type WidgetId } from '../lib/widgets/registry'
import { translate } from '../lib/i18n/catalog'
import { addressOf, pagesFor } from './pageList'
import { expect, test, type Person } from './site'

/** Links on the page that lead to a widget's own pages. */
async function linksTo(page: import('@playwright/test').Page, id: WidgetId) {
  const hrefs = await page.locator('a[href^="/"]').evaluateAll(all => all.map(a => a.getAttribute('href') ?? ''))
  return [...new Set(hrefs)].filter(href => widgetForPath(href) === id)
}

for (const widget of WIDGETS) {
  for (const who of ['student', 'teacher'] satisfies Person[]) {
    test(`${widget.id} off: every page works for a ${who}`, async ({ site }) => {
      test.setTimeout(180_000)
      await site.signIn(who, [widget.id])
      for (const p of pagesFor(who).filter(p => p.route !== '/auth/signout')) {
        const address = addressOf(p)
        const mine = widgetForPath(address) === widget.id
        await test.step(address, async () => {
          expect.soft(await site.open(address), address).toEqual([])
          const words = mine ? translate('widget.notUsed', 'en') : p.shows
          await expect.soft(site.page.getByText(words).filter({ visible: true }).first(), `${address} shows ${words}`).toBeVisible()
          expect.soft(await linksTo(site.page, widget.id), `${address} links to the ${widget.id} widget`).toEqual([])
        })
      }
    })
  }
}

test('switching every widget off and on again keeps all saved work', async ({ site }) => {
  await site.signIn('teacher')
  expect(await site.open('/admin/widgets')).toEqual([])
  const before = await site.rows()
  const { page } = site

  for (const widget of WIDGETS) {
    const name = translate(widget.name, 'en')
    const toggle = page.getByRole('switch', { name, exact: true })
    await toggle.click()
    await page.getByRole('button', { name: translate('widget.remove', 'en') }).click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect.poll(async () => (await site.rows()).site_widgets).toContainEqual(expect.objectContaining({ widget_id: widget.id, enabled: false }))
  }
  const off = await site.rows()
  for (const widget of WIDGETS) {
    const toggle = page.getByRole('switch', { name: translate(widget.name, 'en'), exact: true })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
  }
  const after = await site.rows()

  for (const table of Object.keys(before).filter(t => t !== 'site_widgets')) {
    expect(off[table], `${table} while the widgets are off`).toEqual(before[table])
    expect(after[table], `${table} after they are back on`).toEqual(before[table])
  }
  expect((after.site_widgets as { enabled: boolean }[]).every(row => row.enabled)).toBe(true)
})
