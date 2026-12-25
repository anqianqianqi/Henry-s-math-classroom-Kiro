'use client'

/**
 * "Do next": the student's to-do, top of the home page.
 *
 * Sits in the welcome card's left column, where the problem list used to be,
 * so the first thing a student reads after the greeting is what to work on.
 *
 * Built to invite a start rather than list a backlog: the week's progress on
 * top, ONE item shown large with a big button, then at most three more rows.
 * Everything else waits behind "+N more". A first look with a real account
 * showed ten comment rows stacked down the card, which read as a pile of
 * chores. Problems come first in the order from lib/dashboard/todo.ts; unread
 * comments and open questions follow them.
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { raiseVars, type PaperPalette } from '@/lib/ui/paperCard'
import type { TodoItem, TodoKind, WeekSummary } from '@/lib/dashboard/todo'
import type { StudentQuizListItem } from '@/lib/quiz/server'
import { isAnyTime } from '@/lib/quiz/core'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'

const KIND_LABEL: Record<TodoKind, TranslationKey> = {
  fix: 'dash.todoFix',
  today: 'dash.todoToday',
  late: 'dash.todoLate',
}
const KIND_MARK: Record<TodoKind, string> = { fix: '✏️', today: '🎯', late: '⏰' }

/** Rows shown under the big one before "+N more". */
const MORE_ROWS = 3

export interface DoNextComment { id: string; title: string; submissionId?: string }

export interface DoNextListProps {
  items: TodoItem[]
  /** Unread teacher comments on work not already in `items`. Shown after the problems. */
  newComments?: DoNextComment[]
  onOpenComment?: (c: DoNextComment) => void
  openBubbles: number
  week?: WeekSummary | null
  streak?: number
  palette: PaperPalette
  onOpenProblem: (id: string) => void
  onOpenBubbles: () => void
  onMoreProblems: () => void
}

interface Row {
  key: string
  mark: string
  label: string
  detail?: string | null
  title: string
  /** The teacher's words, quoted under the title. */
  note?: string
  action: string
  onClick: () => void
}

