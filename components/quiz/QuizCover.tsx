'use client'

/**
 * The cover page a student sees before pressing Start, laid out like a paper
 * contest booklet: our logo and name, the test name in big letters, the date,
 * then numbered instructions worded for this quiz's size, time, scoring and
 * answer kind (AMC 8, AMC 10, AMC 12, AIME or any custom template).
 */

import type { ReactNode } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { contestName, coverLines } from '@/lib/quiz/cover'
import { isAnyTime } from '@/lib/quiz/core'
import type { StudentQuizView } from '@/lib/quiz/server'
import { num, when } from './shared'

/** Line-art polyhedron for the cover's right side; drawn here, not copied from any booklet. */
function CoverArt() {
  const hatch = (id: string, angle: number) => (
    <pattern id={id} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
      <line x1="0" y1="0" x2="0" y2="9" stroke="currentColor" strokeWidth="2.2" />
    </pattern>
  )
  return (
    <svg viewBox="0 0 300 300" aria-hidden="true" className="h-full w-full text-gray-200">
      <defs>{hatch('qc-h1', 35)}{hatch('qc-h2', -40)}{hatch('qc-h3', 80)}</defs>
      <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round">
        <polygon points="150,10 280,85 280,215 150,290 20,215 20,85" />
        <polygon points="150,10 210,120 90,120" fill="url(#qc-h1)" />
        <polygon points="90,120 210,120 150,220" />
        <polygon points="210,120 280,215 150,220" fill="url(#qc-h2)" />
        <polygon points="20,215 90,120 150,220" fill="url(#qc-h3)" />
        <polyline points="20,85 90,120" />
        <polyline points="280,85 210,120" />
        <polyline points="150,220 150,290" />
      </g>
    </svg>
  )
}

export function QuizCover({ view, children }: { view: StudentQuizView; children: ReactNode }) {
  const { t, language } = useLanguage()
  const q = view.quiz
  const name = contestName(q.title, q.badge)
  const points = (n: number) => (n === 1 ? t('quiz.cover.pointOne') : t('quiz.cover.pointMany', { n: num(n) }))
  const lines = coverLines({ ...q, format: view.format })
  const today = new Date(view.serverNow).toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })
  const closes = when(view.closesAt, language)
  const anyTime = isAnyTime(view.closesAt)

  return (
    <div className="min-h-screen bg-gray-100 px-3 py-6 sm:py-10">
      <article className="mx-auto max-w-3xl bg-white px-4 py-6 shadow-md sm:px-10 sm:py-10">
        {/* Title box */}
        <header className="relative overflow-hidden border-[3px] border-gray-900 px-5 py-6 sm:px-8 sm:py-8">
          <div className="pointer-events-none absolute -right-10 top-1/2 h-[120%] w-3/5 -translate-y-1/2 opacity-80 sm:-right-4 sm:w-1/2">
            <CoverArt />
          </div>
          <div className="relative">
            <div className="flex items-center gap-3">
              <img src="/henry-math-logo.png" alt="" width={64} height={64} className="h-12 w-12 rounded-full sm:h-16 sm:w-16" />
              <p className="text-2xl font-black leading-none tracking-tight text-gray-900 sm:text-4xl">{t('auth.appName')}</p>
            </div>
            <p className="mt-3 font-serif text-base italic text-gray-800 sm:ml-[76px]">{q.title}</p>

            <p className="mt-6 text-lg text-gray-900 sm:text-xl">{t('quiz.cover.mock')}</p>
            <p className="text-5xl font-black leading-none tracking-tight text-gray-900 sm:text-7xl">{name || q.title}</p>

            <p className="mt-6 text-lg text-gray-900 sm:text-xl">{today}</p>
            <p className="text-base text-gray-700 sm:text-lg">{anyTime ? t('quiz.cover.anyTime') : t('quiz.cover.handInBy', { date: closes })}</p>
          </div>
        </header>

        {/* Instructions */}
        <section className="mt-8 font-serif text-gray-900">
          <h2 className="text-center text-lg font-bold tracking-wide">{t('quiz.cover.instructions')}</h2>
          <ol className="mt-4 list-decimal space-y-1.5 pl-6 text-[15px] leading-snug sm:text-base">
            {lines.map(line => {
              const params = { ...line.params }
              for (const k of ['right', 'blank', 'wrong'] as const) {
                if (typeof params[k] === 'number') params[k] = points(params[k] as number)
              }
              return (
                <li key={line.key} className={line.bold ? 'font-bold' : undefined}>
                  {t(line.key as TranslationKey, params)}
                </li>
              )
            })}
          </ol>
          <p className="mt-4 pl-6 text-xs leading-snug text-gray-600">{anyTime ? t('quiz.cover.finePrintAnyTime') : t('quiz.cover.finePrint', { date: closes })}</p>
        </section>

        <div className="mt-8">{children}</div>
      </article>
    </div>
  )
}
