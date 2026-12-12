'use client'

export const dynamic = 'force-dynamic'

/** /quiz/new — a teacher builds a quiz on the site. Problem Studio can do the same. */

import { useRouter } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { QuizSetup } from '@/components/quiz/QuizSetup'

export default function NewQuizPage() {
  const { t } = useLanguage()
  const router = useRouter()
  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <PageHeader breadcrumbs={[{ label: t('quiz.title'), href: '/quiz' }, { label: t('quiz.newQuiz') }]} maxWidth="max-w-5xl" />
      <main className="mx-auto max-w-5xl px-4 py-5">
        <QuizSetup detail={null} onSaved={id => router.replace(`/quiz/${id}`)} />
      </main>
    </div>
  )
}
