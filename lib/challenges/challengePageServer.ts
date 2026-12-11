// lib/challenges/challengePageServer.ts
// Server-side loading for a problem page (/challenges/[id]), so opening a
// problem makes one request (/api/page-data/challenge/[id]) instead of four to
// seven rounds of Supabase queries from the browser, each a round trip to the
// US that students in China feel most.
//
// The queries are the ones the page ran itself, moved here and run with the
// signed-in reader's own client, so row-level security decides what it did
// before. Browser-only steps stay in the page: marking the reader's own
// comments as seen (localStorage), sending a student away from a problem that
// is not out yet, and scrolling to a linked submission.

import type { SupabaseClient } from '@supabase/supabase-js'
import { readStoredHenryProblem } from '@/lib/henryproblem'
import { radioPaletteUrl } from '@/lib/challengeRoom/radio'
import { schoolDateString } from '@/lib/utils/timezone'

type Db = SupabaseClient<any>
type Row = Record<string, any>

const optional = <T,>(p: PromiseLike<T>): Promise<T | { data: null }> =>
  Promise.resolve(p).catch(() => ({ data: null }))

export interface ChallengePageScene {
  roomUrl: string
  placement: any
  animation: any
  coverUrl: string | null
  innerUrl: string | null
  radioPlacement: any | null
  lightPosition: any | null
  radioTextureUrl: string | null
}

export interface ChallengePageData {
  userId: string
  /** null when no such challenge (or bank item) is visible to the reader. */
  challenge: Row | null
  isTeacher: boolean
  isAdmin: boolean
  /** A student opened a challenge dated after today; the page sends them back to the list. */
  notYetOpen: boolean
  roomOptOut: boolean
  scene: ChallengePageScene | null
  book: {
    coverUrl: string | null
    pageUrl: string | null
    coverLayout: any | null
    /** Only when the default cover is animated (two frames or more). */
    frameUrls: string[] | null
    overlays: Row[]
  }
  /** tag id → { language → name } */
  tagNames: Record<string, Record<string, string>>
  userSubmission: Row | null
  /** null when the page should not show other submissions (student who has not submitted). */
  otherSubmissions: Row[] | null
  /** Comments on the reader's own and the shown submissions, oldest first. */
  comments: Row[]
  assignedClassIds: string[]
  totalStudents: number
  totalSubmissionCount: number
}

async function loadScene(db: Db, pref: Row | null): Promise<ChallengePageScene | null> {
  try {
    const roomQuery = pref?.challenge_room_id
      ? db.from('challenge_rooms')
          .select('room_url, placement, animation, radio_placement, light_position')
          .eq('id', pref.challenge_room_id).maybeSingle()
      : db.from('challenge_rooms')
          .select('room_url, placement, animation, radio_placement')
          .eq('is_default', true).eq('is_active', true).maybeSingle()
    const packageQuery = pref?.texture_package_id
      ? db.from('book_texture_packages').select('cover_url, inner_url').eq('id', pref.texture_package_id).maybeSingle()
      : db.from('book_texture_packages').select('cover_url, inner_url').eq('is_default', true).eq('is_active', true).maybeSingle()

    const [roomResult, packageResult] = await Promise.all([roomQuery, packageQuery])
    const room = (roomResult as any).data
    if (!room?.room_url || !room.placement || !room.animation) return null
    const pkg = (packageResult as any).data
    return {
      roomUrl: room.room_url,
      placement: room.placement,
      animation: room.animation,
      coverUrl: pkg?.cover_url ?? null,
      innerUrl: pkg?.inner_url ?? null,
      radioPlacement: room.radio_placement ?? null,
      lightPosition: room.light_position ?? null,
      radioTextureUrl: room.radio_placement ? radioPaletteUrl(pref?.radio_palette) : null,
    }
  } catch (err) {
    // Any failure means no room: the page shows the 2D book instead.
    console.error('[challenge] challenge room load failed:', err)
    return null
  }
}

function submissionsQuery(db: Db, challengeId: string, bankItemId: string | null) {
  const q = db.from('challenge_submissions').select('*, profiles!inner(full_name, nickname)')
  return bankItemId ? q.eq('bank_item_id', bankItemId) : q.eq('challenge_id', challengeId)
}

