'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import NotificationBell from '@/components/NotificationBell'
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
import { fetchPageData, isUnauthorized } from '@/lib/net/fetchPageData'
import type { DashboardData, MonthRaw } from '@/lib/dashboard/dashboardServer'
import { buildCalendarDays, computeDayStreak, monthRange, welcomeChallenges } from '@/lib/dashboard/clientViews'
import { PageError, PageSkeleton } from '@/components/ui/PageStatus'
import { TileHead } from '@/components/dashboard/TileHead'
import { DEFAULT_PALETTE_ID, paletteById } from '@/lib/ui/paperCard'
import { dashboardCardArt, dashboardCardFrame, type DashboardCardArt } from '@/lib/ui/dashboardCardArt'

// ── Study Curve section with lang toggle ────────────────────────────────────
function StudyCurveSection({ userId }: { userId: string }) {
  const [lang, setLang] = useState<'en' | 'zh'>('en')

  useEffect(() => {
    try {
      const stored = localStorage.getItem('lang') as 'en' | 'zh' | null
      if (stored === 'en' || stored === 'zh') setLang(stored)
    } catch (_) {}
  }, [])

  function switchLang(next: 'en' | 'zh') {
    setLang(next)
    try { localStorage.setItem('lang', next) } catch (_) {}
  }

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            {lang === 'zh' ? '📊 我的学习曲线' : '📊 My Study Curve'}
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {lang === 'zh'
              ? '按主题查看得分与完成度 — 点击主题查看挑战题'
              : 'Score & completion breakdown by topic — click a topic to see challenges'}
          </p>
        </div>
        {/* Language toggle */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
          <button
            onClick={() => switchLang('en')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
              lang === 'en' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            EN
          </button>
          <button
            onClick={() => switchLang('zh')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
              lang === 'zh' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            中文
          </button>
        </div>
      </div>
      <StudentStudyCurve userId={userId} lang={lang} />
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
  const [ungradedCount, setUngradedCount] = useState(0)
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
        {/* Stats Cards.

            The pet room is one of them now — a 2×2 block with the day's tiles
            above it, the reader's own numbers down its right, and navigation
            beneath, so it is surrounded rather than parked beside the greeting.

            The order below is one sequence for both roles, which is what keeps
            the top row identical whoever is reading: a teacher opening the page
            should not find it rearranged. Compared against the alternatives in
            docs/dashboard-layout-preview.html. */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 sm:auto-rows-fr mb-8">
          <Card 
            surfaceImage={cardArt('challenges')}
            surfaceFrame={cardFrame('challenges')}
            className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
            onClick={() => router.push('/challenges')}
          >
            <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
              <TileHead items={[{ icon: 'challenges', value: stats.challengesCount, alt: t('nav.challenges') }]} palette={paletteId} />
              <div className="text-gray-600 font-medium">{t('nav.challenges')}</div>
            </Card.Body>
          </Card>

          {/* Bubble Room — links to the user's first class bubble room, or /classes to pick */}
          <Card
            surfaceImage={cardArt('bubble-room')}
            surfaceFrame={cardFrame('bubble-room')}
            className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
            onClick={async () => {
              // Find the user's first enrolled class and navigate to its bubble room
              const supabaseClient = createClient()
              const { data: { user: u } } = await supabaseClient.auth.getUser()
              if (!u) { router.push('/classes'); return }
              router.push('/bubble-room')
            }}
          >
            <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
              {/* The number only appears once there is something waiting —
                  a nought beside the icon reads as a problem rather than as
                  a quiet inbox. */}
              <TileHead
                items={[{
                  icon: 'bubble-room',
                  value: openBubbles > 0 ? openBubbles : undefined,
                  alt: t('nav.bubbleRoom'),
                }]}
                palette={paletteId}
              />
              <div className="text-2xl font-bold text-gray-900 mb-1">{t('nav.bubbleRoom')}</div>
              <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">Q&amp;A</div>
            </Card.Body>
          </Card>

          {/* Decorations hub — book skins, pet room, etc. */}
          <Card
            surfaceImage={cardArt('decorations')}
            surfaceFrame={cardFrame('decorations')}
            className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
            onClick={() => router.push('/decorations')}
          >
            <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
              <TileHead items={[{ icon: 'decorations', alt: t('nav.decorations') }]} palette={paletteId} />
              <div className="text-3xl font-bold text-gray-900 mb-1">{t('nav.decorations')}</div>
              <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">Book &amp; Room</div>
            </Card.Body>
          </Card>

          {/* Admin: Book Skins managed via Decorations hub */}

          <div
            id="pet-area"
            /*
              Three rows on a wide screen, two below it, and `self-start` in
              both cases.

              `self-start` is the half that is easy to drop. The rows are equal
              (auto-rows-fr) and sized by whatever the tiles need, so the room's
              share of them is very nearly its own height but never exactly. A
              stretched grid item has both dimensions decided for it, and a box
              whose width and height are both already decided ignores
              aspect-ratio entirely — which is the crop above, back again, this
              time with no image ratio to blame. Starting the room instead lets
              it take its width from the columns and its height from the ratio,
              and leaves the remainder as a few pixels of gap.
            */
            className="col-span-2 sm:row-span-2 xl:row-span-3 self-start rounded-3xl overflow-hidden relative"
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

          {!isTeacher && !isAdmin && (
            <Card className="flex flex-col text-center hover:shadow-lg transition-shadow" surfaceImage={cardArt('total-score')} surfaceFrame={cardFrame('total-score')}>
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead
                  items={[
                    { icon: 'problem-points', value: stats.totalScore, alt: t('dash.totalScore') },
                    { icon: 'ta-points', value: stats.taScore, alt: t('settings.taScore') },
                  ]}
                  palette={paletteId}
                />
                <div className="text-gray-600 font-medium">
                  {t('dash.totalScore')} <span className="text-gray-300">/</span>{' '}
                  {t('settings.taScore')}
                </div>
              </Card.Body>
            </Card>
          )}

          {!isTeacher && !isAdmin && (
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
                <div className="text-gray-600 font-medium">
                  {t('dash.shopBalance')} <span className="text-gray-300">/</span> {t('shop.taPoints')}
                </div>
              </Card.Body>
            </Card>
          )}

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('grade')}
              surfaceFrame={cardFrame('grade')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow relative"
              onClick={() => router.push('/grading')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'grade', alt: t('dash.grade') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.grade')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.homework')}</div>
                {ungradedCount > 0 && (
                  <span className="absolute top-3 right-3 bg-amber-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    {ungradedCount}
                  </span>
                )}
              </Card.Body>
            </Card>
          )}

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('user-roles')}
              surfaceFrame={cardFrame('user-roles')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
              onClick={() => router.push('/students')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'user', alt: t('dash.userHistory') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.userHistory')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.history')}</div>
              </Card.Body>
            </Card>
          )}

          <Card 
            surfaceImage={cardArt('classes')}
            surfaceFrame={cardFrame('classes')}
            className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
            onClick={() => router.push('/classes')}
          >
            <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
              <TileHead items={[{ icon: 'classes', value: stats.classesCount, alt: t('nav.classes') }]} palette={paletteId} />
              <div className="text-gray-600 font-medium">{t('nav.classes')}</div>
            </Card.Body>
          </Card>

          <Card 
            surfaceImage={cardArt('explore')}
            surfaceFrame={cardFrame('explore')}
            className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
            onClick={() => router.push('/classes/explore')}
          >
            <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
              <TileHead items={[{ icon: 'explore', alt: t('dash.explore') }]} palette={paletteId} />
              <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.explore')}</div>
              <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('nav.classes')}</div>
            </Card.Body>
          </Card>

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('bank')}
              surfaceFrame={cardFrame('bank')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
              onClick={() => router.push('/admin/challenge-bank')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'bank', alt: t('dash.challengeBank') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.challengeBank')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.manage')}</div>
              </Card.Body>
            </Card>
          )}

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('scheduler')}
              surfaceFrame={cardFrame('scheduler')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
              onClick={() => router.push('/admin/schedules')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'scheduler', alt: t('dash.scheduler') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.scheduler')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.manage')}</div>
              </Card.Body>
            </Card>
          )}

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('tags')}
              surfaceFrame={cardFrame('tags')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
              onClick={() => router.push('/admin/tags')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'tags', alt: t('dash.tags') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('dash.tags')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.manage')}</div>
              </Card.Body>
            </Card>
          )}

          {(isTeacher || isAdmin) && (
            <Card 
              surfaceImage={cardArt('shop')}
              surfaceFrame={cardFrame('shop')}
              className="flex flex-col text-center cursor-pointer hover:shadow-lg transition-shadow"
              onClick={() => router.push('/admin/shop')}
            >
              <Card.Body className="flex-1 flex flex-col items-center justify-start pt-7">
                <TileHead items={[{ icon: 'shop-points', alt: t('nav.shop') }]} palette={paletteId} />
                <div className="text-3xl font-bold text-gray-900 mb-1">{t('nav.shop')}</div>
                <div className="text-gray-500 text-xs font-medium uppercase tracking-wide">{t('dash.manage')}</div>
              </Card.Body>
            </Card>
          )}
        </div>
        </>
        )}

        {/* ── Study Curve — students only ─────────────────────────────── */}
        {!isTeacher && !isAdmin && user && (
          <StudyCurveSection userId={user.id} />
        )}

      </main>
    </div>
  )
}
