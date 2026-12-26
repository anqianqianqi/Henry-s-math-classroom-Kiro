/** Every widget package with a website half. The land's pages show widgets only through this list. */

import type { ComponentType } from 'react'
import type { WidgetAbout, WidgetPartProps } from '@/lib/widgets/contracts'
import notesAbout from './notes/widget.json'
import NotesHomeCard from './notes/web/HomeCard'
import NotesPage from './notes/web/Page'
import progressAbout from './progress/widget.json'
import ProgressHomeCard from './progress/web/HomeCard'
import ProgressPage from './progress/web/Page'
import talkAbout from './talking-homework/widget.json'
import TalkPage from './talking-homework/web/Page'

export type WidgetPart = 'HomeCard' | 'ClassSection' | 'Page'

type LandWidget = { about: WidgetAbout } & Partial<Record<WidgetPart, ComponentType<WidgetPartProps<any>>>>

export const landWidgets: Record<string, LandWidget> = {
  notes: { about: notesAbout as WidgetAbout, HomeCard: NotesHomeCard, Page: NotesPage },
  'talking-homework': { about: talkAbout as WidgetAbout, Page: TalkPage },
  progress: { about: progressAbout as WidgetAbout, HomeCard: ProgressHomeCard, Page: ProgressPage },
}

/** Whether homework already started may be finished while this widget is off. */
export const canFinishWhenOff = (id: string) => landWidgets[id]?.about.whenOff.started === 'finish'
