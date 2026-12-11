'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { safeNextPath } from '@/lib/auth/emailLinks'

function CallbackHandler() {
  const { t } = useLanguage()
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const code = searchParams.get('code')
    const tokenHash = searchParams.get('token_hash')
    const type = searchParams.get('type')
    const next = safeNextPath(searchParams.get('next'))

    // Sign-up and password-reset emails link here with a token_hash (see
    // lib/auth/emailLinks.ts). Verifying it in the browser goes through this
    // site's own /sb route, so it works where Supabase's address is blocked.
    if (tokenHash && (type === 'signup' || type === 'recovery' || type === 'email')) {
      supabase.auth.verifyOtp({ token_hash: tokenHash, type }).then(({ error }) => {
        if (error) {
          console.error('[auth/callback] verifyOtp error:', error)
          setFailed(true)
          return
        }
        router.replace(next)
      })
    } else if (code) {
      supabase.auth.exchangeCodeForSession(code).then(() => {
        router.push(next)
      })
    } else {
      router.push(next)
    }
  }, [])

  if (failed) {
    const isRecovery = searchParams.get('type') === 'recovery'
    return (
      <div className="text-center space-y-3 px-4">
        <p className="text-gray-700">{t('auth.linkExpired')}</p>
        <a href={isRecovery ? '/forgot-password' : '/login'} className="text-blue-600 hover:underline">
          {isRecovery ? t('auth.sendResetLink') : t('auth.signIn')}
        </a>
      </div>
    )
  }

  return <p className="text-gray-600">{t('auth.signingIn')}</p>
}

export default function AuthCallback() {
  const { t } = useLanguage()
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Suspense fallback={<p className="text-gray-600">{t('status.loading')}</p>}>
        <CallbackHandler />
      </Suspense>
    </div>
  )
}
