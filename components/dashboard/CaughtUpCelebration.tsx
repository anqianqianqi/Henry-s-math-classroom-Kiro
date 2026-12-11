'use client'

/**
 * A short burst of confetti and a note, the first time a student opens home
 * with everything due today handed in. Once a day per browser; the page
 * decides when (see app/dashboard/page.tsx).
 *
 * Pointer-events none and gone after a few seconds, so it never stands
 * between the student and the next thing they want to click.
 */

import { useEffect, useMemo, useState } from 'react'

const PIECES = ['🎉', '⭐', '✨', '🎊', '💫', '🌟']

export function CaughtUpCelebration({ message, onDone }: { message: string; onDone?: () => void }) {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const id = setTimeout(() => { setVisible(false); onDone?.() }, 4200)
    return () => clearTimeout(id)
    // Once per mount: the page passes a fresh onDone on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fixed per mount so a re-render does not reshuffle the pieces mid-fall.
  const pieces = useMemo(() => Array.from({ length: 28 }, (_, i) => ({
    emoji: PIECES[i % PIECES.length],
    left: Math.random() * 100,
    delay: Math.random() * 0.8,
    duration: 2.2 + Math.random() * 1.4,
    size: 16 + Math.random() * 14,
  })), [])

  if (!visible) return null

  return (
    <div className="fixed inset-0 z-40 pointer-events-none overflow-hidden" aria-live="polite">
      <style>{`
        @keyframes caught-up-fall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
          100% { transform: translateY(105vh) rotate(540deg); opacity: 0.6; }
        }
        @keyframes caught-up-pop {
          0% { transform: translate(-50%, 20px) scale(0.9); opacity: 0; }
          15% { transform: translate(-50%, 0) scale(1); opacity: 1; }
          85% { opacity: 1; }
          100% { opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .caught-up-piece { display: none; }
        }
      `}</style>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="caught-up-piece absolute top-0"
          aria-hidden="true"
          style={{
            left: `${p.left}%`,
            fontSize: p.size,
            animation: `caught-up-fall ${p.duration}s ease-in ${p.delay}s forwards`,
            transform: 'translateY(-10vh)',
          }}
        >
          {p.emoji}
        </span>
      ))}
      <div
        className="absolute left-1/2 top-24 bg-white rounded-2xl shadow-xl px-6 py-3 text-center font-semibold text-gray-900"
        style={{ animation: 'caught-up-pop 4.2s ease-out forwards' }}
      >
        {message}
      </div>
    </div>
  )
}
