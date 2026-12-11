'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageHeader } from '@/components/ui/PageHeader'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { ClassSchedule } from '@/components/ui/ClassSchedule'
import { useViewerZone } from '@/components/ui/useViewerZone'
import { SCHOOL_TIMEZONE } from '@/lib/utils/timezone'
import { PageError } from '@/components/ui/PageStatus'
import { fetchPageData, isUnauthorized } from '@/lib/net/fetchPageData'
import type { ClassesListData } from '@/lib/classes/classPagesServer'
import type { DerivedSlot } from '@/lib/classSchedule/derive'

interface Class {
  id: string
  name: string
  description: string | null
  timezone: string | null
  start_date: string
  end_date: string | null
  created_at: string
  created_by: string
  creator?: {
    full_name: string
    email: string
  }
}

export default function ClassesPage() {
  const [classes, setClasses] = useState<Class[]>([])
  /*
    When each class meets, derived from its upcoming sessions rather than read
    from classes.schedule — which no longer says anything, now that sessions are
    authored one at a time on the dashboard calendar. Keyed by class id.
  */
  const [meetings, setMeetings] = useState<Record<string, DerivedSlot[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isTeacher, setIsTeacher] = useState(false)
  const router = useRouter()
  const { t, language } = useLanguage()
  const { timezone: viewerTimezone } = useViewerZone()

  /*
    One request to /api/page-data/classes: the reader's role, their classes and
    when each meets (lib/classes/classPagesServer.ts). It used to be four or
    five browser queries, one after another. A failure is retried once, then
    shows the error screen with Try again.
  */
  const [loadFailed, setLoadFailed] = useState(false)

  async function loadClasses() {
    setLoadFailed(false)
    setLoading(true)
    try {
      const data = await fetchPageData<ClassesListData>('/api/page-data/classes')
      setIsTeacher(data.isTeacher)
      setClasses(data.classes as Class[])
      setMeetings(data.meetings)
      setLoading(false)
    } catch (err) {
      if (isUnauthorized(err)) { router.push('/login'); return }
      console.error('Load classes error:', err)
      setLoadFailed(true)
    }
  }

  useEffect(() => {
    loadClasses()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (loadFailed) {
    return <PageError onRetry={() => { void loadClasses() }} />
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
        <div className="max-w-6xl mx-auto">
          <div className="animate-pulse">
            <div className="h-8 bg-gray-200 rounded w-1/4 mb-8"></div>
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-32 bg-gray-200 rounded"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <PageHeader
        breadcrumbs={[{ label: t('nav.classes') }]}
        actions={isTeacher ? (
          <Button size="sm" onClick={() => router.push('/classes/new')}>
            <span className="sm:hidden">{t('class.new')}</span>
            <span className="hidden sm:inline">{t('class.createNew')}</span>
          </Button>
        ) : undefined}
        maxWidth="max-w-6xl"
      />
      <div className="max-w-6xl mx-auto p-4 sm:p-8">

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-6">
            {error}
          </div>
        )}

        {classes.length === 0 ? (
          <Card>
            <Card.Body>
              <div className="text-center py-12">
                <p className="text-gray-600 mb-4">{isTeacher ? t('class.noClasses') : t('class.notEnrolled')}</p>
                {isTeacher && (
                  <Button onClick={() => router.push('/classes/new')}>
                    {t('class.createFirst')}
                  </Button>
                )}
              </div>
            </Card.Body>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {classes.map(cls => (
              <Card key={cls.id} className="hover:shadow-lg transition-shadow cursor-pointer">
                <Card.Header>
                  <Card.Title>{cls.name}</Card.Title>
                </Card.Header>
                <Card.Body>
                  <p className="text-gray-600 text-sm mb-4 line-clamp-2">
                    {cls.description || t('class.noDescription')}
                  </p>
                  <div className="space-y-2 text-sm">
                    {meetings[cls.id]?.length > 0 && (
                      <div className="text-gray-500">
                        <span className="font-medium">{t('class.schedule')}</span>
                        <div className="mt-1 text-xs">
                          <ClassSchedule
                            slots={meetings[cls.id]}
                            classTimezone={cls.timezone ?? SCHOOL_TIMEZONE}
                            viewerTimezone={viewerTimezone}
                          />
                        </div>
                      </div>
                    )}
                    <p className="text-gray-500">
                      <span className="font-medium">{t('class.starts')}</span>{' '}
                      {new Date(cls.start_date).toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en-US')}
                    </p>
                  </div>
                </Card.Body>
                <Card.Footer>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => router.push(`/classes/${cls.id}`)}
                    className="w-full"
                  >
                    {t('class.viewClass')}
                  </Button>
                </Card.Footer>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
