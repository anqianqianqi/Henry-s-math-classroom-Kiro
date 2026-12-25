'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import NotificationBell from '@/components/NotificationBell'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { AnnouncementButton } from '@/components/AnnouncementButton'
import { schoolDateString } from '@/lib/utils/timezone'
import { useViewerZone } from '@/components/ui/useViewerZone'
import dynamicImport from 'next/dynamic'
import StudentStudyCurve from '@/components/StudentStudyCurve'
import { AdminTeacherHome } from '@/components/admin/AdminTeacherHome'
import { WelcomeCard } from '@/components/dashboard/WelcomeCard'
import type { CalendarDay } from '@/components/dashboard/MonthCalendar'
import { ClassAssignmentModal } from '@/components/dashboard/ClassAssignmentModal'
import { DaySessionsModal } from '@/components/dashboard/DaySessionsModal'
import { ProblemSetModal } from '@/components/dashboard/ProblemSetModal'
import { DoNextList } from '@/components/dashboard/DoNextList'
import { HomeGuide } from '@/components/dashboard/HomeGuide'
import { CaughtUpCelebration } from '@/components/dashboard/CaughtUpCelebration'
import type { TodoItem, WeekSummary } from '@/lib/dashboard/todo'
import { fetchPageData, isUnauthorized } from '@/lib/net/fetchPageData'
import type { DashboardData, MonthRaw } from '@/lib/dashboard/dashboardServer'
import { buildCalendarDays, computeDayStreak, monthRange, welcomeChallenges } from '@/lib/dashboard/clientViews'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { useWidgets } from '@/lib/widgets/WidgetsProvider'
import { TileHead } from '@/components/dashboard/TileHead'
import { DEFAULT_PALETTE_ID, paletteById } from '@/lib/ui/paperCard'
import { dashboardCardArt, dashboardCardFrame, type DashboardCardArt } from '@/lib/ui/dashboardCardArt'

// ── Study Curve, in the site's own language ─────────────────────────────────
// It used to carry its own EN / 中文 switch, a second language control on a
// page that already has one at the top right, and they could disagree.
function StudyCurveSection({ userId }: { userId: string }) {
  const { t, language } = useLanguage()
  return (
    <div>
      <p className="text-sm text-gray-500 mb-3">{t('dash.studyCurveHint')}</p>
      <StudentStudyCurve userId={userId} lang={language === 'zh' ? 'zh' : 'en'} />
    </div>
  )
}

const InlinePet = dynamicImport(() => import('@/components/desktop-pet/InlinePet'), { ssr: false })
const AnimatedRoomLayer = dynamicImport(() => import('@/components/pet-room/AnimatedRoomLayer'), { ssr: false })

