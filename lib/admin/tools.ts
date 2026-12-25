/**
 * Every teacher tool, grouped by job. One list, used by the admin home and the
 * tool search in every admin page's header, so the two never disagree.
 */

import type { TranslationKey } from '@/lib/i18n/catalog'

export interface AdminTool { href: string; label: TranslationKey }

export const ADMIN_TOOL_GROUPS: Array<{ title: TranslationKey; links: AdminTool[] }> = [
  {
    title: 'adminHome.groupProblems',
    links: [
      { href: '/challenges', label: 'adminHome.linkChallenges' },
      { href: '/admin/challenge-bank', label: 'adminHome.linkBank' },
      { href: '/grading', label: 'adminHome.linkGrading' },
      { href: '/quiz', label: 'adminHome.linkQuizzes' },
      { href: '/admin/tags', label: 'adminHome.linkTags' },
      { href: '/admin/generative-templates', label: 'adminHome.linkTemplates' },
    ],
  },
  {
    title: 'adminHome.groupClasses',
    links: [
      { href: '/classes', label: 'adminHome.linkClasses' },
      { href: '/admin/schedules', label: 'adminHome.linkSchedules' },
      { href: '/students', label: 'adminHome.linkStudents' },
      { href: '/progress', label: 'adminHome.linkProgress' },
      { href: '/join-requests', label: 'adminHome.linkJoinRequests' },
    ],
  },
  {
    title: 'adminHome.groupStore',
    links: [
      { href: '/admin/shop', label: 'adminHome.linkShop' },
    ],
  },
  {
    title: 'adminHome.groupLooks',
    links: [
      { href: '/admin/widgets', label: 'widget.title' },
      { href: '/admin/book-skins', label: 'adminHome.linkBookSkins' },
      { href: '/admin/challenge-rooms', label: 'adminHome.linkRooms' },
      { href: '/admin/book-bundles', label: 'adminHome.linkBundles' },
      { href: '/admin/manga-studio', label: 'adminHome.linkManga' },
    ],
  },
]

/** Every tool, flat, in group order. */
export const ADMIN_TOOLS: AdminTool[] = ADMIN_TOOL_GROUPS.flatMap(g => g.links)
