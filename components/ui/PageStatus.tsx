'use client'

/**
 * What a page shows while its data is on the way, and when it could not get it.
 *
 * Before these, most pages showed a centred "Loading…" and, if a request failed,
 * either stayed on it forever or rendered empty — a blank screen a student in
 * China could not tell apart from "there is nothing here". The skeleton keeps
 * the page's shape so it does not jump when data lands, and the error screen
 * always offers a way forward.
 */

import { useLanguage } from '@/lib/i18n/LanguageProvider'

/** A grey placeholder block. */
export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-gray-200/70 ${className}`} />
}

/**
 * A generic page skeleton: a header bar, a large card, and a grid of tiles.
 * `variant="reading"` is a single tall column, for a problem page.
 */
export function PageSkeleton({ variant = 'dashboard' }: { variant?: 'dashboard' | 'reading' }) {
  const { t } = useLanguage()
  return (
    <div
      className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">{t('status.loading')}</span>
      <div className="bg-white/80 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8 flex justify-between items-center">
          <SkeletonBlock className="h-7 w-40" />
          <div className="flex gap-3">
            <SkeletonBlock className="h-8 w-8 rounded-full" />
            <SkeletonBlock className="h-8 w-20" />
          </div>
        </div>
      </div>
      {variant === 'reading' ? (
        <main className="max-w-4xl mx-auto px-4 py-8 sm:px-6 lg:px-8 space-y-4">
          <SkeletonBlock className="h-8 w-2/3" />
          <SkeletonBlock className="h-4 w-1/3" />
          <SkeletonBlock className="h-[55vh] w-full" />
          <SkeletonBlock className="h-32 w-full" />
        </main>
      ) : (
        <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
          <SkeletonBlock className="h-64 w-full mb-8" />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-32" />
            ))}
          </div>
        </main>
      )}
    </div>
  )
}

/**
 * The friendly error screen, with Try again and a way home.
 *
 * `onRetry` re-runs the page's own load, so a retry does not lose anything the
 * reader typed elsewhere on the page — unlike a full reload.
 */
export function PageError({
  onRetry,
  showHome = true,
}: {
  onRetry: () => void
  showHome?: boolean
}) {
  const { t } = useLanguage()
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10 flex items-center justify-center px-4">
      <div role="alert" className="max-w-md w-full rounded-3xl bg-white/90 shadow-lg p-8 text-center">
        <div className="text-5xl mb-4" aria-hidden="true">🌧️</div>
        <h1 className="text-xl font-bold text-gray-900 mb-2">{t('status.pageErrorTitle')}</h1>
        <p className="text-gray-600 mb-6">
          {offline ? t('status.pageErrorOffline') : t('status.pageErrorBody')}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={onRetry}
            className="px-6 py-3 rounded-xl bg-primary-600 text-white font-semibold hover:bg-primary-700 transition-colors"
          >
            {t('action.retry')}
          </button>
          {showHome && (
            <a
              href="/dashboard"
              className="px-6 py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200 transition-colors"
            >
              {t('status.backToDashboard')}
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
