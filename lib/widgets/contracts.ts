/**
 * The shared shapes for widgets, lands, students and homework, in TypeScript.
 * shapes/*.schema.json is the truth; keep this in step with it.
 */

export type Lang = 'en' | 'zh'
export type Text = Record<Lang, string>
/** A date and time with its zone, such as 2026-12-26T09:00:00-05:00. */
export type Time = string
export type WidgetForm = { id: string; name: Text }

export interface WidgetSetting {
  key: string
  name: Text
  type: 'yesno' | 'number' | 'choice' | 'text'
  default: unknown
  choices?: { id: string; name: Text }[]
  min?: number
  max?: number
}

export interface WidgetAbout {
  format: 1
  id: string
  version: string
  kind: 'feature' | 'homework'
  name: Text
  description: Text
  /** What students lose, shown before a teacher turns it off. */
  turnOff: Text
  forms: WidgetForm[]
  /** Other widgets that must be on. The base is always there and is not listed. */
  needs: string[]
  settings: WidgetSetting[]
  web: { menu?: boolean; homeCard?: boolean; classSection?: boolean; paths?: string[] } | null
  app: { group: 'classes' | 'homework' | 'library' | 'students' | 'land'; tabs: string[]; order?: number } | null
  score: 'none' | 'points' | 'skills'
  /** The numbers a homework form adds to a result, named so statistics can show them. */
  facts: { key: string; name: Text }[]
  whenOff: { started: 'finish' | 'stop' }
  /** public: the folders, inside those above, that students' pages may read. Missing means none. */
  owns: { tables: string[]; folders: string[]; public?: string[] }
}

export interface WidgetChoice { on: boolean; form?: string | null; settings?: Record<string, unknown> }

export interface LandClass {
  id: string
  name: string
  active: boolean
  /** day 0 is Sunday; starts is the land's own clock. */
  weekly: { day: number; starts: string; minutes: number }[]
  meetingUrl: string | null
  sessions: { id: string; startsAt: Time; endsAt: Time }[]
}

export interface Land {
  format: 1
  /** Also its address: /t/<id>. */
  id: string
  name: Text
  status: 'offline' | 'open' | 'closed'
  subject: Text
  timeZone: string
  languages: Lang[]
  teachers: { id: string; name: string; role: 'owner' | 'teacher' }[]
  /** What a widget missing from the list below counts as. */
  unlisted: 'on' | 'off'
  widgets: Record<string, WidgetChoice>
  order: string[]
  skills: { id: string; name: Text }[]
  classes: LandClass[]
}

export interface Student {
  id: string
  name: string
  language: Lang
  joined: { land: string; class: string; from: Time; until: Time | null }[]
}

export interface Work {
  id: string
  land: string
  class: string
  session: string | null
  /** null is the whole class. */
  students: string[] | null
  widget: string
  form: string | null
  item: string
  title: string
  status: 'draft' | 'open' | 'paused' | 'closed'
  opensAt: Time | null
  dueAt: Time | null
  closesAt: Time | null
  score: { kind: 'none' | 'points' | 'skills'; outOf: number | null }
  skills: string[]
  assignedAt: Time | null
}

/** 1 needs help, 2 with some help, 3 alone. */
export type SkillLevel = 1 | 2 | 3
export type Score =
  | { kind: 'points'; got: number; outOf: number }
  | { kind: 'skills'; levels: Record<string, SkillLevel> }

export interface Result {
  work: string
  student: string
  land: string
  status: 'started' | 'handed-in' | 'graded' | 'returned'
  late: boolean
  attempts: number
  startedAt: Time | null
  handedInAt: Time | null
  gradedAt: Time | null
  returnedAt: Time | null
  seconds: number | null
  score: Score | null
  facts: Record<string, number | boolean>
  detail: string | null
}

/** Everything one student's pages need. The offline website puts it together from files, the live site from the database. */
export interface Home { land: Land; style: unknown; widgets: WidgetAbout[]; student: Student; work: Work[]; results: Result[] }

/** Every website part of a widget receives this and nothing else: no database, no fetch, no next/* imports. */
export interface WidgetPartProps<Data = unknown> {
  land: Land
  style: unknown
  lang: Lang
  student: Student
  form: string | null
  settings: Record<string, unknown>
  /** What the host loaded for this widget. */
  data: Data
  /** The address of a page or file of this widget. */
  href: (path: string) => string
  /** Save something. Rejects with { error: 'widget-off' } when the widget was turned off. */
  act: (action: string, payload: object) => Promise<unknown>
}

/** The one rule for on and off, for the app and the website. */
export const isOn = (land: Pick<Land, 'widgets' | 'unlisted'>, widget: string): boolean =>
  land.widgets[widget]?.on ?? land.unlisted === 'on'
