/** Every page opens, for everyone who uses it. */

import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { addressOf, pagesFor, PAGES } from './pageList'
import { expect, test } from './site'

/** Every folder under app/ that holds a page. */
function routes(dir = 'app', at = ''): string[] {
  return readdirSync(dir).flatMap(name => {
    if (statSync(join(dir, name)).isDirectory()) return routes(join(dir, name), `${at}/${name}`)
    return name === 'page.tsx' ? [at || '/'] : []
  })
}

test('every page of the site is on the list to check', () => {
  expect(PAGES.map(p => p.route).sort(), 'add new pages to e2e/pageList.ts').toEqual(routes().sort())
})

for (const who of ['visitor', 'student', 'teacher'] as const) {
  test.describe(who, () => {
    for (const p of pagesFor(who)) {
      test(`opens ${p.route}`, async ({ site }) => {
        if (who !== 'visitor') await site.signIn(who)
        expect(await site.open(addressOf(p))).toEqual([])
        await expect(site.page.getByText(p.shows).filter({ visible: true }).first()).toBeVisible()
        await expect(site.page).toHaveURL(url => url.pathname === (p.goesTo ?? addressOf(p)))
      })
    }
  })
}

test('a visitor who opens a student page is asked to sign in, and can', async ({ site }) => {
  await site.open('/dashboard')
  await expect(site.page).toHaveURL(/\/login/)
  await site.page.locator('input[type="email"]').fill('student@example.com')
  await site.page.locator('input[type="password"]').fill('made-up-password')
  await site.page.locator('button[type="submit"]').click()
  await expect(site.page).toHaveURL(/\/dashboard/)
  await expect(site.page.getByText('Sample problem').first()).toBeVisible()
})
