'use client'

/**
 * The last line: an error in the root layout itself, which app/error.tsx cannot
 * catch because it renders inside that layout. It has to bring its own <html>
 * and its own LanguageProvider, so the message is still in the reader's
 * language. Try again reloads the page, since the layout has to start over.
 */

import { LanguageProvider } from '@/lib/i18n/LanguageProvider'
import { PageError } from '@/components/ui/PageStatus'
import './globals.css'

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  console.error('[layout error]', error)
  return (
    <html lang="en">
      <body>
        <LanguageProvider>
          <PageError onRetry={() => window.location.reload()} />
        </LanguageProvider>
      </body>
    </html>
  )
}