export default function DashboardPage() {
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [isTeacher, setIsTeacher] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [stats, setStats] = useState({
    classesCount: 0,
    challengesCount: 0,
    dayStreak: 0,
    pendingRequests: 0,
    totalScore: 0,
    spendableBalance: 0,
    taScore: 0,
    taBalance: 0,
  })
  const [todayChallenges, setTodayChallenges] = useState<Array<{ id: string; title: string; challenge_date: string; submitted: boolean; submissionId?: string; hasNewTeacherComment?: boolean }>>([])

  /**
   * Questions this student asked that are still waiting.
   *
   * "Still waiting" is the bubble room's own definition, not a new one:
   * unresolved and not yet expired, exactly as MyBubblesPanel splits active
   * from completed and expired. A second definition living on the dashboard
   * would drift from the panel the first time either changed, and a student
   * would see a count that disagreed with the list it points at.
   *
   * Counted on the server with the rest of the page (dashboardServer.ts).
   */
  const [openBubbles, setOpenBubbles] = useState(0)
  /** Students only: the Do next list, ordered on the server (lib/dashboard/todo.ts). */
  const [todo, setTodo] = useState<TodoItem[]>([])
  const [week, setWeek] = useState<WeekSummary | null>(null)
  const [celebrate, setCelebrate] = useState(false)

  /*
    ── The welcome card's calendar ─────────────────────────────
    schoolToday rather than the browser's date: the outline has to agree with
    what the rest of the site calls today, which is the school's timezone.
  */
  const schoolToday = schoolDateString()
  const [paletteId, setPaletteId] = useState<string>(DEFAULT_PALETTE_ID)
  const [calendarMonth, setCalendarMonth] = useState<Date>(
    () => new Date(Number(schoolToday.slice(0, 4)), Number(schoolToday.slice(5, 7)) - 1, 1),
  )
  const [calendarDays, setCalendarDays] = useState<Record<string, CalendarDay>>({})
  /*
    The challenge ids assigned to this student, hoisted out of loadTodayChallenge
    so the month query can reuse them. Resolving them costs four round trips —
    memberships, individual assignments, class assignments, roles — and they do
    not change while the reader steps back through months.

    null means "not resolved yet"; an empty array means "resolved, none".
  */
  const [assignedChallengeIds, setAssignedChallengeIds] = useState<string[] | null>(null)
  const palette = paletteById(paletteId)

  /*
    Authoring, teacher and admin only. `monthNonce` is bumped after any write so
    the month effect refetches — the alternative is threading a reload callback
    down through two components, and the effect already knows how to rebuild
    itself from scratch.
  */
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [problemSetOpen, setProblemSetOpen] = useState(false)
  const [editingDay, setEditingDay] = useState<string | null>(null)
  const [myClasses, setMyClasses] = useState<{ id: string; name: string }[]>([])
  const [monthNonce, setMonthNonce] = useState(0)
  const [petRoomBgUrl, setPetRoomBgUrl] = useState<string | null>(null)
  const [petRoomFrameUrl, setPetRoomFrameUrl] = useState<string | null>(null)
  const [petRoomFrameSlot, setPetRoomFrameSlot] = useState<{ x: number; y: number; w: number; h: number; rotate?: number; rotateY?: number; rotateX?: number } | null>(null)
  const [petRoomAnimZones, setPetRoomAnimZones] = useState<any[]>([])
  /**
   * The room picture's own width/height, e.g. 1.5 for a 1536x1024 room.
   *
   * Read from the file rather than stored, so a room uploaded at any shape is
   * shown at that shape without anyone recording its dimensions by hand. Null
   * until the image reports; see the note on #pet-area for why it matters.
   */
  const [petRoomAspect, setPetRoomAspect] = useState<number | null>(null)
  const [userPhotoUrl, setUserPhotoUrl] = useState<string | null>(null) // latest blindbox image this user owns
  const router = useRouter()
  const supabase = createClient()
  const { t, language } = useLanguage()
  const { isOn } = useWidgets()
  /*
    The painted background a tile wears, if it wears one.

    Bound here so each tile names only its picture: the palette rule and the
    reader's language are decided in one place, and a tile cannot get one of
    them right and the other wrong. Returns undefined for every palette but
    meadow, which is what leaves those cards exactly as they are today.
  */
  const cardArt = (art: DashboardCardArt) => dashboardCardArt(art, paletteId, language)
  /*
    The same painting with no word on it, shown while the card is pointed at.
    Which empty frame belongs to which card was measured, not guessed — see
    lib/ui/dashboardCardArt.ts.
  */
  const cardFrame = (art: DashboardCardArt) => dashboardCardFrame(art, paletteId)
  /*
    The reader's own clock, from their site setting.

    It does both jobs here. Sessions are shown converted into it, and anything
    a teacher schedules is stored as meaning it — so the time they type is the
    time they see, whichever class they are scheduling and wherever the teacher
    who owns that class happens to be.
  */
  const { timezone: viewerTimezone } = useViewerZone()

  /*
    ── Loading ─────────────────────────────────────────────────
    One request to /api/page-data/dashboard, which runs the thirty-odd queries
    this page used to send from the browser next to the database instead (see
    lib/dashboard/dashboardServer.ts). From China each browser query was a
    round trip to the US, and many waited on the one before.

    A failure is retried once by fetchPageData, then shows the error screen
    with Try again rather than a page of zeroes.
  */
  const [loadError, setLoadError] = useState(false)
  const [loadNonce, setLoadNonce] = useState(0)
  /** The month the loaded calendar rows cover, and the rows themselves. */
  const [monthRaw, setMonthRaw] = useState<{ key: string; raw: MonthRaw } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const range = monthRange(calendarMonth)
    setLoadError(false)
    fetchPageData<DashboardData>(
      `/api/page-data/dashboard?from=${range.from}&to=${range.to}`,
      { signal: controller.signal },
    )
      .then(data => {
        setUser(data.user)
        setProfile(data.profile)
        setIsTeacher(data.isTeacher)
        setIsAdmin(data.isAdmin)
        if (data.paletteId) setPaletteId(data.paletteId)
        if (data.stats) {
          setStats({ ...data.stats, dayStreak: computeDayStreak(data.submissionTimes) })
        }
        setOpenBubbles(data.openBubbles)
        setTodo(data.todo ?? [])
        setWeek(data.week ?? null)
        if (data.petRoom) {
          setPetRoomBgUrl(data.petRoom.bgUrl)
          setPetRoomFrameUrl(data.petRoom.frameUrl)
          setPetRoomFrameSlot(data.petRoom.frameSlot as any)
          setPetRoomAnimZones(data.petRoom.animZones)
          setUserPhotoUrl(data.petRoom.userPhotoUrl)
        }
        setTodayChallenges(welcomeChallenges(data.today, id => {
          try { return localStorage.getItem(`comment_seen_${id}`) } catch (_) { return null }
        }))
        setAssignedChallengeIds(data.assignedChallengeIds)
        setMyClasses(data.classes)
        setMonthRaw({ key: `${range.from}|${monthNonce}`, raw: data.month })
        setLoading(false)
      })
      .catch(err => {
        if (err?.name === 'AbortError') return
        if (isUnauthorized(err)) { router.push('/login'); return }
        console.error('Failed to load dashboard:', err)
        setLoadError(true)
      })
    return () => controller.abort()
    // Only the first load and Try again: stepping months has its own effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadNonce])

  function retryLoad() {
    setLoading(true)
    setLoadNonce(n => n + 1)
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  const [expandedChallenges, setExpandedChallenges] = useState(false)
  const CHALLENGES_COLLAPSED = 3

  /**
   * Persist the chosen pigment, and keep the card responsive while it saves.
   *
   * The column is added by supabase/add-dashboard-palette.sql. Until that has
   * been run the write fails, and it is allowed to: the choice still applies for
   * this session, and a colour preference is not worth an error dialog. Same
   * shape as the other optional preference reads on this page.
   */
  async function handlePaletteChange(next: string) {
    setPaletteId(next)
    if (!user?.id) return
    try {
      await supabase.from('user_book_skin_preferences')
        .upsert({ user_id: user.id, dashboard_palette: next }, { onConflict: 'user_id' })
    } catch (_) { /* column not migrated yet — the choice still holds locally */ }
  }

  /*
    ── The visible month ───────────────────────────────────────
    The first month arrives with the page. Stepping to another month, or a
    teacher's edit bumping `monthNonce`, asks /api/page-data/dashboard/month
    for just that month. The rows are laid onto days below, in the reader's
    timezone, which is why a timezone change needs no refetch.
  */
  useEffect(() => {
    if (!user?.id) return
    const range = monthRange(calendarMonth)
    const key = `${range.from}|${monthNonce}`
    if (monthRaw?.key === key) return
    const controller = new AbortController()
    fetchPageData<MonthRaw>(
      `/api/page-data/dashboard/month?from=${range.from}&to=${range.to}`,
      { signal: controller.signal },
    )
      .then(raw => setMonthRaw({ key, raw }))
      // A month that fails to load leaves the calendar on what it had; the rest
      // of the page is already up and should not be replaced by an error.
      .catch(err => { if (err?.name !== 'AbortError') console.error('Failed to load month:', err) })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, calendarMonth, monthNonce])

  useEffect(() => {
    if (!monthRaw) return
    const range = monthRange(calendarMonth)
    if (!monthRaw.key.startsWith(`${range.from}|`)) return
    setCalendarDays(buildCalendarDays(monthRaw.raw, range, viewerTimezone))
    // calendarMonth is read only to check the rows belong to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthRaw, viewerTimezone])


  /*
    Ask the room picture how wide it is relative to its height.

    Decoding the header is enough for naturalWidth — the browser has usually
    already fetched the file for the background, so this is the cache rather
    than a second download. A failure leaves the ratio null and the box keeps
    its 400px floor, which is where it was before any of this.
  */
  useEffect(() => {
    if (!petRoomBgUrl) { setPetRoomAspect(null); return }
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setPetRoomAspect(img.naturalWidth / img.naturalHeight)
      }
    }
    img.onerror = () => { if (!cancelled) setPetRoomAspect(null) }
    img.src = petRoomBgUrl
    return () => { cancelled = true }
  }, [petRoomBgUrl])

  /*
    ── All caught up ───────────────────────────────────────────
    Everything set today is handed in and nothing is waiting to be fixed:
    confetti, a note, and the pet cheers. Once a day, remembered in this
    browser, so it is a reward and not wallpaper.
  */
  useEffect(() => {
    if (loading || isTeacher || isAdmin) return
    const todays = todayChallenges.filter(c => c.challenge_date === schoolToday)
    if (todays.length === 0 || todays.some(c => !c.submitted)) return
    if (todo.some(i => i.kind === 'fix' || i.kind === 'today')) return
    const key = `caught_up_${schoolToday}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch (_) { return }
    setCelebrate(true)
    // After the pet has had a moment to load its status.
    const id = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('didi-pet-cheer', { detail: { message: t('dash.petCheer') } }))
    }, 1200)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, todayChallenges, todo])

  if (loadError) {
    return <PageError onRetry={retryLoad} />
  }

  if (loading) {
    return <PageSkeleton variant="dashboard" />
  }


  const firstName = profile?.nickname || profile?.first_name || 'there'

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm shadow-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2 sm:gap-3">
              <h1 className="text-lg sm:text-2xl font-bold text-gray-900 hidden sm:block">{t('auth.appName')}</h1>
              <h1 className="text-lg font-bold text-gray-900 sm:hidden">{t('dash.mathClass')}</h1>
              {/* Renders nothing unless there is a live announcement. */}
              <AnnouncementButton />
            </div>
            <div className="flex items-center gap-1 sm:gap-4">
              <NotificationBell />
              <LanguageSwitcher inline />
              <button
                onClick={() => router.push('/settings')}
                className="px-2 py-1 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                aria-label={t('nav.settings')}
              >
                {t('nav.settings')}
              </button>
              <span className="text-gray-600 font-medium hidden sm:inline">
                {profile?.nickname || profile?.first_name || user?.email}
              </span>
              <button
                onClick={handleSignOut}
                className="px-2 sm:px-4 py-2 text-sm text-gray-600 hover:text-gray-900 font-medium rounded-xl hover:bg-gray-100 transition-colors"
              >
                {t('nav.signOut')}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {celebrate && <CaughtUpCelebration message={t('dash.caughtUp')} onDone={() => setCelebrate(false)} />}
        {/* The welcome card.

            Its markup lives in components/dashboard/WelcomeCard, which is also
            where the paper treatment, the pigment picker and the 40/60 split
            are explained. What stays here is the data: this page already
            resolves the reader, their role and their assigned challenges, and
            the card should not go fetching any of it a second time. */}
        <WelcomeCard
          firstName={firstName}
          isTeacher={isTeacher}
          palette={palette}
          onPaletteChange={handlePaletteChange}
          challenges={todayChallenges}
          collapsedCount={CHALLENGES_COLLAPSED}
          expanded={expandedChallenges}
          onToggleExpanded={() => setExpandedChallenges(v => !v)}
          onOpenChallenge={c => {
            // Opening a challenge is also the moment its comment stops being new.
            if (c.submissionId) {
              try { localStorage.setItem(`comment_seen_${c.submissionId}`, new Date().toISOString()) } catch (_) {}
            }
            router.push(`/challenges/${c.id}`)
          }}
          onCreateChallenge={() => router.push('/challenges/new')}
          month={calendarMonth}
          onMonthChange={setCalendarMonth}
          days={calendarDays}
          today={schoolToday}
          viewerTimezone={viewerTimezone}
          /*
            No comment-seen bookkeeping here, unlike the left column. That badge
            only exists on the list, and the challenge page marks the comment
            read on load anyway — so a problem opened from the calendar settles
            itself.
          */
          onOpenProblem={id => router.push(`/challenges/${id}`)}
          onDayClick={isTeacher ? setEditingDay : undefined}
          onOpenAssignment={isTeacher ? () => setAssignmentOpen(true) : undefined}
          /* Printing is for everyone: a student revises from the same sheets
             the class was set. Authoring beside it stays teacher-only. */
          onOpenProblemSet={() => setProblemSetOpen(true)}
          /* Students only: RLS lets a submission be written for the signed-in
             user and nobody else, so a teacher has nothing to hand in. */
          onOpenSolutions={isTeacher ? undefined : () => router.push('/solutions')}
          /* A student's left column is their Do next list: one ordered answer
             to "what should I work on?". A teacher keeps the problem list. */
          leftSlot={isTeacher || isAdmin ? undefined : (
            <DoNextList
              items={todo}
              /* Teacher comments the student has not opened yet, on work the
                 list does not already carry (a full-mark problem can still
                 have a note). Opening one marks it read, as the old list did. */
              newComments={todayChallenges
                .filter(c => c.hasNewTeacherComment && !todo.some(x => x.id === c.id))
                .map(c => ({ id: c.id, title: c.title, submissionId: c.submissionId }))}
              onOpenComment={c => {
                if (c.submissionId) {
                  try { localStorage.setItem(`comment_seen_${c.submissionId}`, new Date().toISOString()) } catch (_) {}
                }
                router.push(`/challenges/${c.id}`)
              }}
              openBubbles={openBubbles}
              week={week}
              streak={stats.dayStreak}
              palette={palette}
              onOpenProblem={id => router.push(`/challenges/${id}`)}
              onOpenBubbles={() => router.push('/bubble-room')}
              onMoreProblems={() => router.push('/challenges')}
            />
          )}
        />

        {/*
          Outside the teacher block, and given the reader's own horizon: a
          student prints the classes they are in, and a range that stops at
          today unless they ask to read ahead.
        */}
        <ProblemSetModal
          open={problemSetOpen}
          onClose={() => setProblemSetOpen(false)}
          classes={myClasses}
          notAfter={isTeacher ? undefined : schoolToday}
        />

        {isTeacher && (
          <>
            <ClassAssignmentModal
              open={assignmentOpen}
              onClose={() => setAssignmentOpen(false)}
              today={schoolToday}
              authorTimezone={viewerTimezone}
              onChanged={() => setMonthNonce(n => n + 1)}
            />
            <DaySessionsModal
              date={editingDay}
              sessions={(calendarDays[editingDay ?? '']?.classes ?? [])
                // Only rows that came back with an occurrence id can be edited.
                .filter(c => c.occurrenceId)
                .map(c => ({
                  id: c.occurrenceId!,
                  classId: c.id,
                  className: c.name,
                  seriesId: c.seriesId ?? null,
                  startTime: c.startTime ?? '00:00:00',
                  endTime: c.endTime ?? '00:00:00',
                  cancelled: c.cancelled,
                }))}
              classes={myClasses}
              today={schoolToday}
              viewerTimezone={viewerTimezone}
              onClose={() => setEditingDay(null)}
              onChanged={() => setMonthNonce(n => n + 1)}
            />
          </>
        )}

        {/* A teacher gets the to-do counts and tools instead of the student
            tiles: pet room, balances and decorations are a student's page. */}
        {(isTeacher || isAdmin) ? (
          <div className="mb-8"><AdminTeacherHome /></div>
        ) : (
        <>
        {/*
          ── The student home, below the welcome card ──────────────
          Do next and the calendar are in the welcome card above. Then, in the
          order a student needs them: the cards for learning, how they are
          doing, and last the rewards beside their pet. Every card says what
          it is for under its name (shown on hover with a mouse, always on a
          touch screen), and the guide button lists them all in one place.
        */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold uppercase tracking-widest text-gray-500">{t('dash.sectionLearn')}</h2>
          <HomeGuide paletteId={paletteId} />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 auto-rows-fr mb-8">
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('challenges')}
                surfaceFrame={cardFrame('challenges')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/challenges')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead items={[{ icon: 'challenges', value: stats.challengesCount, alt: t('nav.challenges') }]} palette={paletteId} />
                  <div className="text-lg font-bold text-gray-900">{t('nav.challenges')}</div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t(isOn('quizzes') ? 'dash.purposeChallenges' : 'dash.purposeChallengesNoQuizzes')}</p>
            </div>
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('classes')}
                surfaceFrame={cardFrame('classes')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/classes')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead items={[{ icon: 'classes', value: stats.classesCount, alt: t('nav.classes') }]} palette={paletteId} />
                  <div className="text-lg font-bold text-gray-900">{t('nav.classes')}</div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeClasses')}</p>
            </div>
            {isOn('ask') && (
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('bubble-room')}
                surfaceFrame={cardFrame('bubble-room')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/bubble-room')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead items={[{ icon: 'bubble-room', value: openBubbles > 0 ? openBubbles : undefined, alt: t('nav.bubbleRoom') }]} palette={paletteId} />
                  <div className="text-lg font-bold text-gray-900">{t('nav.bubbleRoom')}</div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeBubble')}</p>
            </div>
            )}
            {isOn('explore') && (
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('explore')}
                surfaceFrame={cardFrame('explore')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/classes/explore')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead items={[{ icon: 'explore', alt: t('dash.explore') }]} palette={paletteId} />
                  <div className="text-lg font-bold text-gray-900">{t('dash.explore')}</div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeExplore')}</p>
            </div>
            )}
        </div>

        {user && isOn('progress') && (
          <section className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold uppercase tracking-widest text-gray-500">{t('dash.sectionProgress')}</h2>
              <button type="button" onClick={() => router.push('/progress')}
                className="text-xs font-semibold text-primary-700 hover:text-primary-800">
                {t('progress.seeAll')} →
              </button>
            </div>
            <StudyCurveSection userId={user.id} />
          </section>
        )}

        <h2 className="text-sm font-bold uppercase tracking-widest text-gray-500 mb-3">{t('dash.sectionRewards')}</h2>
        {/* Rewards on the left, the pet room on the right: smaller than the
            old 2x3 block, and beside the points it is spent with. Stacked
            on a phone, room last. */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-start mb-8">
          <div className="grid grid-cols-2 gap-4 sm:gap-6 auto-rows-fr">
            <div className="flex flex-col">
              <Card className="flex flex-col text-center hover:shadow-lg transition-shadow" surfaceImage={cardArt('total-score')} surfaceFrame={cardFrame('total-score')}>
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead
                    items={[
                      { icon: 'problem-points', value: stats.totalScore, alt: t('dash.totalScore') },
                      { icon: 'ta-points', value: stats.taScore, alt: t('settings.taScore') },
                    ]}
                    palette={paletteId}
                  />
                  <div className="text-lg font-bold text-gray-900">
                    {t('dash.totalScore')} <span className="text-gray-300">/</span>{' '}
                    {t('settings.taScore')}
                  </div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeScore')}</p>
            </div>
            {isOn('shop') && (
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('shop')}
                surfaceFrame={cardFrame('shop')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/shop')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead
                    items={[
                      { icon: 'shop-points', value: stats.spendableBalance, alt: t('dash.shopBalance') },
                      { icon: 'shop-ta-points', value: stats.taBalance, alt: t('shop.taPoints') },
                    ]}
                    palette={paletteId}
                  />
                  <div className="text-lg font-bold text-gray-900">
                    {t('dash.shopBalance')} <span className="text-gray-300">/</span> {t('shop.taPoints')}
                  </div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeShop')}</p>
            </div>
            )}
            {(isOn('pet') || isOn('looks')) && (
            <div className="flex flex-col">
              <Card
                surfaceImage={cardArt('decorations')}
                surfaceFrame={cardFrame('decorations')}
                className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
                onClick={() => router.push('/decorations')}
              >
                <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                  <TileHead items={[{ icon: 'decorations', alt: t('nav.decorations') }]} palette={paletteId} />
                  <div className="text-lg font-bold text-gray-900">{t('nav.decorations')}</div>
                </Card.Body>
              </Card>
              <p className="text-xs text-gray-600 text-center mt-2 px-1 leading-snug">{t('dash.purposeDecorations')}</p>
            </div>
            )}
          </div>
          {isOn('pet') && (
          <div
            id="pet-area"
            title={t('dash.purposePet')}
            /*
              `self-start` matters: a stretched item has both dimensions decided
              for it and ignores aspect-ratio, which crops the room and makes
              the overlays drift. Starting it lets the height follow the ratio.
            */
            className="self-start w-full rounded-3xl overflow-hidden relative"
            style={{
              /*
                ── The room is shown at its own shape, and that is load-bearing ──
                The background is painted with `cover`, but every overlay on top
                of it — the photo in the wall frame, and each animated zone — is
                positioned as a percentage of THIS BOX. Those two only agree when
                the box has the same aspect as the picture. `cover` on a wider box
                crops the top and bottom away and scales what is left, while the
                overlays go on stretching across the full box: the room loses its
                ceiling and its floor, and the animations drift off the things
                they animate.

                It matched by luck before. The old half-of-a-hero-row was about
                600x400 and pet-room-bg.png is 1536x1024 — both exactly 3:2 — so
                nothing was cropped and nothing drifted. Moving into the grid made
                the box 2:1 and broke both at once.

                Asking the image for its own ratio makes the agreement a rule
                rather than a coincidence, and it holds for any room a student
                picks, whatever shape it was drawn at.
              */
              aspectRatio: petRoomAspect ?? undefined,
              // Only until the image reports back. A fixed height after that
              // would fight the ratio and re-introduce the crop.
              minHeight: petRoomAspect ? undefined : '400px',
              backgroundImage: petRoomBgUrl ? `url(${petRoomBgUrl})` : undefined,
              backgroundSize: 'cover',
              backgroundPosition: 'center bottom',
            }}
          >
            {/* User's blindbox photo — clipped to the frame_slot area, rotated to match frame perspective */}
            {userPhotoUrl && petRoomFrameSlot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={userPhotoUrl}
                alt="Wall photo"
                className="absolute object-cover"
                style={{
                  left: `${petRoomFrameSlot.x}%`,
                  top: `${petRoomFrameSlot.y}%`,
                  width: `${petRoomFrameSlot.w}%`,
                  height: `${petRoomFrameSlot.h}%`,
                  transform: [
                    (petRoomFrameSlot.rotateY || petRoomFrameSlot.rotateX) ? 'perspective(800px)' : '',
                    petRoomFrameSlot.rotateY ? `rotateY(${petRoomFrameSlot.rotateY}deg)` : '',
                    petRoomFrameSlot.rotateX ? `rotateX(${petRoomFrameSlot.rotateX}deg)` : '',
                    petRoomFrameSlot.rotate ? `rotate(${petRoomFrameSlot.rotate}deg)` : '',
                  ].filter(Boolean).join(' ') || undefined,
                  transformOrigin: 'center center',
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* Animated zones — gentle ambient animation on specific objects */}
            {petRoomBgUrl && petRoomAnimZones.length > 0 && (
              <AnimatedRoomLayer imageUrl={petRoomBgUrl} zones={petRoomAnimZones} />
            )}

            <InlinePet />
          </div>
          )}
        </div>
        </>
        )}

      </main>
    </div>
  )
}
