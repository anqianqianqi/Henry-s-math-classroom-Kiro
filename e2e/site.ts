/** Opening pages as a made-up person, and deciding whether a page is broken. */

import { expect, test as base, type Page } from '@playwright/test'
import { APP_URL, DB_URL } from './env.mjs'
import { IDS } from './fake-db/rows.mjs'
import { sessionFor } from './fake-db/session.mjs'

export type Person = 'student' | 'teacher'

export interface Site {
  page: Page
  world: string
  /** Start with these widgets switched off, signed in as this person. */
  signIn: (who: Person, off?: string[]) => Promise<void>
  /** Open a page, wait until it stops loading, and return what is wrong with it. */
  open: (path: string) => Promise<string[]>
  /** Every row this test's copy of the database holds now. */
  rows: () => Promise<Record<string, unknown[]>>
}

const LOADING = '[aria-busy="true"], [role="status"][aria-live="polite"]:has(.animate-pulse)'

export const test = base.extend<{ site: Site }>({
  site: async ({ page, context }, use, info) => {
    const world = `${info.testId}-${info.retry}`
    let problems: string[] = []
    let waiting = 0
    let lastChange = Date.now()

    // Nothing but this computer. A blocked address is not a failure: pages must
    // cope without it, as they do for a student behind a strict network.
    await context.route(
      url => !['127.0.0.1', 'localhost'].includes(url.hostname) && /^https?:$/.test(url.protocol),
      route => route.abort(),
    )
    // The "How your home page works" card opens by itself on a first visit.
    await context.addInitScript(() => localStorage.setItem('home_guide_seen_v1', '1'))
    page.on('pageerror', err => problems.push(`error in the page: ${err.message}`))
    // What app/error.tsx says when a page breaks: the reason, for whoever fixes it.
    page.on('console', message => {
      if (message.type() === 'error' && /^\[(page|layout) error\]/.test(message.text())) problems.push(message.text().split('\n')[0])
    })
    page.on('request', () => { waiting++; lastChange = Date.now() })
    page.on('requestfailed', () => { waiting--; lastChange = Date.now() })
    page.on('requestfinished', () => { waiting--; lastChange = Date.now() })
    page.on('response', res => {
      if (res.status() >= 500) problems.push(`${res.request().method()} ${new URL(res.url()).pathname} answered ${res.status()}`)
    })

    async function settle() {
      const giveUp = Date.now() + 15_000
      while (Date.now() < giveUp) {
        // A request cut off by leaving the last page may never report its end.
        const still = Date.now() - lastChange
        const quiet = waiting <= 0 ? still > 250 : still > 3_000
        if (quiet && (await page.locator(LOADING).count().catch(() => 1)) === 0) return
        await page.waitForTimeout(50)
      }
      problems.push('still loading after 15 seconds')
    }

    await use({
      page,
      world,
      async signIn(who, off = []) {
        const reply = await fetch(`${DB_URL}/__test/world`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ world, off }),
        })
        expect(reply.ok).toBe(true)
        const session = sessionFor(IDS[who], `${who}@example.com`, world)
        const value = JSON.stringify([session.access_token, session.refresh_token, null, null, null])
        await context.addCookies([{ name: 'sb-127-auth-token', value: encodeURIComponent(value), url: APP_URL }])
      },
      async open(path) {
        problems = []
        waiting = 0
        const reply = await page.goto(path, { waitUntil: 'load' })
        if (reply && reply.status() >= 400) problems.push(`answered ${reply.status()}`)
        await settle()
        if (await page.getByText('This page didn’t load').count()) problems.push('shows "This page didn’t load"')
        return [...new Set(problems)]
      },
      async rows() {
        return (await fetch(`${DB_URL}/__test/world?world=${encodeURIComponent(world)}`)).json()
      },
    })
  },
})

export { expect }
