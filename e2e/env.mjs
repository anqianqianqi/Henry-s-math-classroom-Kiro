/**
 * The only settings the page tests ever run with.
 *
 * Every address is this computer and every key is made up, so a page test can
 * never reach the live database, send an email or spend AI money. They are set
 * on the build too, because Next.js writes NEXT_PUBLIC_ values into the code it
 * builds; and they win over any .env.local, so a developer's real keys stay out.
 */
export const APP_PORT = 3210
export const DB_PORT = 54399
export const APP_URL = `http://127.0.0.1:${APP_PORT}`
export const DB_URL = `http://127.0.0.1:${DB_PORT}`

export const TEST_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: DB_URL,
  NEXT_PUBLIC_SUPABASE_BROWSER_URL: '',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'made-up-anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'made-up-service-key',
  NEXT_PUBLIC_APP_URL: APP_URL,
  OPENAI_API_KEY: '',
  DEEPL_API_KEY: '',
  GOOGLE_TRANSLATE_API_KEY: '',
  RESEND_API_KEY: 're_made_up',
  RESEND_FROM_EMAIL: 'Test <test@example.com>',
  CRON_SECRET: 'made-up-cron-secret',
  BOOTSTRAP_SECRET: 'made-up-bootstrap-secret',
  STUDIO_ENABLED: '1',
  STUDIO_IMPORT_KEY: '',
  STUDIO_IMPORT_TEACHER: '',
  NEXT_TELEMETRY_DISABLED: '1',
}
