/**
 * Every feature a teacher can add or take off, described once.
 *
 * Menus, home cards, teacher tools and the Widgets screen (/admin/widgets) all
 * read this list, so switching a widget off removes it everywhere together. A
 * new feature starts here: give it an entry, then hide its links with
 * useWidgets().isOn(id).
 *
 * Daily problems, classes, recordings and the AI grading helper are not
 * switchable yet: too much of the site still assumes they are there.
 */

import type { TranslationKey } from '@/lib/i18n/catalog'

export type WidgetId =
  | 'quizzes' | 'ask' | 'progress' | 'shop' | 'pet' | 'looks' | 'manga' | 'announcements' | 'explore' | 'notes'

export interface Widget {
  id: WidgetId
  name: TranslationKey
  description: TranslationKey
  /** What students lose, shown before a teacher takes it off. */
  removal: TranslationKey
  /** Page addresses this widget owns, and everything under them. */
  paths: string[]
}

export const WIDGETS: Widget[] = [
  { id: 'quizzes', name: 'widget.quizzes', description: 'widget.quizzesDesc', removal: 'widget.quizzesOff', paths: ['/quiz'] },
  { id: 'notes', name: 'widget.notes', description: 'widget.notesDesc', removal: 'widget.notesOff', paths: [] },
  { id: 'ask', name: 'widget.ask', description: 'widget.askDesc', removal: 'widget.askOff', paths: ['/bubble-room', '/classes/*/bubble-room'] },
  { id: 'progress', name: 'widget.progress', description: 'widget.progressDesc', removal: 'widget.progressOff', paths: ['/progress'] },
  { id: 'shop', name: 'widget.shop', description: 'widget.shopDesc', removal: 'widget.shopOff', paths: ['/shop', '/admin/shop'] },
  { id: 'pet', name: 'widget.pet', description: 'widget.petDesc', removal: 'widget.petOff', paths: ['/pet', '/decorations/pet-room'] },
  { id: 'looks', name: 'widget.looks', description: 'widget.looksDesc', removal: 'widget.looksOff', paths: ['/book-skins', '/challenge-rooms', '/admin/book-skins', '/admin/challenge-rooms', '/admin/book-bundles'] },
  { id: 'explore', name: 'widget.explore', description: 'widget.exploreDesc', removal: 'widget.exploreOff', paths: ['/classes/explore', '/join-requests'] },
  { id: 'announcements', name: 'widget.announcements', description: 'widget.announcementsDesc', removal: 'widget.announcementsOff', paths: [] },
  { id: 'manga', name: 'widget.manga', description: 'widget.mangaDesc', removal: 'widget.mangaOff', paths: ['/admin/manga-studio'] },
]

function owns(pattern: string, pathname: string): boolean {
  const want = pattern.split('/')
  const have = pathname.split('/')
  return want.length <= have.length && want.every((part, i) => part === '*' || part === have[i])
}

/** The widget a page belongs to, or null for pages that are always there. */
export function widgetForPath(pathname: string | null): WidgetId | null {
  if (!pathname) return null
  const path = pathname.split(/[?#]/)[0]
  return WIDGETS.find(w => w.paths.some(p => owns(p, path)))?.id ?? null
}

/** Keep the links whose page is still in use. */
export function withoutOff<T extends { href: string }>(links: T[], isOn: (id: WidgetId) => boolean): T[] {
  return links.filter(link => {
    const id = widgetForPath(link.href)
    return !id || isOn(id)
  })
}

/**
 * The switched-off widgets among the saved rows. A widget with no row is on, so
 * a new feature appears without a database change, and an unknown id is ignored.
 */
export function offFromRows(rows: { widget_id: string; enabled: boolean }[]): WidgetId[] {
  return WIDGETS.filter(w => rows.some(r => r.widget_id === w.id && !r.enabled)).map(w => w.id)
}
