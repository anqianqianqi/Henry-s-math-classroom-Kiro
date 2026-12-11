'use client'

/**
 * "Do next": the student's to-do, top of the home page.
 *
 * Sits in the welcome card's left column, where the problem list used to be,
 * so the first thing a student reads after the greeting is what to work on.
 * The order comes from lib/dashboard/todo.ts; this only draws it.
 */

import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TranslationKey } from '@/lib/i18n/catalog'
import { raiseVars, type PaperPalette } from '@/lib/ui/paperCard'
import type { TodoItem, TodoKind } from '@/lib/dashboard/todo'

const KIND_LABEL: Record<TodoKind, TranslationKey> = {
  fix: 'dash.todoFix',
  today: 'dash.todoToday',
  late: 'dash.todoLate',
}
const KIND_MARK: Record<TodoKind, string> = { fix: '✏️', today: '🎯', late: '⏰' }

export interface DoNextComment { id: string; title: string; submissionId?: string }

export interface DoNextListProps {
  items: TodoItem[]
  /** Unread teacher comments on work not already in `items`. Shown first. */
  newComments?: DoNextComment[]
  onOpenComment?: (c: DoNextComment) => void
  openBubbles: number
  palette: PaperPalette
  onOpenProblem: (id: string) => void
  onOpenBubbles: () => void
  onMoreProblems: () => void
}

export function DoNextList({
  items, newComments = [], onOpenComment, openBubbles, palette, onOpenProblem, onOpenBubbles, onMoreProblems,
}: DoNextListProps) {
  const { t, language } = useLanguage()

  // Noon, not midnight: a bare date parses as UTC and shows the day before west of Greenwich.
  const shortDate = (ds: string) => new Date(`${ds}T12:00:00`).toLocaleDateString(
    language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })

  const rowStyle = { backgroundColor: palette.chip, borderColor: palette.rule, ...raiseVars(palette) }
  const empty = items.length === 0 && newComments.length === 0 && openBubbles === 0

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: palette.ink3 }}>
        {t('dash.doNext')}
      </p>
      <p className="text-xs mb-2" style={{ color: palette.ink2 }}>{t('dash.doNextHint')}</p>

      {empty ? (
        <div className="text-sm rounded-xl border px-4 py-3" style={{ backgroundColor: palette.chipDone, borderColor: palette.rule, color: palette.doneInk }}>
          <span className="text-2xl block mb-1" aria-hidden="true">🎉</span>
          <span className="font-semibold block">{t('dash.todoAllDone')}</span>
          <span className="text-xs block mt-0.5">{t('dash.todoAllDoneHint')}</span>
          <button type="button" onClick={onMoreProblems} className="text-xs mt-2 underline">
            {t('dash.todoPractice')} →
          </button>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {newComments.map(c => (
            <li key={`comment-${c.id}`}>
              <button
                type="button"
                onClick={() => onOpenComment?.(c)}
                className="paper-raise text-left rounded-xl px-3 py-2.5 flex items-center gap-3 border w-full"
                style={rowStyle}
              >
                <span className="shrink-0 text-lg" aria-hidden="true">💬</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-widest mb-0.5" style={{ color: palette.ink3 }}>
                    {t('dash.newComment')}
                  </span>
                  <span className="block font-semibold text-sm truncate" style={{ color: palette.ink }}>{c.title}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full"
                  style={{ background: palette.todo, color: palette.ink }}>
                  {t('dash.todoOpen')} →
                </span>
              </button>
            </li>
          ))}
          {items.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenProblem(item.id)}
                className="paper-raise text-left rounded-xl px-3 py-2.5 flex items-center gap-3 border w-full"
                style={rowStyle}
              >
                <span className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
                  style={{ background: palette.todo, color: palette.ink2 }} aria-hidden="true">
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5 flex-wrap mb-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: palette.ink3 }}>
                      <span aria-hidden="true">{KIND_MARK[item.kind]} </span>{t(KIND_LABEL[item.kind])}
                    </span>
                    <span className="text-[10px]" style={{ color: palette.ink3 }}>
                      {item.kind === 'fix'
                        ? t('dash.todoFixMark', { points: item.points ?? 0, max: item.maxPoints ?? 0 })
                        : item.kind === 'late'
                          ? t('dash.todoLateDate', { date: shortDate(item.challenge_date) })
                          : null}
                    </span>
                  </span>
                  <span className="block font-semibold text-sm truncate" style={{ color: palette.ink }}>{item.title}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full"
                  style={{ background: palette.todo, color: palette.ink }}>
                  {item.kind === 'fix' ? t('dash.todoFix') : t('dash.todoStart')} →
                </span>
              </button>
            </li>
          ))}
          {openBubbles > 0 && (
            <li>
              <button
                type="button"
                onClick={onOpenBubbles}
                className="paper-raise text-left rounded-xl px-3 py-2.5 flex items-center gap-3 border w-full"
                style={rowStyle}
              >
                <span className="shrink-0 text-lg" aria-hidden="true">💬</span>
                <span className="flex-1 min-w-0 text-sm" style={{ color: palette.ink }}>
                  {t('dash.todoBubbles', { count: openBubbles })}
                </span>
                <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full"
                  style={{ background: palette.todo, color: palette.ink }}>
                  {t('dash.todoOpen')} →
                </span>
              </button>
            </li>
          )}
        </ol>
      )}
    </div>
  )
}
