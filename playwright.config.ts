import { defineConfig } from '@playwright/test'
import { APP_PORT, APP_URL, DB_PORT, TEST_ENV } from './e2e/env.mjs'

/**
 * Page tests: the built site, a made-up database, and a real browser.
 *
 *   npm run test:pages     build, then open every page
 *   npx playwright test    the same without building again
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  globalSetup: './e2e/onlyMadeUp.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  expect: { timeout: 5_000 },
  use: {
    baseURL: APP_URL,
    timezoneId: 'America/New_York',
    locale: 'en-US',
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'node e2e/fake-db/server.mjs', port: DB_PORT },
    { command: `npx next start -H 127.0.0.1 -p ${APP_PORT}`, port: APP_PORT, env: TEST_ENV },
  ],
})