export async function loadChallengePage(db: Db, userId: string, challengeId: string): Promise<ChallengePageData> {
  // ── Round 1 ───────────────────────────────────────────────────────────────
  const [dailyResult, defaultSkinsResult, prefResult, userRolesResult] = await Promise.all([
    db.from('daily_challenges').select('*').eq('id', challengeId).maybeSingle(),
    optional(db.from('book_skins').select('skin_type, image_url, cover_layout, is_animated, has_overlays, id').eq('is_default', true).eq('is_active', true)),
    optional(db.from('user_book_skin_preferences').select('cover_skin_id, page_skin_id, challenge_room_id, texture_package_id, challenge_room_opt_out').eq('user_id', userId).maybeSingle()),
    db.from('user_roles').select('role_id').eq('user_id', userId).is('class_id', null),
  ])

  // ── Round 2: challenge fallback, role names (side by side) ────────────────
  const roleIds = ((userRolesResult.data || []) as Row[]).map(r => r.role_id)
  const [bankResult, roleResult] = await Promise.all([
    dailyResult.data
      ? Promise.resolve({ data: null })
      : db.from('challenge_bank').select('*').eq('id', challengeId).maybeSingle(),
    roleIds.length > 0
      ? db.from('roles').select('name').in('id', roleIds)
      : Promise.resolve({ data: [] as Row[] }),
  ])

  let challenge: Row | null = dailyResult.data ?? null
  if (!challenge && (bankResult as any).data) {
    challenge = { ...(bankResult as any).data, challenge_date: null, is_bank_item: true }
  }
  const roleNames = (((roleResult as any).data || []) as Row[]).map(r => r.name)
  const isTeacher = roleNames.includes('teacher') || roleNames.includes('administrator')
  const isAdmin = roleNames.includes('administrator')

  const pref = (prefResult as any).data as Row | null
  const empty: ChallengePageData = {
    userId, challenge, isTeacher, isAdmin, notYetOpen: false,
    roomOptOut: !!pref?.challenge_room_opt_out, scene: null,
    book: { coverUrl: null, pageUrl: null, coverLayout: null, frameUrls: null, overlays: [] },
    tagNames: {}, userSubmission: null, otherSubmissions: null, comments: [],
    assignedClassIds: [], totalStudents: 0, totalSubmissionCount: 0,
  }
  if (!challenge) return empty
  if (!isTeacher && challenge.challenge_date && challenge.challenge_date > schoolDateString()) {
    return { ...empty, notYetOpen: true }
  }

  const skins = ((defaultSkinsResult as any).data || []) as Row[]
  const defCover = skins.find(s => s.skin_type === 'cover')
  const defPage = skins.find(s => s.skin_type === 'page')
  const bankItemId: string | null = challenge.is_bank_item ? challengeId : (challenge.source_bank_id ?? null)
  const hasHenryProblem = !!readStoredHenryProblem(challenge.henryproblem)
  const userCoverSkinId: string | null = pref?.cover_skin_id ?? null
  const userPageSkinId: string | null = pref?.page_skin_id ?? null
  const showAll = isTeacher || !!challenge.is_bank_item

  // ── Round 3: everything that needed the challenge or the preferences ──────
  const [
    defFramesResult, defOverlaysResult, userCoverSkinResult, userPageSkinResult,
    tagsResult, ownResult, scene, assignmentsResult, individualResult, countResult, allSubsResult,
  ] = await Promise.all([
    defCover?.is_animated && defCover.id
      ? db.from('book_skin_frames').select('image_url').eq('skin_id', defCover.id).order('sort_order', { ascending: true })
      : Promise.resolve({ data: null }),
    defCover?.has_overlays && defCover.id
      ? db.from('book_skin_overlays').select('*').eq('skin_id', defCover.id).order('sort_order', { ascending: true })
      : Promise.resolve({ data: null }),
    userCoverSkinId
      ? db.from('book_skins').select('image_url, has_overlays').eq('id', userCoverSkinId).eq('is_active', true).maybeSingle()
      : Promise.resolve({ data: null }),
    userPageSkinId
      ? db.from('book_skins').select('image_url').eq('id', userPageSkinId).eq('is_active', true).maybeSingle()
      : Promise.resolve({ data: null }),
    challenge.tag_ids?.length > 0
      ? db.from('challenge_tags').select('id, challenge_tag_names(language, name)').in('id', challenge.tag_ids)
      : Promise.resolve({ data: null }),
    submissionsQuery(db, challengeId, bankItemId).eq('user_id', userId).maybeSingle(),
    hasHenryProblem && !pref?.challenge_room_opt_out ? loadScene(db, pref) : Promise.resolve(null),
    db.from('challenge_assignments').select('class_id').eq('challenge_id', challengeId),
    showAll
      ? db.from('challenge_student_assignments').select('student_id').eq('challenge_id', challengeId)
      : Promise.resolve({ data: null }),
    (bankItemId
      ? db.from('challenge_submissions').select('*', { count: 'exact', head: true }).eq('bank_item_id', bankItemId)
      : db.from('challenge_submissions').select('*', { count: 'exact', head: true }).eq('challenge_id', challengeId)),
    // Teachers (and bank items) see every submission. Fetched now rather than
    // after the reader's own, since it does not depend on it.
    showAll
      ? submissionsQuery(db, challengeId, bankItemId).order('submitted_at', { ascending: false })
      : Promise.resolve({ data: null }),
  ])

  // Book art: defaults, then the reader's own skins on top.
  let coverUrl: string | null = defCover?.image_url ?? null
  let pageUrl: string | null = defPage?.image_url ?? null
  const defFrames = ((defFramesResult as any).data || []) as Row[]
  let overlays = ((defOverlaysResult as any).data || []) as Row[]
  const userCoverSkin = (userCoverSkinResult as any).data
  const userPageSkin = (userPageSkinResult as any).data
  if (userCoverSkin) {
    coverUrl = userCoverSkin.image_url
    if (!userCoverSkin.has_overlays) overlays = []
  }
  if (userPageSkin) pageUrl = userPageSkin.image_url

  const tagNames: Record<string, Record<string, string>> = {}
  for (const t of ((tagsResult as any).data || []) as Row[]) {
    const langs: Record<string, string> = {}
    for (const n of t.challenge_tag_names || []) langs[n.language] = n.name
    tagNames[t.id] = langs
  }

  // ── Round 4: only what still depends on an answer above ───────────────────
  let userSubmission: Row | null = (ownResult as any).data ?? null
  const needUserOverlays = !!(userCoverSkin?.has_overlays && userCoverSkinId)
  const needLegacyOwn = !userSubmission && !!bankItemId
  const [userOverlaysResult, legacyOwnResult] = await Promise.all([
    needUserOverlays
      ? db.from('book_skin_overlays').select('*').eq('skin_id', userCoverSkinId!).order('sort_order', { ascending: true })
      : Promise.resolve({ data: null }),
    // A bank submission made before bank_item_id existed is filed under the challenge id.
    needLegacyOwn
      ? submissionsQuery(db, challengeId, null).eq('user_id', userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const userOverlays = ((userOverlaysResult as any).data || []) as Row[]
  if (userOverlays.length > 0) overlays = userOverlays
  if (!userSubmission && (legacyOwnResult as any).data) {
    userSubmission = (legacyOwnResult as any).data
    // Same repair the page made: file it under the bank item from now on.
    void Promise.resolve(
      db.from('challenge_submissions').update({ bank_item_id: bankItemId }).eq('id', userSubmission!.id),
    ).catch(() => {})
  }

  const assignedClassIds = (((assignmentsResult as any).data || []) as Row[]).map(a => a.class_id)

  // Others' submissions: everyone's for teachers, the rest of the class's for
  // a student who has handed in, none for a student who has not.
  let otherSubmissions: Row[] | null = (allSubsResult as any).data ?? null
  let totalStudents = 0
  const [othersResult, membersResult] = await Promise.all([
    !showAll && userSubmission
      ? submissionsQuery(db, challengeId, bankItemId).neq('user_id', userId).order('submitted_at', { ascending: false })
      : Promise.resolve({ data: null }),
    showAll && assignedClassIds.length > 0
      ? db.from('class_members').select('user_id').in('class_id', assignedClassIds)
      : Promise.resolve({ data: null }),
  ])
  if (!showAll && userSubmission) otherSubmissions = (othersResult as any).data || []
  if (showAll) {
    const individual = ((individualResult as any).data || []) as Row[]
    if (assignedClassIds.length > 0) {
      const students = new Set<string>((((membersResult as any).data || []) as Row[]).map(m => m.user_id))
      individual.forEach(a => students.add(a.student_id))
      totalStudents = students.size
    } else {
      totalStudents = individual.length
    }
  }

  // ── Round 5: comments on everything shown, in one query ───────────────────
  const commentIds = [...new Set([
    ...(userSubmission ? [userSubmission.id] : []),
    ...(otherSubmissions || []).map(s => s.id),
  ])]
  let comments: Row[] = []
  if (commentIds.length > 0) {
    const { data } = await db
      .from('submission_comments').select('*, profiles!inner(full_name, nickname)')
      .in('submission_id', commentIds).order('created_at', { ascending: true })
    comments = data || []
  }

  return {
    userId,
    challenge,
    isTeacher,
    isAdmin,
    notYetOpen: false,
    roomOptOut: !!pref?.challenge_room_opt_out,
    scene,
    book: {
      coverUrl,
      pageUrl,
      coverLayout: defCover?.cover_layout ?? null,
      frameUrls: defFrames.length >= 2 ? defFrames.map(f => f.image_url) : null,
      overlays,
    },
    tagNames,
    userSubmission,
    otherSubmissions,
    comments,
    // As before, students only learn the classes when there are some (for the Ask button).
    assignedClassIds,
    totalStudents,
    totalSubmissionCount: (countResult as any).count || 0,
  }
}
