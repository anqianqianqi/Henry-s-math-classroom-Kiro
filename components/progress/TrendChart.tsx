'use client'

/**
 * Score by week: one line (average mark of the week's marked work) over pale
 * bars (share of the week's problems handed in). Both are percentages, so they
 * share the one 0–100 axis. Weeks with nothing marked leave a gap in the line
 * rather than dropping to zero, which would read as a failed week.
 *
 * Hover or focus a week for its numbers; the same sentence is the week's
 * accessible label, so the chart is readable without seeing it.
 */

import { useState } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { TrendPoint } from '@/lib/progress/progress'

const W = 640
const H = 200
const PAD = { top: 12, right: 12, bottom: 28, left: 36 }
const LINE = '#16a34a' // primary-600
const BAR = '#dcfce7'  // primary-100

export function TrendChart({ trend }: { trend: TrendPoint[] }) {
  const { t, language } = useLanguage()
  const [hover, setHover] = useState<number | null>(null)

  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const step = plotW / trend.length
  const x = (i: number) => PAD.left + step * i + step / 2
  const y = (pct: number) => PAD.top + plotH * (1 - Math.min(Math.max(pct, 0), 100) / 100)
  const date = (ds: string) => new Date(`${ds}T12:00:00`).toLocaleDateString(
    language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' })

  const label = (p: TrendPoint) => p.avgPct === null
    ? t('progress.trendPointNoMark', { date: date(p.weekStart), done: p.handedIn, set: p.set })
    : t('progress.trendPoint', { date: date(p.weekStart), pct: p.avgPct, done: p.handedIn, set: p.set })

  // Line segments only between neighbouring weeks that both have a mark.
  const segments: string[] = []
  trend.forEach((p, i) => {
    const prev = trend[i - 1]
    if (i > 0 && p.avgPct !== null && prev?.avgPct !== null && prev) {
      segments.push(`M${x(i - 1)},${y(prev.avgPct!)}L${x(i)},${y(p.avgPct)}`)
    }
  })

  if (trend.every(p => p.avgPct === null)) {
    return <p className="text-sm text-gray-500 py-6 text-center">{t('progress.trendNoData')}</p>
  }

  const active = hover !== null ? trend[hover] : null

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={t('progress.trendTitle')}>
        {/* Recessive grid at 0, 50 and 100. */}
        {[0, 50, 100].map(v => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#6b7280">{v}%</text>
          </g>
        ))}

        {/* Handed-in share, as pale bars with 4px rounded tops. */}
        {trend.map((p, i) => {
          if (p.set === 0) return null
          const share = (p.handedIn / p.set) * 100
          const top = y(share)
          const bw = Math.max(step - 8, 4)
          return (
            <path key={`b${i}`}
              d={`M${x(i) - bw / 2},${y(0)}V${top + 4}Q${x(i) - bw / 2},${top} ${x(i) - bw / 2 + 4},${top}H${x(i) + bw / 2 - 4}Q${x(i) + bw / 2},${top} ${x(i) + bw / 2},${top + 4}V${y(0)}Z`}
              fill={BAR} />
          )
        })}

        {segments.map((d, i) => <path key={`l${i}`} d={d} stroke={LINE} strokeWidth={2} fill="none" />)}

        {trend.map((p, i) => p.avgPct === null ? null : (
          <circle key={`p${i}`} cx={x(i)} cy={y(p.avgPct)} r={hover === i ? 6 : 4}
            fill={LINE} stroke="#fff" strokeWidth={2} />
        ))}

        {/* Week labels, every other one so they never collide. */}
        {trend.map((p, i) => (i % 2 === trend.length % 2 ? null : (
          <text key={`x${i}`} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b7280">{date(p.weekStart)}</text>
        )))}

        {/* Hit targets: the whole column, bigger than the mark. */}
        {trend.map((p, i) => (
          <rect key={`h${i}`} x={x(i) - step / 2} y={PAD.top} width={step} height={plotH}
            fill="transparent" tabIndex={0} aria-label={label(p)}
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
        ))}
      </svg>

      {active && hover !== null && (
        <div
          className="absolute pointer-events-none bg-gray-900 text-white text-xs rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap"
          style={{ left: `${(x(hover) / W) * 100}%`, top: 0, transform: `translateX(${hover > trend.length / 2 ? '-100%' : '0'})` }}
        >
          {label(active)}
        </div>
      )}
    </div>
  )
}
