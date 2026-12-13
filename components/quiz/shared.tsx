'use client'

/**
 * Small pieces every quiz screen uses: the template's accent colours, the
 * problem itself, times and dates, and the request helper for /api/quiz.
 */

import { readStoredHenryProblem } from '@/lib/henryproblem'
import { HenryProblemSheet } from '@/components/HenryProblemSheet'
import { MathText } from '@/lib/mathtext'
import type { TranslationKey } from '@/lib/i18n/catalog'
import type { NumberType } from '@/lib/quiz/core'
import { useLanguage } from '@/lib/i18n/LanguageProvider'

/** Tailwind classes per template accent; full strings so the build keeps them. */
export const ACCENT_STYLE: Record<string, { band: string; soft: string; ring: string; text: string; solid: string }> = {
  blue: { band: 'bg-blue-600', soft: 'bg-blue-50', ring: 'ring-blue-500 border-blue-500', text: 'text-blue-700', solid: 'bg-blue-600 hover:bg-blue-700' },
  red: { band: 'bg-red-600', soft: 'bg-red-50', ring: 'ring-red-500 border-red-500', text: 'text-red-700', solid: 'bg-red-600 hover:bg-red-700' },
  green: { band: 'bg-emerald-600', soft: 'bg-emerald-50', ring: 'ring-emerald-500 border-emerald-500', text: 'text-emerald-700', solid: 'bg-emerald-600 hover:bg-emerald-700' },
  purple: { band: 'bg-violet-600', soft: 'bg-violet-50', ring: 'ring-violet-500 border-violet-500', text: 'text-violet-700', solid: 'bg-violet-600 hover:bg-violet-700' },
  orange: { band: 'bg-orange-500', soft: 'bg-orange-50', ring: 'ring-orange-500 border-orange-500', text: 'text-orange-700', solid: 'bg-orange-500 hover:bg-orange-600' },
  teal: { band: 'bg-teal-600', soft: 'bg-teal-50', ring: 'ring-teal-500 border-teal-500', text: 'text-teal-700', solid: 'bg-teal-600 hover:bg-teal-700' },
}
export const accentOf = (name: string) => ACCENT_STYLE[name] || ACCENT_STYLE.blue

export const ACCENT_LABEL: Record<string, TranslationKey> = {
  blue: 'quiz.accentBlue', red: 'quiz.accentRed', green: 'quiz.accentGreen',
  purple: 'quiz.accentPurple', orange: 'quiz.accentOrange', teal: 'quiz.accentTeal',
}

export const NUMBER_HINT: Record<NumberType, TranslationKey> = {
  integer: 'quiz.hintInteger', aime: 'quiz.hintAime', decimal: 'quiz.hintDecimal', fraction: 'quiz.hintFraction',
}

export const NUMBER_TYPE_LABEL: Record<NumberType, TranslationKey> = {
  integer: 'quiz.typeInteger', aime: 'quiz.typeAime', decimal: 'quiz.typeDecimal', fraction: 'quiz.typeFraction',
}

/** 1:05:09 or 12:07. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function when(iso: string, language: string): string {
  return new Date(iso).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

/** Numbers like 1.5 stay short; 6 shows as 6. */
export const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

export class QuizRequestError extends Error {
  constructor(public code: string, public status: number) { super(code) }
}

export async function quizFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  let body: any = null
  try { body = await res.json() } catch { /* empty */ }
  if (!res.ok) throw new QuizRequestError(String(body?.error || `http${res.status}`), res.status)
  return body as T
}

export interface ProblemLike {
  title: string
  description: string | null
  imageUrl: string | null
  henryproblem: unknown
}

/** The problem as the worksheet draws it, or its plain text and picture. */
export function QuizProblem({ problem }: { problem: ProblemLike }) {
  const sheet = readStoredHenryProblem(problem.henryproblem)
  if (sheet) return <HenryProblemSheet problem={sheet.problem} graphUrl={problem.imageUrl} zoomable />
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      {problem.description && <MathText text={problem.description} className="block leading-relaxed text-gray-900" />}
      {problem.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={problem.imageUrl} alt={problem.title} className="mt-3 max-h-96 w-auto rounded border border-gray-200" />
      )}
    </div>
  )
}

/**
 * The problem as a contest paper prints it, for the timed quiz: no worksheet
 * banner, title, score or tags, only the wording in the reader's language
 * (EN / 中文 in the top bar switches it) and the diagram, over a faint
 * "Henry's Math" watermark.
 */
export function TestProblem({ problem, number }: { problem: ProblemLike; number: number }) {
  const { language, t } = useLanguage()
  const sheet = readStoredHenryProblem(problem.henryproblem)
  const en = sheet?.problem.english.trim() || ''
  const zh = sheet?.problem.chinese.trim() || ''
  const text = sheet ? (language === 'zh' ? zh || en : en || zh) : (problem.description || '')
  const graph = sheet ? (sheet.problem.mode === 'graph' ? problem.imageUrl : null) : problem.imageUrl
  return (
    <div className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white px-5 py-6 sm:px-8 sm:py-8">
      <div aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex select-none items-center justify-center">
        <span className="-rotate-[24deg] whitespace-nowrap text-6xl font-bold tracking-wide text-gray-900 opacity-[0.045] sm:text-8xl">
          {t('quiz.watermark')}
        </span>
      </div>
      <div className="relative flex gap-3 text-lg leading-relaxed text-gray-900">
        <span className="shrink-0 font-bold">{number}.</span>
        <div className="min-w-0 flex-1">
          {text && <MathText text={text} className="block" />}
          {graph && (
            <a href={graph} target="_blank" rel="noopener noreferrer" className="mt-4 block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={graph} alt={problem.title} className="mx-auto max-h-[28rem] w-auto max-w-full" />
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
