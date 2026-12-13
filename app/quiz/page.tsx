'use client'

export const dynamic = 'force-dynamic'

/**
 * /quiz — mock quizzes.
 *   student   their quizzes: open ones first, then past ones with View score
 *   teacher   every quiz, with New quiz and Templates
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { PageHeader } from '@/components/ui/PageHeader'
import { ProblemsSwitch, waiting } from '@/components/ProblemsSwitch'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import type { StudentQuizListItem, TeacherQuizListItem } from '@/lib/quiz/server'
import { QuizRequestError, accentOf, num, quizFetch, when } from '@/components/quiz/shared'
import { isAnyTime } from '@/lib/quiz/core'

export default function QuizListPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const [student, setStudent] = useState<StudentQuizListItem[] | null>(null)
  const [teacher, setTeacher] = useState<TeacherQuizListItem[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    setFailed(null)
    quizFetch<{ quizzes: StudentQuizListItem[]; isTeacher: boolean }>('/api/quiz')
      .then(async r => {
        if (r.isTeacher) {
          const all = await quizFetch<{ quizzes: TeacherQuizListItem[] }>('/api/quiz?view=teacher')
          setTeacher(all.quizzes)
        } else setStudent(r.quizzes)
      })
      .catch(err => {
        if (err instanceof QuizRequestError && err.status === 401) { router.push('/login'); return }
        setFailed(err instanceof QuizRequestError ? err.code : 'server')
      })
  }, [router, nonce])

  if (failed) return <PageError onRetry={() => setNonce(n => n + 1)} />
  if (!student && !teacher) return <PageSkeleton variant="reading" />

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <PageHeader
        breadcrumbs={[{ label: t('quiz.title') }]}
        maxWidth="max-w-4xl"
        actions={teacher ? (
          <div className="flex gap-2">
            <Link href="/quiz/templates" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              {t('quiz.templates')}
            </Link>
            <Link href="/quiz/new" className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700">
              {t('quiz.newQuiz')}
            </Link>
          </div>
        ) : undefined}
      />
      <main className="mx-auto max-w-4xl px-4 py-6">
        {student && <ProblemsSwitch current="mock"
          openTests={student.filter(waiting).length} />}
        {teacher ? <TeacherList items={teacher} /> : <StudentList items={student!} />}
      </main>
    </div>
  )
}

function StudentList({ items }: { items: StudentQuizListItem[] }) {
  const { t, language } = useLanguage()
  if (items.length === 0) return <p className="rounded-2xl bg-white p-8 text-center text-gray-500">{t('quiz.listEmpty')}</p>
  return (
    <ul className="flex flex-col gap-3">
      {items.map(q => {
        const a = accentOf(q.accent)
        const action = q.attempt === 'handedIn' ? t('quiz.viewScore')
          : q.state === 'closed' ? (q.attempt === 'inProgress' ? t('quiz.viewScore') : t('quiz.missed'))
            : q.attempt === 'inProgress' ? t('quiz.continue') : t('quiz.start')
        const live = q.state === 'open' && q.attempt !== 'handedIn'
        const body = (
          <div className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className={`h-12 w-1.5 shrink-0 rounded-full ${a.band}`} />
            <div className="min-w-0 flex-1">
              {q.badge && <p className={`text-[10px] font-bold uppercase tracking-widest ${a.text}`}>{q.badge}</p>}
              <p className="truncate font-semibold text-gray-900">{q.title}</p>
              <p className="text-sm text-gray-500">
                {t('quiz.summary', { count: q.problemCount, minutes: q.minutes })} ·{' '}
                {q.state === 'open'
                  ? (isAnyTime(q.closesAt) ? t('quiz.openAnyTime') : t('quiz.openUntil', { date: when(q.closesAt, language) }))
                  : t('quiz.closedOn', { date: when(q.closesAt, language) })}
              </p>
            </div>
            {q.score != null && (
              <span className={`shrink-0 text-lg font-bold ${a.text}`}>{t('quiz.scoreOf', { score: num(q.score), max: num(q.maxScore) })}</span>
            )}
            <span className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-bold ${live ? `${a.solid} text-white` : 'bg-gray-100 text-gray-700'}`}>{action}</span>
          </div>
        )
        const missed = q.state === 'closed' && q.attempt === 'none'
        return <li key={q.id}>{missed ? <div className="opacity-60">{body}</div> : <Link href={`/quiz/${q.id}`}>{body}</Link>}</li>
      })}
    </ul>
  )
}

function TeacherList({ items }: { items: TeacherQuizListItem[] }) {
  const { t, language } = useLanguage()
  if (items.length === 0) return <p className="rounded-2xl bg-white p-8 text-center text-gray-500">{t('quiz.teacherEmpty')}</p>
  const stateLabel = { scheduled: t('quiz.stateScheduled'), open: t('quiz.stateOpen'), closed: t('quiz.stateClosed') }
  const stateCls = { scheduled: 'bg-gray-100 text-gray-700', open: 'bg-emerald-100 text-emerald-800', closed: 'bg-slate-100 text-slate-600' }
  return (
    <ul className="flex flex-col gap-3">
      {items.map(q => {
        const a = accentOf(q.accent)
        return (
          <li key={q.id}>
            <Link href={`/quiz/${q.id}`} className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm hover:border-gray-300">
              <div className={`h-12 w-1.5 shrink-0 rounded-full ${a.band}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-gray-900">{q.title}</p>
                <p className="text-sm text-gray-500">{t('quiz.summary', { count: q.problemCount, minutes: q.minutes })}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {q.openToAll && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{t('quiz.openToAll')}</span>}
                  {!q.openToAll && q.classes.length === 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{t('quiz.stateNone')}</span>}
                  {q.classes.map(c => (
                    <span key={c.classId} className={`rounded-full px-2 py-0.5 text-xs ${stateCls[c.state]}`}
                      title={`${when(c.opensAt, language)} – ${when(c.closesAt, language)}`}>
                      {c.name} · {stateLabel[c.state]}
                    </span>
                  ))}
                </div>
              </div>
              <div className="shrink-0 text-right text-sm">
                <p className="font-semibold text-gray-900">{t('quiz.handedInCount', { count: q.handedIn })}</p>
                {q.avgScore != null && <p className="text-gray-500">{t('quiz.average', { score: num(q.avgScore) })}</p>}
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
