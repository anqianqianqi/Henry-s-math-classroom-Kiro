'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { Card } from '@/components/ui/Card'
import { runSchedulerForClass } from '@/lib/scheduler'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { schoolDateString, schoolDateOffset } from '@/lib/utils/timezone'
import { HenryProblemSheet } from '@/components/HenryProblemSheet'
import { readStoredHenryProblem } from '@/lib/henryproblem'

/** A challenge-bank item as shown in the assign-from-bank modal. */
interface BankChallenge {
  id: string
  title: string
  description: string
  tag_ids: string[]
  image_url?: string | null
  max_points?: number | null
  /** Editable .henryproblem snapshot, graph stripped. Null for plain challenges. */
  henryproblem?: unknown
}

interface Challenge {
  id: string
  title: string
  description: string
  challenge_date: string
  created_at: string
  tag_ids?: string[]
  max_points?: number | null
  submission_count?: number
  total_students?: number
  completion_rate?: number
  class_names?: string[]
  source_bank_id?: string | null
  // All dates this bank item was assigned (for student history view)
  assignment_dates?: string[]
  // Student-specific
  my_points?: number | null
  my_is_locked?: boolean
  my_submitted?: boolean
}

export default function ChallengesPage() {
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [filteredChallenges, setFilteredChallenges] = useState<Challenge[]>([])
  const [loading, setLoading] = useState(true)
  const [isTeacher, setIsTeacher] = useState(false)
  const [classes, setClasses] = useState<Array<{id: string, name: string}>>([])
  
  // Filter and search state
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedClass, setSelectedClass] = useState<string>('all')
  const [dateFilter, setDateFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<string>('date-desc')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false)
  const [availableTagsMap, setAvailableTagsMap] = useState<Record<string, string>>({}) // id → name
  const [allTagData, setAllTagData] = useState<any[]>([]) // raw tag data with all names
  /**
   * Tag names come from challenge_tag_names, which has a row per language, so
   * they follow the global UI language rather than a separate control. The old
   * per-page dropdown that set this is gone — two language switches that could
   * disagree was the confusing part.
   */
  const { t, language } = useLanguage()
  const tagLang = language
  const tagDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (tagDropdownRef.current && !tagDropdownRef.current.contains(e.target as Node)) {
        setTagDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Rebuild tag map when language changes
  useEffect(() => {
    if (allTagData.length === 0) return
    const tagMap: Record<string, string> = {}
    allTagData.forEach((t: any) => {
      const name = t.challenge_tag_names?.find((n: any) => n.language === tagLang)?.name
        || t.challenge_tag_names?.find((n: any) => n.language === 'en')?.name
        || t.challenge_tag_names?.find((n: any) => n.language === 'zh')?.name
        || t.id.slice(0, 8)
      tagMap[t.id] = name
    })
    setAvailableTagsMap(tagMap)
  }, [tagLang, allTagData])
  
  // Pagination state
  const [showAllUpcoming, setShowAllUpcoming] = useState(false)
  const [showAllPast, setShowAllPast] = useState(false)
  const ITEMS_PER_PAGE = 10

  // Week grid (teacher only) — map of classId → (dateStr → {id, title})
  const [weekGrid, setWeekGrid] = useState<Record<string, Record<string, {id: string, title: string}[]>>>({})
  const [weekGridClasses, setWeekGridClasses] = useState<Array<{id: string, name: string}>>([])
  const [weekDates, setWeekDates] = useState<string[]>([])

  // Assign-from-bank modal state
  const [pickTarget, setPickTarget] = useState<{ classId: string, className: string, date: string } | null>(null)
  const [bankChallenges, setBankChallenges] = useState<BankChallenge[]>([])
  const [bankTagMap, setBankTagMap] = useState<Record<string, string>>({}) // tagId → name
  const [bankSearch, setBankSearch] = useState('')
  const [bankLoading, setBankLoading] = useState(false)
  const [assigning, setAssigning] = useState(false)
  // Set of bank IDs that have been published to the target class with ≥2 submissions
  const [usedBankIds, setUsedBankIds] = useState<Set<string>>(new Set())
  const [showUsed, setShowUsed] = useState(false)
  // Two-step confirm: null = browse, non-null = confirm stage
  const [pendingChallenge, setPendingChallenge] = useState<BankChallenge | null>(null)
  // Lightbox for zoomed image preview
  const [imgLightbox, setImgLightbox] = useState<string | null>(null)
  
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    loadChallenges()
  }, [])

  useEffect(() => {
    applyFiltersAndSort()
  }, [challenges, searchQuery, selectedClass, dateFilter, sortBy, selectedTags])

  async function loadChallenges() {
    const { data: { user } } = await supabase.auth.getUser()
    
    if (!user) {
      router.push('/login')
      return
    }

    // Check if user is teacher or admin
    const { data: roles } = await supabase
      .from('user_roles')
      .select('role_id')
      .eq('user_id', user.id)
      .is('class_id', null)

    let teacherRole = false
    let adminRole = false
    if (roles && roles.length > 0) {
      const { data: roleData } = await supabase
        .from('roles')
        .select('name')
        .in('id', roles.map((r: any) => r.role_id))

      teacherRole = roleData?.some((r: any) => r.name === 'teacher') || false
      adminRole = roleData?.some((r: any) => r.name === 'administrator') || false
    }
    
    const canSeeAll = teacherRole || adminRole
    setIsTeacher(canSeeAll)

    if (canSeeAll) {
      // Parallel: classes list + tags + all challenges + week grid
      const [
        { data: classesData },
        { data: tagsData },
        { data: challengesData },
      ] = await Promise.all([
        supabase.from('classes').select('id, name').eq('is_active', true).order('name'),
        supabase.from('challenge_tags').select('id, challenge_tag_names(language, name)').order('created_at'),
        supabase.from('daily_challenges').select('*').eq('is_hidden', false).order('challenge_date', { ascending: false }),
      ])

      setClasses(classesData || [])
      setAllTagData(tagsData || [])
      const tagMap: Record<string, string> = {}
      tagsData?.forEach((t: any) => {
        const name = t.challenge_tag_names?.find((n: any) => n.language === tagLang)?.name
          || t.challenge_tag_names?.find((n: any) => n.language === 'en')?.name
          || t.challenge_tag_names?.find((n: any) => n.language === 'zh')?.name
          || t.id.slice(0, 8)
        tagMap[t.id] = name
      })
      setAvailableTagsMap(tagMap)

      // Load week grid in the background — don't block challenge list rendering
      loadWeekGrid()

      // Show the list as soon as we have it, then fill stats in afterwards.
      // The stat queries in loadTeacherStats are the slowest requests on this
      // page (~1s cold); blocking first render on them left the list empty that
      // whole time. Stat fields stay undefined until they arrive — the JSX
      // guards on `submission_count !== undefined`, so the stats row appears
      // when the data does rather than flashing zeros.
      setChallenges(challengesData || [])
      setLoading(false)
      loadTeacherStats(challengesData || [])
    } else {
      // Students see challenges assigned to their classes
      const { data: classMembers } = await supabase
        .from('class_members')
        .select('class_id')
        .eq('user_id', user.id)

      const classIds = classMembers?.map(cm => cm.class_id) || []

      if (classIds.length === 0) {
        // Even without class memberships, check individual assignments
        const { data: individualOnly } = await supabase
          .from('challenge_student_assignments')
          .select('challenge_id')
          .eq('student_id', user.id)

        if (!individualOnly || individualOnly.length === 0) {
          setLoading(false)
          return
        }

        // Load individually assigned challenges
        const indivIds = [...new Set(individualOnly.map(a => a.challenge_id))]
        // Only show challenges from the past 10 days
        const tenDaysAgoStr = schoolDateOffset(-10)

        const { data: challengesData } = await supabase
          .from('daily_challenges')
          .select('*')
          .in('id', indivIds)
          .lte('challenge_date', schoolDateString())
          .gte('challenge_date', tenDaysAgoStr)
          .order('challenge_date', { ascending: false })

        setChallenges(challengesData || [])
        setLoading(false)
        return
      }

      // Run scheduler for each class (lazy execution)
      for (const classId of classIds) {
        await runSchedulerForClass(supabase, classId)
      }

      // Load class names for filter dropdown
      const { data: classesData } = await supabase
        .from('classes')
        .select('id, name')
        .in('id', classIds)
        .order('name')
      setClasses(classesData || [])

      // Load tag names for students too
      const { data: tagsData } = await supabase
        .from('challenge_tags')
        .select('id, challenge_tag_names(language, name)')
        .order('created_at')
      setAllTagData(tagsData || [])
      const tagMap: Record<string, string> = {}
      tagsData?.forEach((t: any) => {
        const name = t.challenge_tag_names?.find((n: any) => n.language === tagLang)?.name
          || t.challenge_tag_names?.find((n: any) => n.language === 'en')?.name
          || t.challenge_tag_names?.find((n: any) => n.language === 'zh')?.name
          || t.id.slice(0, 8)
        tagMap[t.id] = name
      })
      setAvailableTagsMap(tagMap)

      const { data: assignments } = await supabase
        .from('challenge_assignments')
        .select('challenge_id')
        .in('class_id', classIds)

      const classAssignedIds = assignments?.map(a => a.challenge_id) || []

      // Also check individual student assignments
      const { data: individualAssignments } = await supabase
        .from('challenge_student_assignments')
        .select('challenge_id')
        .eq('student_id', user.id)

      const individualIds = individualAssignments?.map(a => a.challenge_id) || []

      // Merge and deduplicate challenge IDs from both sources
      const challengeIds = [...new Set([...classAssignedIds, ...individualIds])]

      if (challengeIds.length === 0) {
        setLoading(false)
        return
      }

      // Only show challenges from the past 10 days for class assignments,
      // but individually assigned challenges should always show regardless of date
      const tenDaysAgoStr = schoolDateOffset(-10)

      // Fetch class-assigned challenges (10-day window)
      const classOnlyIds = classAssignedIds.filter(id => !individualIds.includes(id))
      const indivOnlyIds = individualIds.filter(id => !classAssignedIds.includes(id))
      const bothIds = classAssignedIds.filter(id => individualIds.includes(id))

      // All IDs that need the 10-day window (class-assigned or both)
      const windowIds = [...new Set([...classOnlyIds, ...bothIds])]
      // IDs that are individual-only (no date restriction)
      const noWindowIds = indivOnlyIds

      const [windowResult, noWindowResult] = await Promise.all([
        windowIds.length > 0
          ? supabase
              .from('daily_challenges')
              .select('*')
              .in('id', windowIds)
              .eq('is_hidden', false)
              .lte('challenge_date', schoolDateString())
              .gte('challenge_date', tenDaysAgoStr)
              .order('challenge_date', { ascending: false })
          : Promise.resolve({ data: [] }),
        noWindowIds.length > 0
          ? supabase
              .from('daily_challenges')
              .select('*')
              .in('id', noWindowIds)
              .eq('is_hidden', false)
              .lte('challenge_date', schoolDateString())
              .order('challenge_date', { ascending: false })
          : Promise.resolve({ data: [] }),
      ])

      const allFetched = [...(windowResult.data || []), ...(noWindowResult.data || [])]

      // Deduplicate challenges
      const uniqueChallenges = allFetched.filter(
        (c, i, arr) => arr.findIndex(x => x.id === c.id) === i
      )
      const challengesData = uniqueChallenges

      // Load class names and submission data for each challenge
      if (challengesData.length > 0) {
        // Load student's submissions for all challenges.
        // Fetch all of the student's submissions at once (by challenge_id and bank_item_id).
        const { data: allMySubmissions } = await supabase
          .from('challenge_submissions')
          .select('id, challenge_id, bank_item_id, points, is_locked')
          .eq('user_id', user.id)

        // Build two maps: by challenge_id and by bank_item_id (for republished challenges)
        const subByChallenge = new Map<string, any>()
        const subByBankItem = new Map<string, any>()
        for (const s of allMySubmissions || []) {
          if (s.challenge_id) subByChallenge.set(s.challenge_id, s)
          if (s.bank_item_id) subByBankItem.set(s.bank_item_id, s)
        }

        // Helper: find a submission for a challenge
        const findSub = (c: any) => {
          // 1. Direct match by challenge_id
          const byId = subByChallenge.get(c.id)
          if (byId) return byId
          // 2. Match by source_bank_id (submission from a previous instance of this bank item)
          if (c.source_bank_id) {
            const byBank = subByBankItem.get(c.source_bank_id)
            if (byBank) return byBank
          }
          return null
        }

        // Challenges where the student has submitted but is no longer assigned
        const assignedIds = new Set(challengesData.map(c => c.id))
        const submittedUnassignedIds = (allMySubmissions || [])
          .map(s => s.challenge_id)
          .filter((id): id is string => !!id && !assignedIds.has(id))

        let extraChallenges: any[] = []
        if (submittedUnassignedIds.length > 0) {
          const { data: extraData } = await supabase
            .from('daily_challenges')
            .select('*')
            .in('id', submittedUnassignedIds)
            .order('challenge_date', { ascending: false })
          extraChallenges = extraData || []
        }

        const allChallenges = [
          ...challengesData,
          ...extraChallenges.filter(c => !assignedIds.has(c.id)),
        ]

        // Build a map of source_bank_id → all challenge_dates (for history display)
        const bankIdToDates = new Map<string, string[]>()
        for (const c of allChallenges) {
          if (c.source_bank_id && c.challenge_date) {
            const existing = bankIdToDates.get(c.source_bank_id) || []
            if (!existing.includes(c.challenge_date)) {
              existing.push(c.challenge_date)
            }
            bankIdToDates.set(c.source_bank_id, existing)
          }
        }

        // Deduplicate by source_bank_id for student view:
        // keep only the most recent shell per bank item (for navigation/display),
        // but attach all assignment dates so history is complete.
        const seenBankIds = new Set<string>()
        const deduped: typeof allChallenges = []
        // Sort most-recent first so we keep the latest shell
        const sorted = [...allChallenges].sort((a, b) =>
          (b.challenge_date || '').localeCompare(a.challenge_date || '')
        )
        for (const c of sorted) {
          const bankId = c.source_bank_id
          if (bankId) {
            if (seenBankIds.has(bankId)) continue
            seenBankIds.add(bankId)
          }
          deduped.push(c)
        }

        // Bulk-fetch class names for all deduped challenges (one query instead of N)
        const dedupedIds = deduped.map(c => c.id)
        const { data: bulkAssignments } = dedupedIds.length > 0
          ? await supabase.from('challenge_assignments').select('challenge_id, class_id').in('challenge_id', dedupedIds)
          : { data: [] }
        const { data: bulkClasses } = await supabase.from('classes').select('id, name')
        const bulkClassNameMap = new Map((bulkClasses || []).map((c: any) => [c.id, c.name]))
        const classNamesByChallengeMap = new Map<string, string[]>()
        for (const a of bulkAssignments || []) {
          const list = classNamesByChallengeMap.get(a.challenge_id) || []
          const name = bulkClassNameMap.get(a.class_id)
          if (name) list.push(name)
          classNamesByChallengeMap.set(a.challenge_id, list)
        }

        const withExtras = deduped.map((c) => {
            const names = classNamesByChallengeMap.get(c.id) || []
            const sub = findSub(c)
            const allDates = c.source_bank_id
              ? (bankIdToDates.get(c.source_bank_id) || [c.challenge_date]).sort()
              : [c.challenge_date]
            return {
              ...c,
              class_names: names,
              assignment_dates: allDates,
              my_submitted: !!sub,
              my_points: sub?.points ?? null,
              my_is_locked: sub?.is_locked ?? false,
            }
          })
        setChallenges(withExtras)
      } else {
        setChallenges([])
      }
    }
    
    setLoading(false)
  }

  // Teacher/admin per-challenge stats. Runs after the list has already
  // rendered (see loadChallenges) and merges results in when they land.
  async function loadTeacherStats(challengesData: any[]) {
    const challengeIds = challengesData.map((c: any) => c.id)
    if (challengeIds.length === 0) return

    // Fetch everything in parallel
    const [
      { data: allAssignments },
      { data: allSubmissions },
      { data: allIndivAssignments },
      { data: allClasses },
    ] = await Promise.all([
      supabase.from('challenge_assignments').select('challenge_id, class_id').in('challenge_id', challengeIds),
      supabase.from('challenge_submissions').select('challenge_id').in('challenge_id', challengeIds),
      supabase.from('challenge_student_assignments').select('challenge_id, student_id').in('challenge_id', challengeIds),
      supabase.from('classes').select('id, name').eq('is_active', true),
    ])

    // Build lookup maps
    const classNameMap = new Map((allClasses || []).map((c: any) => [c.id, c.name]))

    // submissions per challenge
    const submissionCountMap = new Map<string, number>()
    for (const s of allSubmissions || []) {
      submissionCountMap.set(s.challenge_id, (submissionCountMap.get(s.challenge_id) || 0) + 1)
    }

    // class_ids per challenge
    const classIdsByChallengeMap = new Map<string, string[]>()
    for (const a of allAssignments || []) {
      const list = classIdsByChallengeMap.get(a.challenge_id) || []
      list.push(a.class_id)
      classIdsByChallengeMap.set(a.challenge_id, list)
    }

    // individual student_ids per challenge
    const indivStudentsByChallengeMap = new Map<string, Set<string>>()
    for (const a of allIndivAssignments || []) {
      const set = indivStudentsByChallengeMap.get(a.challenge_id) || new Set<string>()
      set.add(a.student_id)
      indivStudentsByChallengeMap.set(a.challenge_id, set)
    }

    // Fetch class members for all class IDs in one query
    const allClassIds = [...new Set((allAssignments || []).map((a: any) => a.class_id))]
    const { data: allClassMembers } = allClassIds.length > 0
      ? await supabase.from('class_members').select('class_id, user_id').in('class_id', allClassIds)
      : { data: [] }

    // members per class
    const membersByClassMap = new Map<string, string[]>()
    for (const m of allClassMembers || []) {
      const list = membersByClassMap.get(m.class_id) || []
      list.push(m.user_id)
      membersByClassMap.set(m.class_id, list)
    }

    // Now build per-challenge stats entirely in JS — zero extra queries
    const statsById = new Map<string, any>()
    for (const challenge of challengesData) {
      const classIds = classIdsByChallengeMap.get(challenge.id) || []
      const studentSet = new Set<string>()
      for (const cid of classIds) {
        for (const uid of (membersByClassMap.get(cid) || [])) studentSet.add(uid)
      }
      for (const uid of (indivStudentsByChallengeMap.get(challenge.id) || new Set())) {
        studentSet.add(uid)
      }
      const submissionCount = submissionCountMap.get(challenge.id) || 0
      const totalStudents = studentSet.size
      const completionRate = totalStudents > 0 ? Math.round((submissionCount / totalStudents) * 100) : 0
      const classNames = classIds.map((cid: string) => classNameMap.get(cid)).filter(Boolean)
      statsById.set(challenge.id, {
        submission_count: submissionCount,
        total_students: totalStudents,
        completion_rate: completionRate,
        class_names: classNames,
      })
    }

    // Merge onto whatever is currently rendered rather than replacing it, so a
    // refresh that lands mid-flight doesn't get clobbered by stale rows.
    setChallenges(prev =>
      prev.map(c => (statsById.has(c.id) ? { ...c, ...statsById.get(c.id) } : c))
    )
  }

  async function loadChallengeStats(challengeId: string) {
    // Get submission count
    const { count: submissionCount } = await supabase
      .from('challenge_submissions')
      .select('*', { count: 'exact', head: true })
      .eq('challenge_id', challengeId)

    // Get total students: class-assigned + individually assigned (deduplicated)
    const { data: classAssignments } = await supabase
      .from('challenge_assignments')
      .select('class_id')
      .eq('challenge_id', challengeId)

    // Collect all student IDs from class assignments
    const classStudentIds = new Set<string>()
    if (classAssignments && classAssignments.length > 0) {
      const classIds = classAssignments.map(a => a.class_id)
      const { data: classMembers } = await supabase
        .from('class_members')
        .select('user_id')
        .in('class_id', classIds)
      for (const m of classMembers || []) classStudentIds.add(m.user_id)
    }

    // Collect individually assigned student IDs
    const { data: individualAssignments } = await supabase
      .from('challenge_student_assignments')
      .select('student_id')
      .eq('challenge_id', challengeId)
    for (const a of individualAssignments || []) classStudentIds.add(a.student_id)

    const totalStudents = classStudentIds.size

    const completionRate = totalStudents > 0
      ? Math.round(((submissionCount || 0) / totalStudents) * 100)
      : 0

    return {
      submission_count: submissionCount || 0,
      total_students: totalStudents,
      completion_rate: completionRate
    }
  }

  async function loadChallengeClasses(challengeId: string) {
    const { data: assignments } = await supabase
      .from('challenge_assignments')
      .select(`
        class_id,
        classes:class_id(name)
      `)
      .eq('challenge_id', challengeId)

    return assignments?.map((a: any) => a.classes?.name).filter(Boolean) || []
  }

  // ── Assign-from-bank modal ────────────────────────────────────────────────
  async function openPickModal(classId: string, className: string, date: string) {
    setPickTarget({ classId, className, date })
    setBankSearch('')
    setShowUsed(false)
    setPendingChallenge(null)
    setBankLoading(true)

    const [{ data: challenges }, { data: tagsData }] = await Promise.all([
      supabase
        .from('challenge_bank')
        .select('id, title, description, tag_ids, image_url, max_points, henryproblem')
        .order('created_at', { ascending: false }),
      supabase
        .from('challenge_tags')
        .select('id, challenge_tag_names(language, name)')
        .order('created_at'),
    ])
    setBankChallenges(
      (challenges || []).map((c: any) => ({ ...c, tag_ids: c.tag_ids || [] }))
    )

    // Build tag name map
    const tagMap: Record<string, string> = {}
    for (const t of tagsData || []) {
      const name =
        (t as any).challenge_tag_names?.find((n: any) => n.language === 'en')?.name ||
        (t as any).challenge_tag_names?.find((n: any) => n.language === 'zh')?.name ||
        (t as any).id.slice(0, 8)
      tagMap[(t as any).id] = name
    }
    setBankTagMap(tagMap)

    // Find bank items published to this class with ≥2 submissions
    // Step 1: daily_challenges assigned to this class that have a source_bank_id
    const { data: assignedChallenges } = await supabase
      .from('challenge_assignments')
      .select('challenge_id')
      .eq('class_id', classId)

    const assignedIds = (assignedChallenges || []).map((a: any) => a.challenge_id)

    const usedIds = new Set<string>()
    if (assignedIds.length > 0) {
      // Step 2: get source_bank_id for those challenges
      const { data: dcRows } = await supabase
        .from('daily_challenges')
        .select('id, source_bank_id')
        .in('id', assignedIds)
        .not('source_bank_id', 'is', null)

      if (dcRows && dcRows.length > 0) {
        // Step 3: count submissions for each
        const dcIds = dcRows.map((r: any) => r.id)
        const { data: subCounts } = await supabase
          .from('challenge_submissions')
          .select('challenge_id')
          .in('challenge_id', dcIds)

        // Count per challenge
        const countMap: Record<string, number> = {}
        for (const s of subCounts || []) {
          countMap[s.challenge_id] = (countMap[s.challenge_id] || 0) + 1
        }

        // Mark bank IDs whose published instance has ≥2 submissions
        for (const row of dcRows) {
          if ((countMap[row.id] || 0) >= 2 && row.source_bank_id) {
            usedIds.add(row.source_bank_id)
          }
        }
      }
    }
    setUsedBankIds(usedIds)
    setBankLoading(false)
  }

  async function handleUnassignChallenge(challengeId: string, classId: string) {
    if (!confirm('Remove this challenge from the schedule? This will delete the assignment for this class.')) return
    // Remove the class assignment
    await supabase
      .from('challenge_assignments')
      .delete()
      .eq('challenge_id', challengeId)
      .eq('class_id', classId)

    // If no other class assignments remain for this challenge, delete the daily_challenge row
    // so it no longer appears in Today's Challenges (same behaviour as the Delete button)
    const { count: remainingAssignments } = await supabase
      .from('challenge_assignments')
      .select('challenge_id', { count: 'exact', head: true })
      .eq('challenge_id', challengeId)

    if ((remainingAssignments ?? 0) === 0) {
      // Soft-delete: mark hidden so it disappears from teacher view and Today's Challenges,
      // but the row is preserved so students can still see their date history.
      await supabase
        .from('daily_challenges')
        .update({ is_hidden: true })
        .eq('id', challengeId)
    }

    // Refresh the week grid and challenge list
    await loadChallenges()
  }

  async function handleAssignFromBank(bankChallenge: BankChallenge) {
    if (!pickTarget) return
    setAssigning(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      // ── Find previous instances of this bank item assigned to this class ──
      // 1. All daily_challenges with same source_bank_id assigned to this class
      const { data: prevAssignments } = await supabase
        .from('challenge_assignments')
        .select('challenge_id')
        .eq('class_id', pickTarget.classId)

      const prevChallengeIds = (prevAssignments || []).map((a: any) => a.challenge_id)

      let oldChallengeIds: string[] = []
      if (prevChallengeIds.length > 0) {
        const { data: oldDcs } = await supabase
          .from('daily_challenges')
          .select('id')
          .in('id', prevChallengeIds)
          .eq('source_bank_id', bankChallenge.id)
        oldChallengeIds = (oldDcs || []).map((r: any) => r.id)
      }

      // Create new daily_challenge instance
      const { data: newChallenge, error: insertErr } = await supabase
        .from('daily_challenges')
        .insert({
          title: bankChallenge.title,
          description: bankChallenge.description,
          challenge_date: pickTarget.date,
          created_by: user.id,
          source_bank_id: bankChallenge.id,
          tag_ids: bankChallenge.tag_ids || [],
          image_url: bankChallenge.image_url || null,
          max_points: bankChallenge.max_points ?? 100,
          henryproblem: bankChallenge.henryproblem ?? null,
        })
        .select('id')
        .single()

      if (insertErr || !newChallenge) throw insertErr || new Error('Insert failed')

      // Assign new challenge to the class
      const { error: assignErr } = await supabase.from('challenge_assignments').insert({
        challenge_id: newChallenge.id,
        class_id: pickTarget.classId,
        assigned_by: user.id,
      })
      // Without this the problem showed in the grid until the next reload and
      // then disappeared, because it was never actually given to the class.
      if (assignErr) throw assignErr

      // ── Remove old assignments for this bank item from this class ──
      // Submissions are now tied to bank_item_id, so they survive automatically.
      // Soft-hide the old daily_challenge shells so they don't appear as duplicates
      // in the teacher's list, but they remain in the DB for student date history.
      if (oldChallengeIds.length > 0) {
        for (const oldId of oldChallengeIds) {
          // Remove the class assignment
          await supabase
            .from('challenge_assignments')
            .delete()
            .eq('challenge_id', oldId)
            .eq('class_id', pickTarget.classId)

          // Check if this old shell is still assigned to any other class.
          // If not, soft-hide it so it doesn't clutter the teacher's list.
          const { count: remainingAssignments } = await supabase
            .from('challenge_assignments')
            .select('challenge_id', { count: 'exact', head: true })
            .eq('challenge_id', oldId)

          if ((remainingAssignments ?? 0) === 0) {
            await supabase
              .from('daily_challenges')
              .update({ is_hidden: true })
              .eq('id', oldId)
          }
        }
      }

      // ── Backfill bank_item_id on orphaned submissions ──
      // Submissions created before the bank_item_id migration may have bank_item_id = NULL.
      // When republishing the same bank item, patch those old submissions now so that
      // the challenge detail page can surface them via bank_item_id lookup.
      // We target submissions whose challenge_id is one of the old instances OR whose
      // challenge_id is now NULL (deleted challenge) but user is in this class.
      try {
        // Patch submissions linked to old daily_challenge instances of this bank item
        if (oldChallengeIds.length > 0) {
          await supabase
            .from('challenge_submissions')
            .update({ bank_item_id: bankChallenge.id })
            .in('challenge_id', oldChallengeIds)
            .is('bank_item_id', null)
        }

        // Also patch orphaned submissions (challenge_id IS NULL) whose user was in this class
        // at the time — we can't know for certain which bank item they belong to, so we skip
        // those (the manual SQL fix is the only safe option for them).
      } catch (_) {
        // Non-critical: best-effort backfill
      }

      // Update the local grid immediately — append to the array for this date
      setWeekGrid(prev => {
        const classGrid = prev[pickTarget.classId] || {}
        const existing = classGrid[pickTarget.date] || []
        return {
          ...prev,
          [pickTarget.classId]: {
            ...classGrid,
            [pickTarget.date]: [...existing, { id: newChallenge.id, title: bankChallenge.title }],
          },
        }
      })

      setPickTarget(null)
      // Refresh the full challenge list so Today's Challenges updates
      await loadChallenges()
    } catch (err: any) {
      alert('Failed to assign: ' + (err?.message || err))
    } finally {
      setAssigning(false)
    }
  }

  // ── Week schedule grid (teacher only) ────────────────────────────────────
  async function loadWeekGrid() {
    // Build date columns: today + next 7 days
    const dates: string[] = []
    for (let i = 0; i <= 7; i++) {
      dates.push(schoolDateOffset(i))
    }
    setWeekDates(dates)

    // Fetch all active classes
    const { data: allClasses } = await supabase
      .from('classes')
      .select('id, name')
      .eq('is_active', true)
      .order('name')
    const classList = allClasses || []
    setWeekGridClasses(classList)

    if (classList.length === 0) return

    // Fetch the challenges dated inside the window first. This set is small
    // (a few per class per day), whereas challenge_assignments holds every
    // assignment ever made. Fetching all assignments ran into Supabase's
    // 1000-row cap (an unordered cut, so new rows could be the ones dropped),
    // and passing thousands of ids back in an .in() filter can overflow the
    // request URL. Either way a newly added problem could vanish from the
    // grid as soon as it reloaded.
    const { data: challengesInRange, error: chErr } = await supabase
      .from('daily_challenges')
      .select('id, title, challenge_date')
      .eq('is_hidden', false)
      .gte('challenge_date', dates[0])
      .lte('challenge_date', dates[dates.length - 1])
    // On a failed load keep what is on screen rather than blanking the grid.
    if (chErr) { console.error('Week grid: challenges failed to load', chErr); return }
    if (!challengesInRange || challengesInRange.length === 0) { setWeekGrid({}); return }

    const { data: assignments, error: asErr } = await supabase
      .from('challenge_assignments')
      .select('class_id, challenge_id')
      .in('challenge_id', challengesInRange.map(c => c.id))
      .in('class_id', classList.map(c => c.id))
    if (asErr) { console.error('Week grid: assignments failed to load', asErr); return }

    // Build lookup: challengeId → {title, challenge_date}
    const challengeMap = new Map(
      (challengesInRange || []).map(c => [c.id, c])
    )

    // Build grid: classId → dateStr → [{id, title}, ...]
    const grid: Record<string, Record<string, {id: string, title: string}[]>> = {}
    for (const cls of classList) {
      grid[cls.id] = {}
    }
    for (const a of assignments || []) {
      const ch = challengeMap.get(a.challenge_id)
      if (ch && grid[a.class_id] !== undefined) {
        if (!grid[a.class_id][ch.challenge_date]) {
          grid[a.class_id][ch.challenge_date] = []
        }
        grid[a.class_id][ch.challenge_date].push({ id: ch.id, title: ch.title })
      }
    }
    setWeekGrid(grid)
  }

  function applyFiltersAndSort() {
    let filtered = [...challenges]

    // Apply search filter (matches title, description, and tag names)
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(c => 
        c.title.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query) ||
        c.tag_ids?.some(id => (availableTagsMap[id] || '').toLowerCase().includes(query))
      )
    }

    // Apply class filter
    if (selectedClass !== 'all') {
      filtered = filtered.filter(c => 
        c.class_names?.some(name => name === selectedClass)
      )
    }

    // Apply tag filter
    if (selectedTags.length > 0) {
      filtered = filtered.filter(c => selectedTags.every(t => c.tag_ids?.includes(t)))
    }

    // Apply date filter
    const today = schoolDateString()
    if (dateFilter === 'today') {
      filtered = filtered.filter(c => c.challenge_date === today)
    } else if (dateFilter === 'upcoming') {
      filtered = filtered.filter(c => c.challenge_date && c.challenge_date > today)
    } else if (dateFilter === 'past') {
      filtered = filtered.filter(c => c.challenge_date && c.challenge_date < today)
    } else if (dateFilter === 'this-week') {
      const weekFromNowStr = schoolDateOffset(7)
      filtered = filtered.filter(c => 
        c.challenge_date && c.challenge_date >= today && c.challenge_date <= weekFromNowStr
      )
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return (b.challenge_date || '').localeCompare(a.challenge_date || '')
        case 'date-asc':
          return (a.challenge_date || '').localeCompare(b.challenge_date || '')
        case 'submissions-desc':
          return (b.submission_count || 0) - (a.submission_count || 0)
        case 'submissions-asc':
          return (a.submission_count || 0) - (b.submission_count || 0)
        case 'completion-desc':
          return (b.completion_rate || 0) - (a.completion_rate || 0)
        case 'completion-asc':
          return (a.completion_rate || 0) - (b.completion_rate || 0)
        default:
          return 0
      }
    })

    setFilteredChallenges(filtered)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4">🎯</div>
          <p className="text-gray-600">{t('challenge.loadingList')}</p>
        </div>
      </div>
    )
  }

  const today = schoolDateString()
  const displayChallenges = filteredChallenges.length > 0 ? filteredChallenges : challenges
  // For teachers: deduplicate by source_bank_id so the same bank item published
  // to multiple classes only appears once in Today's Challenges.
  // The kept entry gets ALL class names merged from the duplicates.
  const deduplicateForTeacher = (list: typeof displayChallenges) => {
    if (!isTeacher) return list
    const bankIdMap = new Map<string, typeof displayChallenges[0]>()
    const result: typeof displayChallenges = []
    for (const c of list) {
      const bankId = (c as any).source_bank_id
      if (!bankId) {
        result.push(c)
        continue
      }
      if (bankIdMap.has(bankId)) {
        // Merge class names into the existing entry
        const existing = bankIdMap.get(bankId)!
        const merged = [
          ...new Set([...(existing.class_names || []), ...(c.class_names || [])])
        ]
        const mergedSubs = (existing.submission_count || 0) + (c.submission_count || 0)
        const mergedStudents = (existing.total_students || 0) + (c.total_students || 0)
        const mergedRate = mergedStudents > 0
          ? Math.round((mergedSubs / mergedStudents) * 100)
          : 0
        Object.assign(existing, {
          class_names: merged,
          submission_count: mergedSubs,
          total_students: mergedStudents,
          completion_rate: mergedRate,
        })
      } else {
        const copy = { ...c }
        bankIdMap.set(bankId, copy)
        result.push(copy)
      }
    }
    return result
  }
  const todayChallenges = deduplicateForTeacher(displayChallenges.filter(c => c.challenge_date === today))
  const upcomingChallenges = displayChallenges.filter(c => c.challenge_date && c.challenge_date > today)
  const pastChallenges = displayChallenges.filter(c => c.challenge_date && c.challenge_date < today)

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10">
      <PageHeader
        breadcrumbs={[{ label: 'Challenges' }]}
        actions={
          <div className="flex items-center gap-2">
            {/* The EN/CN dropdown that lived here is gone — tag language now
                follows the global switcher, so there is one control instead of
                two that could disagree. */}
            {isTeacher && (
              <>
                <Button size="sm" onClick={() => router.push('/challenges/new')}>
                  + New
                </Button>
                <Button size="sm" onClick={() => router.push('/admin/generative-templates')} variant="secondary">
                  Templates
                </Button>
                <Button size="sm" onClick={() => router.push('/admin/schedules')} variant="secondary">
                  Scheduler
                </Button>
              </>
            )}
          </div>
        }
      />

      <main className="max-w-6xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Filters and Search */}
        {challenges.length > 0 && (
          <Card className="mb-6">
            <Card.Body>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Search */}
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    🔍 Search
                  </label>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('challenge.searchPlaceholder')}
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-xl 
                             focus:border-primary-500 focus:ring-2 focus:ring-primary-100
                             transition-all"
                  />
                </div>

                {/* Class Filter */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    📚 Class
                  </label>
                  <select
                    value={selectedClass}
                    onChange={(e) => setSelectedClass(e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-xl 
                             focus:border-primary-500 focus:ring-2 focus:ring-primary-100
                             transition-all bg-white"
                  >
                    <option value="all">{t('challenge.allClasses')}</option>
                    {classes.map(cls => (
                      <option key={cls.id} value={cls.name}>{cls.name}</option>
                    ))}
                  </select>
                </div>

                {/* Date Filter */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    📅 Date
                  </label>
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-200 rounded-xl 
                             focus:border-primary-500 focus:ring-2 focus:ring-primary-100
                             transition-all bg-white"
                  >
                    <option value="all">{t('challenge.allDates')}</option>
                    <option value="today">{t('challenge.today')}</option>
                    <option value="this-week">{t('challenge.thisWeek')}</option>
                    <option value="upcoming">{t('challenge.upcoming')}</option>
                    <option value="past">{t('challenge.past')}</option>
                  </select>
                </div>
              </div>

              {/* Tag filter row */}
              {(() => {
                const allTagIds = [...new Set(challenges.flatMap(c => c.tag_ids || []))]
                const tagsWithNames = allTagIds.map(id => ({ id, name: availableTagsMap[id] || id.slice(0, 8) })).sort((a, b) => a.name.localeCompare(b.name))
                return tagsWithNames.length > 0 ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <label className="text-sm font-medium text-gray-700 shrink-0">{t('challenge.tagsLabel')}</label>
                    <div className="relative" ref={tagDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setTagDropdownOpen(o => !o)}
                        className="flex items-center gap-2 px-4 py-2 border-2 border-gray-200 rounded-xl 
                                   bg-white text-sm hover:border-primary-400 transition-colors min-w-[160px]"
                      >
                        <span className="flex-1 text-left">
                          {selectedTags.length === 0
                            ? 'All Tags'
                            : `${selectedTags.length} tag${selectedTags.length > 1 ? 's' : ''} selected`}
                        </span>
                        <span className="text-gray-400">{tagDropdownOpen ? '▲' : '▼'}</span>
                      </button>

                      {tagDropdownOpen && (
                        <div className="absolute z-20 mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-lg py-1 max-h-48 overflow-y-auto">
                          {tagsWithNames.map(tag => (
                            <label
                              key={tag.id}
                              className="flex items-center gap-3 px-4 py-2 hover:bg-gray-50 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={selectedTags.includes(tag.id)}
                                onChange={() =>
                                  setSelectedTags(prev =>
                                    prev.includes(tag.id)
                                      ? prev.filter(t => t !== tag.id)
                                      : [...prev, tag.id]
                                  )
                                }
                                className="w-4 h-4 text-primary-600 rounded"
                              />
                              <span className="text-sm text-gray-700">{tag.name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Selected tag pills */}
                    {selectedTags.map(tagId => (
                      <span
                        key={tagId}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-primary-100 text-primary-700 rounded-full text-sm font-medium"
                      >
                        {availableTagsMap[tagId] || tagId.slice(0, 8)}
                        <button
                          onClick={() => setSelectedTags(prev => prev.filter(t => t !== tagId))}
                          className="ml-1 text-primary-500 hover:text-primary-800"
                        >
                          ×
                        </button>
                      </span>
                    ))}

                    {selectedTags.length > 0 && (
                      <button
                        onClick={() => setSelectedTags([])}
                        className="text-sm text-gray-400 hover:text-gray-600"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                ) : null
              })()}

              {/* Sort */}
              <div className="mt-4 flex items-center gap-4">
                <label className="text-sm font-medium text-gray-700">
                  Sort by:
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-4 py-2 border-2 border-gray-200 rounded-xl 
                           focus:border-primary-500 focus:ring-2 focus:ring-primary-100
                           transition-all bg-white text-sm"
                >
                  <option value="date-desc">Date (Newest First)</option>
                  <option value="date-asc">Date (Oldest First)</option>
                  <option value="submissions-desc">{t('challenge.mostSubmissions')}</option>
                  <option value="submissions-asc">{t('challenge.leastSubmissions')}</option>
                  <option value="completion-desc">{t('challenge.highestCompletion')}</option>
                  <option value="completion-asc">{t('challenge.lowestCompletion')}</option>
                </select>

                {/* Results count */}
                <span className="text-sm text-gray-500 ml-auto">
                  {filteredChallenges.length} of {challenges.length} challenges
                </span>
              </div>
            </Card.Body>
          </Card>
        )}

        {/* ── Week Schedule Grid (teacher/admin only) ── */}
        {isTeacher && weekDates.length > 0 && weekGridClasses.length > 0 && (
          <div className="mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-3 flex items-center gap-2">
              📅 Weekly Schedule
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-gray-200 shadow-sm bg-white">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    {/* Class column header */}
                    <th className="sticky left-0 z-10 bg-gray-50 px-4 py-3 text-left font-semibold text-gray-600 min-w-[140px] border-r border-gray-200">
                      Class
                    </th>
                    {weekDates.map((d, i) => {
                      const dateObj = new Date(d + 'T12:00:00')
                      const isToday = d === schoolDateString()
                      const dayLabel = dateObj.toLocaleDateString('en-US', { weekday: 'short' })
                      const dateLabel = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                      return (
                        <th
                          key={d}
                          className={`px-3 py-3 text-center font-semibold min-w-[120px] ${
                            isToday
                              ? 'bg-primary-50 text-primary-700 border-b-2 border-primary-400'
                              : 'text-gray-600'
                          }`}
                        >
                          <div className="text-xs font-bold uppercase tracking-wide">{dayLabel}</div>
                          <div className={`text-sm ${isToday ? 'font-bold' : 'font-normal'}`}>{dateLabel}</div>
                          {isToday && <div className="text-xs text-primary-500 font-medium">Today</div>}
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {weekGridClasses.map((cls, rowIdx) => (
                    <tr key={cls.id} className={rowIdx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                      {/* Class name */}
                      <td className="sticky left-0 z-10 px-4 py-3 font-semibold text-gray-800 border-r border-gray-200 bg-inherit">
                        {cls.name}
                      </td>
                      {weekDates.map(d => {
                        const isToday = d === schoolDateString()
                        const entries = weekGrid[cls.id]?.[d] ?? []
                        return (
                          <td
                            key={d}
                            className={`px-2 py-2 text-center align-top ${isToday ? 'bg-primary-50/40' : ''}`}
                          >
                            <div className="flex flex-col gap-1 w-full">
                              {entries.map(entry => (
                                <div key={entry.id} className="flex items-center gap-1">
                                  <a
                                    href={`/challenges/${entry.id}`}
                                    className="flex-1 px-2 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-800 text-xs font-medium hover:bg-green-100 hover:border-green-400 transition-colors leading-tight truncate"
                                    title={entry.title}
                                  >
                                    {entry.title}
                                  </a>
                                  <button
                                    onClick={() => handleUnassignChallenge(entry.id, cls.id)}
                                    className="shrink-0 text-red-400 hover:text-red-600 text-[10px] font-semibold px-1 py-1 rounded hover:bg-red-50 transition-colors"
                                    title="Remove from schedule"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                              <button
                                onClick={() => openPickModal(cls.id, cls.name, d)}
                                className="inline-flex items-center justify-center gap-1 w-full px-2 py-1.5 rounded-lg border border-dashed border-gray-300 text-gray-400 text-xs hover:border-primary-400 hover:text-primary-500 hover:bg-primary-50 transition-colors"
                              >
                                <span>+</span>
                                <span>Add</span>
                              </button>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Today's Challenge */}
        {todayChallenges.length > 0 ? (
          <div className="mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
              <span className="hidden sm:inline">🔥</span>
              Today&apos;s Challenges ({todayChallenges.length})
            </h2>
            <div className="space-y-4">
              {todayChallenges.map(challenge => (
                <Card key={challenge.id} className="border-2 border-primary-500">
                  <Card.Header>
                    <div className="flex items-center justify-between">
                      <Card.Title className="flex items-center gap-2">
                        <span className="hidden sm:inline">🔥</span>
                        {challenge.title}
                      </Card.Title>
                      <span className="text-sm text-primary-600 font-semibold">
                        Active Now
                      </span>
                    </div>
                  </Card.Header>
                  <Card.Body>
                    <p className="text-gray-600 mb-4 line-clamp-2">
                      {challenge.description}
                    </p>
                    
                    {/* Stats for teachers */}
                    {isTeacher && challenge.submission_count !== undefined && (
                      <div className="mb-4 p-3 bg-gray-50 rounded-xl">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-medium text-gray-700">
                            📊 {challenge.submission_count} / {challenge.total_students} submitted
                          </span>
                          <span className="text-sm font-semibold text-primary-600">
                            {challenge.completion_rate}%
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div 
                            className="bg-primary-500 h-2 rounded-full transition-all"
                            style={{ width: `${challenge.completion_rate}%` }}
                          />
                        </div>
                        {challenge.class_names && challenge.class_names.length > 0 && (
                          <div className="mt-2 text-xs text-gray-500">
                            Classes: {challenge.class_names.join(', ')}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Grade for students */}
                    {!isTeacher && (
                      <div className="mb-4 flex items-center gap-2 text-sm">
                        {challenge.my_submitted ? (
                          <>
                            <span className="text-green-600">✅ Submitted</span>
                            {challenge.my_points != null ? (
                              <span className="px-2 py-0.5 rounded-full font-bold bg-primary-100 text-primary-700">
                                {challenge.my_points}/{challenge.max_points || 100}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">
                                ⏳ Pending
                              </span>
                            )}
                            {challenge.my_is_locked && <span className="text-gray-400">🔒</span>}
                          </>
                        ) : (
                          <span className="text-orange-500">⏳ Not submitted</span>
                        )}
                      </div>
                    )}
                    
                    <Button
                      onClick={() => router.push(`/challenges/${challenge.id}`)}
                      fullWidth
                    >
                      <span className="mr-2">🚀</span>
                      View Challenge
                    </Button>
                  </Card.Body>
                </Card>
              ))}
            </div>
          </div>
        ) : (
          <Card className="mb-8 bg-gray-50">
            <Card.Body className="text-center py-8">
              <div className="text-5xl mb-3">😴</div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">
                No Challenge Today
              </h3>
              <p className="text-gray-600">
                Check back tomorrow for a new challenge!
              </p>
            </Card.Body>
          </Card>
        )}

        {/* ── Score Summary (students only) ── */}
        {!isTeacher && challenges.length > 0 && (() => {
          const graded = challenges.filter(c => c.my_points != null)
          const pending = challenges.filter(c => c.my_submitted && c.my_points == null)
          const notSubmitted = challenges.filter(c => !c.my_submitted)
          const totalEarned = graded.reduce((sum, c) => sum + (c.my_points || 0), 0)
          const totalPossible = graded.reduce((sum, c) => sum + (c.max_points || 100), 0)
          return (
            <Card className="mb-6 bg-gradient-to-r from-primary-50 to-accent-blue/10 border-primary-200">
              <Card.Body>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">📊 My Score Summary</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-primary-600">
                      {graded.length > 0 ? `${totalEarned}/${totalPossible}` : '—'}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">{t('challenge.totalPoints')}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-green-600">{graded.length}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{t('challenge.graded')}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-yellow-500">{pending.length}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{t('challenge.pendingGrade')}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-gray-400">{notSubmitted.length}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{t('challenge.notSubmittedStat')}</div>
                  </div>
                </div>
                {graded.length > 0 && totalPossible > 0 && (
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>{t('challenge.scoreRate')}</span>
                      <span>{Math.round((totalEarned / totalPossible) * 100)}%</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-1.5">
                      <div
                        className="bg-primary-500 h-1.5 rounded-full transition-all"
                        style={{ width: `${Math.round((totalEarned / totalPossible) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </Card.Body>
            </Card>
          )
        })()}

        {/* Past Challenges */}
        {(upcomingChallenges.length > 0 || pastChallenges.length > 0) && (
          <>
            {/* Upcoming Challenges */}
            {upcomingChallenges.length > 0 && (
              <>
                <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="hidden sm:inline">📅</span>
                  Upcoming Challenges ({upcomingChallenges.length})
                </h2>
                <div className="space-y-4 mb-8">
                  {upcomingChallenges.slice(0, showAllUpcoming ? undefined : ITEMS_PER_PAGE).map(challenge => (
                    <Card
                      key={challenge.id}
                      className="cursor-pointer hover:shadow-lg transition-shadow"
                      onClick={() => router.push(`/challenges/${challenge.id}`)}
                    >
                      <Card.Body>
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h3 className="font-semibold text-gray-900 mb-1">
                              {challenge.title}
                            </h3>
                            <p className="text-sm text-gray-600 line-clamp-1 mb-2">
                              {challenge.description}
                            </p>
                            <p className="text-xs text-gray-500 mb-2">
                              {new Date(challenge.challenge_date + 'T12:00:00').toLocaleDateString('en-US', {
                                month: 'long',
                                day: 'numeric',
                                year: 'numeric'
                              })}
                            </p>
                            {/* Stats for teachers */}
                            {isTeacher && challenge.submission_count !== undefined && (
                              <div className="flex items-center gap-4 text-xs text-gray-600">
                                <span>📊 {challenge.submission_count}/{challenge.total_students}</span>
                                <span className="text-primary-600 font-semibold">{challenge.completion_rate}%</span>
                                {challenge.class_names && challenge.class_names.length > 0 && (
                                  <span className="text-gray-500">{challenge.class_names.join(', ')}</span>
                                )}
                              </div>
                            )}
                            {/* Grade for students */}
                            {!isTeacher && challenge.my_submitted && (
                              <div className="flex items-center gap-2 text-xs">
                                <span className="text-green-600">✅ Submitted</span>
                                {challenge.my_points != null ? (
                                  <span className="px-2 py-0.5 rounded-full font-bold bg-primary-100 text-primary-700">
                                    {challenge.my_points}/{challenge.max_points || 100}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full font-medium bg-yellow-100 text-yellow-700">
                                    ⏳ Pending
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <span className="text-2xl ml-4">→</span>
                        </div>
                      </Card.Body>
                    </Card>
                  ))}
                  {upcomingChallenges.length > ITEMS_PER_PAGE && !showAllUpcoming && (
                    <Button variant="outline" onClick={() => setShowAllUpcoming(true)} fullWidth>
                      Show More ({upcomingChallenges.length - ITEMS_PER_PAGE} more)
                    </Button>
                  )}
                </div>
              </>
            )}

            {/* Past Challenges */}
            {pastChallenges.length > 0 && (
              <>
                <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                  <span className="hidden sm:inline">📚</span>
                  Past Challenges ({pastChallenges.length})
                </h2>
                <div className="space-y-4">
                  {pastChallenges.slice(0, showAllPast ? undefined : ITEMS_PER_PAGE).map(challenge => (
                    <Card
                      key={challenge.id}
                      className="cursor-pointer hover:shadow-lg transition-shadow"
                      onClick={() => router.push(`/challenges/${challenge.id}`)}
                    >
                      <Card.Body>
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h3 className="font-semibold text-gray-900 mb-1">
                              {challenge.title}
                            </h3>
                            <p className="text-sm text-gray-600 line-clamp-1 mb-2">
                              {challenge.description}
                            </p>

                            {/* Assignment date history */}
                            {!isTeacher && challenge.assignment_dates && challenge.assignment_dates.length > 0 ? (
                              <div className="mb-2">
                                {challenge.assignment_dates.length === 1 ? (
                                  <p className="text-xs text-gray-500">
                                    {new Date(challenge.assignment_dates[0] + 'T12:00:00').toLocaleDateString('en-US', {
                                      month: 'long', day: 'numeric', year: 'numeric'
                                    })}
                                  </p>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {challenge.assignment_dates.map(d => (
                                      <span key={d} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-xs">
                                        {new Date(d + 'T12:00:00').toLocaleDateString('en-US', {
                                          month: 'short', day: 'numeric', year: 'numeric'
                                        })}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p className="text-xs text-gray-500 mb-2">
                                {challenge.challenge_date && new Date(challenge.challenge_date + 'T12:00:00').toLocaleDateString('en-US', {
                                  month: 'long', day: 'numeric', year: 'numeric'
                                })}
                              </p>
                            )}

                            {/* Stats for teachers */}
                            {isTeacher && challenge.submission_count !== undefined && (
                              <div className="flex items-center gap-4 text-xs text-gray-600">
                                <span>📊 {challenge.submission_count}/{challenge.total_students}</span>
                                <span className="text-primary-600 font-semibold">{challenge.completion_rate}%</span>
                                {challenge.class_names && challenge.class_names.length > 0 && (
                                  <span className="text-gray-500">{challenge.class_names.join(', ')}</span>
                                )}
                              </div>
                            )}

                            {/* Grade for students */}
                            {!isTeacher && (
                              <div className="flex items-center gap-2 text-xs mt-1">
                                {challenge.my_submitted ? (
                                  <>
                                    <span className="text-green-600">✅ Submitted</span>
                                    {challenge.my_points != null ? (
                                      <span className="px-2 py-0.5 rounded-full font-bold bg-primary-100 text-primary-700">
                                        {challenge.my_points}/{challenge.max_points || 100}
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full font-medium bg-yellow-100 text-yellow-700">
                                        ⏳ Pending
                                      </span>
                                    )}
                                    {challenge.my_is_locked && <span className="text-gray-400">🔒</span>}
                                  </>
                                ) : (
                                  <span className="text-orange-500">⏳ Not submitted</span>
                                )}
                              </div>
                            )}

                            {/* Tags */}
                            {challenge.tag_ids && challenge.tag_ids.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-2">
                                {challenge.tag_ids.map(tagId => (
                                  <span key={tagId} className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded-full text-xs font-medium">
                                    {availableTagsMap[tagId] || tagId.slice(0, 8)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <span className="text-2xl ml-4">→</span>
                        </div>
                      </Card.Body>
                    </Card>
                  ))}
                  {pastChallenges.length > ITEMS_PER_PAGE && !showAllPast && (
                    <Button variant="outline" onClick={() => setShowAllPast(true)} fullWidth>
                      Show More ({pastChallenges.length - ITEMS_PER_PAGE} more)
                    </Button>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {challenges.length === 0 && (
          <Card className="bg-gray-50">
            <Card.Body className="text-center py-12">
              <div className="text-6xl mb-4">🎯</div>
              <h3 className="text-xl font-bold text-gray-700 mb-2">
                No Challenges Yet
              </h3>
              <p className="text-gray-600">
                Your teacher will post challenges soon!
              </p>
            </Card.Body>
          </Card>
        )}
      </main>

      {/* ── Assign-from-bank modal ── */}
      {pickTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            className={`bg-white rounded-2xl shadow-2xl w-full flex flex-col max-h-[85vh] ${
              pendingChallenge && readStoredHenryProblem(pendingChallenge.henryproblem)
                ? 'max-w-2xl'   // the worksheet needs more room than a text snippet
                : 'max-w-lg'
            }`}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-gray-900">{t('challenge.assignFromBank')}</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  <span className="font-medium text-gray-700">{pickTarget.className}</span>
                  {' · '}
                  {new Date(pickTarget.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </p>
              </div>
              <button
                onClick={() => setPickTarget(null)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none mt-0.5"
              >
                ×
              </button>
            </div>

            {/* Search — hidden in confirm stage */}
            {!pendingChallenge && (
            <div className="px-6 py-3 border-b border-gray-100 shrink-0">
              <input
                type="text"
                value={bankSearch}
                onChange={e => setBankSearch(e.target.value)}
                placeholder={t('challenge.searchWithTag')}
                autoFocus
                className="w-full px-3 py-2 border-2 border-gray-200 rounded-xl text-sm focus:border-primary-400 focus:ring-2 focus:ring-primary-100 transition-colors"
              />
              {usedBankIds.size > 0 && (
                <label className="flex items-center gap-2 mt-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showUsed}
                    onChange={e => setShowUsed(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-primary-600"
                  />
                  <span className="text-xs text-gray-500">
                    Show {usedBankIds.size} already-used problem{usedBankIds.size !== 1 ? 's' : ''} (≥2 submissions from this class)
                  </span>
                </label>
              )}
            </div>
            )}

            {/* Challenge list — or confirm panel */}
            <div className="flex-1 overflow-y-auto px-6 py-3 space-y-2">
              {pendingChallenge ? (
                /* ── Confirm stage ── */
                <div className="space-y-4 py-2">
                  <div className="p-4 rounded-xl bg-primary-50 border border-primary-200">
                    <p className="text-xs font-semibold text-primary-500 uppercase tracking-wide mb-1">{t('challenge.selectedChallenge')}</p>
                    {(() => {
                      // .henryproblem items preview as the worksheet students
                      // will actually see, rather than a truncated description.
                      const sheet = readStoredHenryProblem(pendingChallenge.henryproblem)
                      if (sheet) {
                        return (
                          <HenryProblemSheet
                            problem={sheet.problem}
                            graphUrl={pendingChallenge.image_url}
                            onGraphClick={url => setImgLightbox(url)}
                            zoomable
                            className="mt-2"
                          />
                        )
                      }
                      return (
                        <>
                          <p className="font-bold text-gray-900">{pendingChallenge.title}</p>
                          <p className="text-sm text-gray-600 mt-1 line-clamp-4">{pendingChallenge.description}</p>
                          {pendingChallenge.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={pendingChallenge.image_url}
                              alt="Challenge"
                              onClick={() => setImgLightbox(pendingChallenge.image_url!)}
                              className="mt-3 w-full rounded-lg object-contain max-h-48 bg-white border border-primary-100 cursor-zoom-in"
                            />
                          )}
                          {pendingChallenge.tag_ids.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {pendingChallenge.tag_ids.map(tid => bankTagMap[tid] ? (
                                <span key={tid} className="px-2 py-0.5 bg-white text-primary-600 rounded-full text-xs border border-primary-200">
                                  {bankTagMap[tid]}
                                </span>
                              ) : null)}
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                  {usedBankIds.has(pendingChallenge.id) && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-700">
                      ⚠️ This problem has been assigned to this class before with ≥2 submissions. The old assignment will be retired and prior submissions carried over.
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPendingChallenge(null)}
                      className="flex-1 py-2.5 text-sm font-medium text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors"
                    >
                      ← Back
                    </button>
                    <button
                      onClick={() => handleAssignFromBank(pendingChallenge)}
                      disabled={assigning}
                      className="flex-1 py-2.5 text-sm font-semibold text-white bg-primary-600 rounded-xl hover:bg-primary-700 disabled:opacity-50 transition-colors"
                    >
                      {assigning ? 'Publishing…' : '✓ Confirm & Publish'}
                    </button>
                  </div>
                </div>
              ) : bankLoading ? (
                <p className="text-center text-gray-400 py-8 text-sm">Loading…</p>
              ) : bankChallenges.filter(c => {
                  const q = bankSearch.trim().toLowerCase()
                  const matchesSearch = !q ||
                    c.title.toLowerCase().includes(q) ||
                    c.description.toLowerCase().includes(q) ||
                    c.tag_ids.some(tid => (bankTagMap[tid] || '').toLowerCase().includes(q))
                  const notHidden = showUsed || !usedBankIds.has(c.id)
                  return matchesSearch && notHidden
                }).length === 0 ? (
                <p className="text-center text-gray-400 py-8 text-sm">{t('challenge.noneFound')}</p>
              ) : (
                bankChallenges
                  .filter(c => {
                    const q = bankSearch.trim().toLowerCase()
                    const matchesSearch = !q ||
                      c.title.toLowerCase().includes(q) ||
                      c.description.toLowerCase().includes(q) ||
                      c.tag_ids.some(tid => (bankTagMap[tid] || '').toLowerCase().includes(q))
                    const notHidden = showUsed || !usedBankIds.has(c.id)
                    return matchesSearch && notHidden
                  })
                  .map(c => (
                    <div
                      key={c.id}
                      className="flex items-start gap-3 p-3 rounded-xl border border-gray-100 hover:border-primary-300 hover:bg-primary-50/30 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 text-sm">{c.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{c.description}</p>
                        {c.tag_ids.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {c.tag_ids.map(tid => bankTagMap[tid] ? (
                              <span key={tid} className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded-full text-xs">
                                {bankTagMap[tid]}
                              </span>
                            ) : null)}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => setPendingChallenge(c)}
                        className="shrink-0 px-3 py-1.5 bg-primary-600 text-white text-xs font-semibold rounded-lg hover:bg-primary-700 transition-colors"
                      >
                        {assigning ? '…' : 'Select →'}
                      </button>
                    </div>
                  ))
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-gray-100 shrink-0">
              <button
                onClick={() => setPickTarget(null)}
                className="w-full py-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── Image lightbox ── */}
      {imgLightbox && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 cursor-zoom-out"
          onClick={() => setImgLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgLightbox}
            alt="Challenge (zoomed)"
            className="max-w-full max-h-full object-contain rounded-xl shadow-2xl select-none"
            onClick={e => e.stopPropagation()}
          />
          <button
            className="absolute top-4 right-4 text-white/80 hover:text-white text-3xl leading-none"
            onClick={() => setImgLightbox(null)}
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
