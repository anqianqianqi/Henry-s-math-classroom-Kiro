'use client'

/**
 * Shown in place of any page that throws while rendering.
 *
 * Without this file Next.js shows its own bare "Application error" text, in
 * English, with no way back. `reset` re-renders the page that failed.
 */

import { useEffect } from 'react'
import { PageError } from '@/components/ui/PageStatus'

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[page error]', error)
  }, [error])
  return <PageError onRetry={reset} />
}
