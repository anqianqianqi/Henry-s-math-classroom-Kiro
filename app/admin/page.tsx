'use client'

/**
 * Admin home: the teacher's to-do counts and tools, on their own page.
 * The same panel is the lower half of a teacher's dashboard.
 */

export const dynamic = 'force-dynamic'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { AdminTeacherHome } from '@/components/admin/AdminTeacherHome'
import { AdminToolSearch } from '@/components/admin/AdminHeader'

export default function AdminHomePage() {
  const { t } = useLanguage()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [allowed, setAllowed] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      const { data: roles } = await supabase
        .from('user_roles')
        .select('roles!inner(name)')
        .eq('user_id', user.id)
        .is('class_id', null)
      const isStaff = (roles as any[] | null)?.some(r =>
        r.roles?.name === 'teacher' || r.roles?.name === 'administrator',
      )
      if (cancelled) return
      if (!isStaff) { router.push('/dashboard'); return }
      setAllowed(true)
    })()
    return () => { cancelled = true }
  }, [supabase, router])

  if (!allowed) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-500">
        {t('status.loading')}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader breadcrumbs={[{ label: t('adminHome.title') }]} maxWidth="max-w-5xl" actions={<AdminToolSearch />} />
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-bold text-gray-900">{t('adminHome.title')}</h1>
        <p className="text-gray-500 mt-1 mb-8">{t('adminHome.subtitle')}</p>
        <AdminTeacherHome />
      </main>
    </div>
  )
}
