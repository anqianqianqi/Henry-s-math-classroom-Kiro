/**
 * The "Today" panel on /admin: what needs the teacher now.
 *
 * Kept free of Supabase so the one piece with real logic — which class has no
 * problem on which day — can be tested without a database.
 */

export interface ScheduleGap {
  classId: string
  className: string
  /** School dates (YYYY-MM-DD) in the window with nothing assigned to this class. */
  dates: string[]
}

/**
 * Days in `dates` on which each class has no visible challenge assigned.
 *
 * `assignments` are (class, challenge) pairs; `challengeDates` maps a challenge
 * id to its school date. Assignments to classes or challenges outside the lists
 * are ignored. Classes with no gaps are left out, and the classes keep the
 * order they were given in.
 */
export function findScheduleGaps(
  dates: string[],
  classes: Array<{ id: string; name: string }>,
  assignments: Array<{ class_id: string; challenge_id: string }>,
  challengeDates: Map<string, string>,
): ScheduleGap[] {
  const covered = new Map<string, Set<string>>()
  for (const a of assignments) {
    const date = challengeDates.get(a.challenge_id)
    if (!date) continue
    let set = covered.get(a.class_id)
    if (!set) { set = new Set(); covered.set(a.class_id, set) }
    set.add(date)
  }

  const gaps: ScheduleGap[] = []
  for (const cls of classes) {
    const have = covered.get(cls.id) ?? new Set<string>()
    const missing = dates.filter(d => !have.has(d))
    if (missing.length > 0) gaps.push({ classId: cls.id, className: cls.name, dates: missing })
  }
  return gaps
}

/**
 * A school date as a short day label in the reader's language, e.g. "Mon 12/14"
 * or "12/14周一". Formatted in UTC because the string already is the school
 * date; reading it in the viewer's zone could shift it a day.
 */
export function shortDayLabel(date: string, language: 'en' | 'zh'): string {
  const d = new Date(`${date}T00:00:00Z`)
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'numeric',
    day: 'numeric',
  }).format(d)
}
