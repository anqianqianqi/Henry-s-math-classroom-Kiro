/** Builds the site for the page tests, with made-up settings only (env.mjs). */
import { spawnSync } from 'node:child_process'
import { TEST_ENV } from './env.mjs'

const result = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, ...TEST_ENV },
})
process.exit(result.status ?? 1)
