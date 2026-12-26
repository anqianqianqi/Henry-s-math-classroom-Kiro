/**
 * A teacher's style record, turned into what a page can use.
 *
 * Pages ask for a job ("main color", "how a new word is marked") and never for
 * a teacher. Every part of a record is optional: a missing one uses DEFAULT,
 * so a land always works.
 */

export type MarkJob = 'word' | 'key' | 'phrase' | 'idea'
export type MarkKind = 'circle' | 'box' | 'underline' | 'highlight' | 'bracket'
export interface MarkStyle { kind: MarkKind; color: string }

type ColorJob = 'paper' | 'card' | 'main' | 'accent' | 'second' | 'ink' | 'line' | 'night'
type FontJob = 'title' | 'body' | 'hand'

export interface LandStyle {
  teacher?: { name?: string | null; brand?: string | null } | null
  colors?: Partial<Record<ColorJob, string | null>> | null
  fonts?: Partial<Record<FontJob, string | null>> | null
  marks?: Partial<Record<MarkJob, MarkStyle | null>> | null
}

const DEFAULT_COLORS: Record<ColorJob, string> = {
  paper: '#F1F3F5', card: '#FFFFFF', main: '#1F5FA8', accent: '#FFD84D',
  second: '#44505E', ink: '#15191F', line: '#CFD6DD', night: '#1B2430',
}

const DEFAULT_MARKS: Record<MarkJob, MarkStyle> = {
  word: { kind: 'underline', color: '#1F5FA8' },
  key: { kind: 'box', color: '#2E8B57' },
  phrase: { kind: 'highlight', color: '#FFE58A' },
  idea: { kind: 'bracket', color: '#1F5FA8' },
}

/** Chinese has no hand font here, so every stack ends in the system's own. */
const FALLBACK = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif'

const HEX = /^#[0-9a-f]{6}$/i
const color = (value: string | null | undefined, otherwise: string) =>
  value && HEX.test(value) ? value : otherwise

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** The same color, moved toward black or white until text in it can be read on `ground`. */
export function readable(hex: string, ground: string, least = 4.5): string {
  const target = luminance(ground) > 0.4 ? 0 : 255
  for (let step = 0; step <= 20; step++) {
    const mixed = '#' + [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16)
      return Math.round(c + (target - c) * (step / 20)).toString(16).padStart(2, '0')
    }).join('')
    if (contrast(mixed, ground) >= least) return mixed
  }
  return target ? '#ffffff' : '#000000'
}

const font = (name: string | null | undefined) =>
  name && /^[\w -]+$/.test(name) ? `"${name}", ${FALLBACK}` : FALLBACK

/** CSS variables for the land's root element. */
export function styleVars(style: LandStyle | null | undefined): Record<string, string> {
  const c = Object.fromEntries((Object.keys(DEFAULT_COLORS) as ColorJob[])
    .map(job => [job, color(style?.colors?.[job], DEFAULT_COLORS[job])])) as Record<ColorJob, string>
  const ink = readable(c.ink, c.paper, 7)
  // The same words sit on paper and on cards, so a card too far from the paper gives way.
  if (contrast(ink, c.card) < 7) c.card = c.paper
  const onBoth = (hex: string) => readable(readable(hex, c.card), c.paper)
  return {
    '--paper': c.paper, '--card': c.card, '--main': c.main, '--accent': c.accent,
    '--line': c.line, '--night': c.night, '--ink': ink,
    '--quiet': onBoth(c.second),
    // Main color as words, on paper; and words on top of each filled color.
    '--main-text': onBoth(c.main),
    '--on-main': contrast('#ffffff', c.main) >= 4.5 ? '#ffffff' : readable(c.ink, c.main),
    '--on-accent': readable(c.ink, c.accent),
    '--on-night': readable('#ffffff', c.night),
    '--accent-on-night': readable(c.accent, c.night),
    '--font-title': font(style?.fonts?.title),
    '--font-body': font(style?.fonts?.body),
    '--font-hand': font(style?.fonts?.hand),
  }
}

export function markStyle(style: LandStyle | null | undefined, job: MarkJob): MarkStyle {
  const own = style?.marks?.[job]
  return { kind: own?.kind ?? DEFAULT_MARKS[job].kind, color: color(own?.color, DEFAULT_MARKS[job].color) }
}
