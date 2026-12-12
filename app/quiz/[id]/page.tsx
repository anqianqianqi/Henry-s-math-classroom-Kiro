'use client'

export const dynamic = 'force-dynamic'

/**
 * /quiz/<id>
 *   student   start, take the quiz with its clock, then View score
 *   teacher   Setup / Live / Results
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { StudentQuizView, TeacherQuizDetail } from '@/lib/quiz/server'
import { QuizRequestError, quizFetch } from '@/components/quiz/shared'
import { StudentQuiz } from '@/components/quiz/StudentQuiz'
import { TeacherQuiz } from '@/components/quiz/TeacherQuiz'

type Loaded = { role: 'student'; view: StudentQuizView } | { role: 'teacher'; detail: TeacherQuizDetail }

export default function QuizPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const { language } = useLanguage()
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    setFailed(false)
    quizFetch<Loaded>(`/api/quiz/${params.id}?lang=${language}`)
      .then(setData)
      .catch(err => {
        if (err instanceof QuizRequestError && err.status === 401) { router.push('/login'); return }
        if (err instanceof QuizRequestError && err.status === 404) { router.replace('/quiz'); return }
        setFailed(true)
      })
  }, [params.id, language, nonce, router])

  const reload = () => setNonce(n => n + 1)
  if (failed) return <PageError onRetry={reload} />
  if (!data) return <PageSkeleton variant="reading" />
  return data.role === 'teacher'
    ? <TeacherQuiz detail={data.detail} onReload={reload} />
    : <StudentQuiz initial={data.view} onReload={reload} />
}