export function DoNextList({
  items, newComments = [], onOpenComment, openBubbles, week, streak = 0,
  palette, onOpenProblem, onOpenBubbles, onMoreProblems,
}: DoNextListProps) {
  const { t, language } = useLanguage()
  const router = useRouter()
  const { isOn } = useWidgets()
  const [expanded, setExpanded] = useState(false)
  const [quizzes, setQuizzes] = useState<StudentQuizListItem[]>([])

  // Open mock quizzes go first: they have a deadline. A failure just leaves them out.
  useEffect(() => {
    let cancelled = false
    fetch('/api/quiz', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (cancelled || !body?.quizzes) return
        setQuizzes((body.quizzes as StudentQuizListItem[]).filter(q => q.state === 'open' && q.attempt !== 'handedIn'
          // Open-any-time practice tests wait in Problems > Mock tests instead; started ones still show.
          && (!isAnyTime(q.closesAt) || q.attempt === 'inProgress')))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  // Noon, not midnight: a bare date parses as UTC and shows the day before west of Greenwich.
  const shortDate = (ds: string) => new Date(`${ds}T12:00:00`).toLocaleDateString(
    language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })

  const quizDate = (iso: string) => new Date(iso).toLocaleString(
    language === 'zh' ? 'zh-CN' : 'en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })

  const rows: Row[] = [
    ...(isOn('quizzes') ? quizzes : []).map(q => ({
      key: `quiz-${q.id}`,
      mark: '⏱️',
      label: t('quiz.todoLabel'),
      detail: t('quiz.todoDetail', { count: q.problemCount, minutes: q.minutes, date: quizDate(q.closesAt) }),
      title: q.title,
      action: q.attempt === 'inProgress' ? t('quiz.continue') : t('quiz.start'),
      onClick: () => router.push(`/quiz/${q.id}`),
    })),
    ...items.map(item => ({
      key: item.id,
      mark: KIND_MARK[item.kind],
      label: t(KIND_LABEL[item.kind]),
      detail: item.kind === 'fix'
        ? t('dash.todoFixMark', { points: item.points ?? 0, max: item.maxPoints ?? 0 })
        : item.kind === 'late'
          ? t('dash.todoLateDate', { date: shortDate(item.challenge_date) })
          : null,
      title: item.title,
      note: item.note,
      action: item.kind === 'fix' ? t('dash.todoFix') : t('dash.todoStart'),
      onClick: () => onOpenProblem(item.id),
    })),
    ...newComments.map(c => ({
      key: `comment-${c.id}`,
      mark: '💬',
      label: t('dash.newComment'),
      title: c.title,
      action: t('dash.todoRead'),
      onClick: () => onOpenComment?.(c),
    })),
    ...(openBubbles > 0 && isOn('ask') ? [{
      key: 'bubbles',
      mark: '🫧',
      label: t('nav.bubbleRoom'),
      title: t('dash.todoBubbles', { count: openBubbles }),
      action: t('dash.todoOpen'),
      onClick: onOpenBubbles,
    }] : []),
  ]

  const [hero, ...rest] = rows
  const shown = expanded ? rest : rest.slice(0, MORE_ROWS)
  const hidden = rest.length - MORE_ROWS
  const rowStyle = { backgroundColor: palette.chip, borderColor: palette.rule, ...raiseVars(palette) }
  const pct = week && week.set > 0 ? Math.round((week.handedIn / week.set) * 100) : 0

  return (
    <div>
      {/* ── This week: a bar that fills as work goes in, and the streak ── */}
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2 text-xs mb-1" style={{ color: palette.ink2 }}>
          <span className="font-semibold">
            {week && week.set > 0
              ? t('dash.weekProgress', { done: week.handedIn, set: week.set })
              : t('dash.weekNone')}
          </span>
          {streak > 0 && <span className="font-semibold whitespace-nowrap">{t('dash.streak', { days: streak })}</span>}
        </div>
        {week && week.set > 0 && (
          <div className="h-2 rounded-full overflow-hidden" style={{ background: palette.todo }}
            role="progressbar" aria-valuemin={0} aria-valuemax={week.set} aria-valuenow={week.handedIn}>
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: palette.doneInk }} />
          </div>
        )}
      </div>

      <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: palette.ink3 }}>
        {t('dash.doNext')}
      </p>

      {!hero ? (
        <div className="text-sm rounded-xl border px-4 py-4 text-center" style={{ backgroundColor: palette.chipDone, borderColor: palette.rule, color: palette.doneInk }}>
          <span className="text-3xl block mb-1" aria-hidden="true">🎉</span>
          <span className="font-semibold block">{t('dash.todoAllDone')}</span>
          <span className="text-xs block mt-0.5">{t(isOn('ask') ? 'dash.todoAllDoneHint' : 'dash.todoAllDoneHintNoAsk')}</span>
          <button type="button" onClick={onMoreProblems}
            className="mt-3 text-sm font-semibold px-4 py-1.5 rounded-full"
            style={{ background: palette.doneInk, color: palette.chipDone }}>
            {t('dash.todoPractice')} →
          </button>
        </div>
      ) : (
        <>
          {/* ── The one to do now, large ── */}
          <button
            type="button"
            onClick={hero.onClick}
            className="paper-raise text-left rounded-2xl px-4 py-4 border w-full mb-2"
            style={rowStyle}
          >
            <span className="block text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: palette.ink3 }}>
              {t('dash.nextUp')} · <span aria-hidden="true">{hero.mark} </span>{hero.label}
              {hero.detail && <span className="normal-case tracking-normal font-normal"> · {hero.detail}</span>}
            </span>
            <span className="block font-semibold text-lg leading-snug" style={{ color: palette.ink }}>{hero.title}</span>
            {hero.note && (
              <span className="block text-sm italic mt-1" style={{ color: palette.ink2 }}>
                {t('dash.teacherSays', { note: hero.note })}
              </span>
            )}
            <span className="block mb-3" />
            <span className="inline-block text-sm font-bold px-5 py-2 rounded-full"
              style={{ background: palette.doneInk, color: palette.chipDone }}>
              {hero.action} →
            </span>
          </button>

          {/* ── Then a few more, quietly ── */}
          {shown.length > 0 && (
            <ol className="flex flex-col gap-1.5">
              {shown.map(r => (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={r.onClick}
                    className="paper-raise text-left rounded-xl px-3 py-2 flex items-center gap-2.5 border w-full"
                    style={rowStyle}
                  >
                    <span className="shrink-0 text-base" aria-hidden="true">{r.mark}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-widest" style={{ color: palette.ink3 }}>
                        {r.label}{r.detail && <span className="normal-case tracking-normal font-normal"> · {r.detail}</span>}
                      </span>
                      <span className="block font-semibold text-sm truncate" style={{ color: palette.ink }}>{r.title}</span>
                      {r.note && (
                        <span className="block text-xs italic truncate" style={{ color: palette.ink2 }}>
                          {t('dash.teacherSays', { note: r.note })}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold" style={{ color: palette.ink2 }}>{r.action} →</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {hidden > 0 && (
            <button type="button" onClick={() => setExpanded(v => !v)}
              className="text-[11px] mt-2 pl-1 text-left block" style={{ color: palette.ink3 }}>
              {expanded ? `▲ ${t('dash.showLess')}` : `▼ ${t('dash.showMore', { count: hidden })}`}
            </button>
          )}
        </>
      )}
    </div>
  )
}
