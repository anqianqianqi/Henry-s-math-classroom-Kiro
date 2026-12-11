'use client'

export const dynamic = 'force-dynamic'

/**
 * /progress — how a student is doing, and for a teacher, how each class is.
 *
 *   student                 their own Progress
 *   teacher                 Class progress (one row per student)
 *   teacher ?student=<id>   that student's Progress, the same view they see
 *
 * One request to /api/page-data/progress, like the dashboard.
 */

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { fetchPageData, isUnauthorized } from '@/lib/net/fetchPageData'
import type { StudentProgressData } from '@/lib/progress/progressServer'
import { StudentProgressView } from '@/components/progress/StudentProgressView'
import { ClassOverview } from '@/components/progress/ClassOverview'

export default function ProgressPage() {
  const { t, language } = useLanguage()
  const router = useRouter()
  const params = useSearchParams()
  const student = params.get('student')
  const [data, setData] = useState<StudentProgressData | null>(null)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    const q = new URLSearchParams({ lang: language })
    if (student) q.set('student', student)
    fetchPageData<StudentProgressData>(`/api/page-data/progress?${q}`, { signal: controller.signal })
      .then(setData)
      .catch(err => {
        if (err?.name === 'AbortError') return
        if (isUnauthorized(err)) { router.push('/login'); return }
        setFailed(true)
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student, language, nonce])

  if (failed) return <PageError onRetry={() => { setData(null); setNonce(n => n + 1) }} />
  if (!data) return <PageSkeleton variant="reading" />

  const teacherHome = data.isTeacher && !data.viewingAsTeacher

  const crumbs = data.viewingAsTeacher
    ? [{ label: t('progress.classTitle'), href: '/progress' }, { label: t('progress.titleFor', { name: data.student.name }) }]
    : [{ label: teacherHome ? t('progress.classTitle') : t('progress.title') }]

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader breadcrumbs={crumbs} maxWidth="max-w-5xl" />
      <main className="max-w-5xl mx-auto px-4 py-6 sm:px-6">
        {teacherHome
          ? <ClassOverview classes={data.classes} />
          : <StudentProgressView data={data} />}
      </main>
    </div>
  )
}
