'use client'

/**
 * "Preview as student": the teacher goes through the quiz exactly as a
 * student would (cover page, Start, the clock, A–E or number boxes, Hand in),
 * then sees which answers were right. Nothing is sent to the server, so no
 * attempt is recorded and the clock is the device's own.
 */

import { useMemo, useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { markAttempt } from '@/lib/quiz/core'
import { answerFormat } from '@/lib/quiz/cover'
import type { StudentQuizView, TeacherQuizDetail } from '@/lib/quiz/server'
import { QuizCover } from './QuizCover'
import { TakeQuiz } from './StudentQuiz'
import { QuizProblem, accentOf, num } from './shared'

type Stage = { at: 'cover' } | { at: 'taking'; view: StudentQuizView } | { at: 'done'; given: Record<number, string | null> }

export function QuizPreview({ detail, onExit }: { detail: TeacherQuizDetail; onExit: () => void }) {
  const { t } = useLanguage()
  const [stage, setStage] = useState<Stage>({ at: 'cover' })
  const a = accentOf(detail.quiz.accent)

  const base = useMemo<StudentQuizView>(() => {
    const now = new Date()
    const later = new Date(now.getTime() + 7 * 24 * 3600_000)
    return {
      quiz: detail.quiz,
      opensAt: now.toISOString(),
      closesAt: later.toISOString(),
      state: 'open',
      attempt: 'none',
      serverNow: now.toISOString(),
      format: answerFormat(detail.problems),
    }
  }, [detail])

  function start() {
    const now = new Date()
    setStage({
      at: 'taking',
      view: {
        ...base,
        attempt: 'inProgress',
        serverNow: now.toISOString(),
        deadlineAt: new Date(now.getTime() + detail.quiz.minutes * 60_000).toISOString(),
        problems: detail.problems.map(({ bankId: _b, answer: _a, tagIds: _t, ...p }) => p),
        answers: {},
      },
    })
  }

  if (stage.at === 'taking') {
    return <TakeQuiz view={stage.view} onDone={onExit}
      preview={{ onExit, onFinish: given => setStage({ at: 'done', given }) }} />
  }

  if (stage.at === 'done') {
    const marked = markAttempt(detail.problems, stage.given, detail.quiz.scoring)
    const pct = marked.maxScore > 0 ? Math.round((marked.score / marked.maxScore) * 100) : 0
    return (
      <div className="min-h-screen bg-gray-50 pb-24">
        <div className={`${a.band} px-4 pb-10 pt-6 text-white`}>
          <div className="mx-auto flex max-w-3xl items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-widest opacity-90">{t('quiz.previewBadge')}</p>
              <h1 className="text-2xl font-bold">{detail.quiz.title}</h1>
            </div>
            <button type="button" onClick={onExit}
              className="shrink-0 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold hover:bg-white/30">
              {t('quiz.previewExit')}
            </button>
          </div>
        </div>
        <main className="mx-auto -mt-6 max-w-3xl px-4">
          <section className="rounded-3xl bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold text-gray-500">{t('quiz.yourScore')}</p>
            <p className={`mt-1 text-5xl font-bold ${a.text}`}>
              {t('quiz.scoreOf', { score: num(marked.score), max: num(marked.maxScore) })}
            </p>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100">
              <div className={`h-full rounded-full ${a.band}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-gray-700">{t('quiz.counts', { right: marked.right, wrong: marked.wrong, blank: marked.blank })}</p>
            <p className="mt-1 text-sm text-gray-500">{t('quiz.previewNothingSaved')}</p>
            <button type="button" onClick={() => setStage({ at: 'cover' })}
              className={`mt-4 rounded-xl ${a.solid} px-4 py-2 text-sm font-bold text-white`}>
              {t('quiz.previewAgain')}
            </button>
          </section>
          <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900">{t('quiz.eachProblem')}</h2>
            <ol className="mt-3 flex flex-col divide-y divide-gray-100">
              {detail.problems.map((p, i) => <DoneRow key={p.position} n={i + 1} problem={p}
                given={stage.given[p.position] ?? null} mark={marked.each[p.position]} />)}
            </ol>
          </section>
        </main>
      </div>
    )
  }

  return (
    <QuizCover view={base}>
      <div className="mx-auto max-w-sm">
        <button type="button" onClick={start}
          className={`w-full rounded-2xl ${a.solid} py-4 text-lg font-bold text-white transition-colors`}>
          {t('quiz.startButton')}
        </button>
        <p className="mt-3 text-center text-xs text-gray-500">{t('quiz.previewNothingSaved')}</p>
        <button type="button" onClick={onExit}
          className="mt-2 block w-full text-center text-sm text-gray-500 hover:text-gray-700">
          {t('quiz.previewExit')}
        </button>
      </div>
    </QuizCover>
  )
}

function DoneRow({ n, problem, given, mark }: {
  n: number
  problem: TeacherQuizDetail['problems'][number]
  given: string | null
  mark: 'right' | 'wrong' | 'blank'
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const m = mark === 'right'
    ? { icon: '✓', cls: 'bg-emerald-100 text-emerald-700', label: t('quiz.markRight') }
    : mark === 'wrong'
      ? { icon: '✗', cls: 'bg-red-100 text-red-700', label: t('quiz.markWrong') }
      : { icon: '–', cls: 'bg-gray-100 text-gray-500', label: t('quiz.blank') }
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${m.cls}`}
          aria-label={m.label}>{m.icon}</span>
        <span className="w-6 shrink-0 text-sm font-semibold text-gray-500">{n}</span>
        <span className="min-w-0 flex-1 text-sm text-gray-800">
          {t('quiz.yourAnswer', { answer: given ?? t('quiz.blank') })}
          {mark !== 'right' && (
            <span className="ml-3 font-semibold text-gray-900">{t('quiz.rightAnswer', { answer: problem.answer || '—' })}</span>
          )}
        </span>
        <button type="button" onClick={() => setOpen(!open)}
          className="shrink-0 text-xs font-semibold text-gray-500 hover:text-gray-800">
          {open ? t('quiz.hideProblem') : t('quiz.showProblem')}
        </button>
      </div>
      {open && <div className="mt-3"><QuizProblem problem={problem} /></div>}
    </li>
  )
}
