// lib/shop/storeServer.ts
// Server-side loading for the student store, so the page makes one request
// (/api/shop/store) instead of about fifteen round trips from the browser.
//
// Two clients are passed in:
//   - `db`: the signed-in student's client. Every read a student could already
//     make from the browser goes through it, so row-level security decides
//     exactly what it decided before.
//   - `service`: service role. Used only for sales totals (a student cannot
//     read other students' purchases) and for purchase history titles of items
//     that have since been hidden.

import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, any>

const isBlindbox = (t: string | null | undefined) =>
  t === 'blindbox' || t === 'physical_blindbox'

// ─────────────────────────────────────────────────────────────────────────────
// Sales totals
// ─────────────────────────────────────────────────────────────────────────────

/**
 * How many times each item has been bought, counted the same way the redeem
 * functions count when they refuse a sold-out item (every redemption row).
 *
 * Uses shop_item_sales_counts (migration 20261213) so the database does the
 * counting. On a database where that migration has not run yet, falls back to
 * one count-only request per item, which still downloads no purchase rows.
 */
export async function fetchSalesCounts(
  service: SupabaseClient,
  itemIds: string[],
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  if (itemIds.length === 0) return counts

  const { data, error } = await service.rpc('shop_item_sales_counts', { p_item_ids: itemIds })
  if (!error && Array.isArray(data)) {
    for (const row of data as { item_id: string; sold: number | string }[]) {
      counts[row.item_id] = Number(row.sold) || 0
    }
    return counts
  }

  const results = await Promise.all(
    itemIds.map((id) =>
      service.from('redemptions').select('id', { count: 'exact', head: true }).eq('item_id', id),
    ),
  )
  itemIds.forEach((id, i) => {
    counts[id] = results[i].count ?? 0
  })
  return counts
}

// ─────────────────────────────────────────────────────────────────────────────
// Purchase history (moved here from app/api/shop/redemptions/route.ts)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A student's purchase history with item titles and blind box prize images.
 *
 * Image resolution (in priority order):
 *   1. Direct: redemption.set_id → all images in that set  (new draws)
 *   2. Timestamp proximity: closest unmatched claim by time (legacy draws)
 */
export async function loadStudentRedemptions(service: SupabaseClient, userId: string) {
  const { data: redemptions, error } = await service
    .from('redemptions')
    .select('id, item_id, points_spent, redeemed_at, refunded_at, set_id')
    .eq('user_id', userId)
    .order('redeemed_at', { ascending: false })

  if (error) throw error
  if (!redemptions || redemptions.length === 0) return []

  const itemIds = [...new Set(redemptions.map((r: Row) => r.item_id))]
  const directSetIds = [...new Set(redemptions.map((r: Row) => r.set_id).filter(Boolean))]

  const [itemsRes, directImagesRes] = await Promise.all([
    service.from('shop_items').select('id, title, commodity_type').in('id', itemIds),
    directSetIds.length > 0
      ? service.from('blindbox_images').select('set_id, image_url')
          .in('set_id', directSetIds).order('sort_order', { ascending: true })
      : Promise.resolve({ data: [] as Row[] }),
  ])

  const itemMap: Record<string, { title: string; commodity_type: string }> = {}
  for (const item of itemsRes.data ?? []) {
    itemMap[item.id] = { title: item.title, commodity_type: item.commodity_type }
  }

  const directSetImageMap: Record<string, string[]> = {}
  for (const img of (directImagesRes.data ?? []) as Row[]) {
    if (!directSetImageMap[img.set_id]) directSetImageMap[img.set_id] = []
    if (img.image_url) directSetImageMap[img.set_id].push(img.image_url)
  }

  // ── Legacy draws without set_id: match to claims by timestamp ─────────────
  const legacyRedemptions = redemptions.filter((r: Row) =>
    !r.refunded_at && !r.set_id && isBlindbox(itemMap[r.item_id]?.commodity_type ?? 'standard'),
  )
  const legacyImageUrls: Record<string, string[]> = {}

  if (legacyRedemptions.length > 0) {
    const { data: blindboxClaims } = await service
      .from('blindbox_claims')
      .select('item_id, image_id, set_id, claimed_at')
      .eq('student_id', userId)
      .order('claimed_at', { ascending: true })

    const claimSetIds = [...new Set((blindboxClaims ?? []).map((c: Row) => c.set_id).filter(Boolean))]
    const legacyImageIds = [...new Set(
      (blindboxClaims ?? []).filter((c: Row) => !c.set_id && c.image_id).map((c: Row) => c.image_id),
    )]

    const [setImagesRes, legacyImgsRes, oldLegacyRes] = await Promise.all([
      claimSetIds.length > 0
        ? service.from('blindbox_images').select('set_id, image_url')
            .in('set_id', claimSetIds).order('sort_order', { ascending: true })
        : Promise.resolve({ data: [] as Row[] }),
      legacyImageIds.length > 0
        ? service.from('blindbox_images').select('id, image_url').in('id', legacyImageIds)
        : Promise.resolve({ data: [] as Row[] }),
      service.from('blindbox_images').select('item_id, image_url, claimed_at')
        .eq('claimed_by', userId).eq('is_claimed', true).order('claimed_at', { ascending: true }),
    ])

    const setImageMap: Record<string, string[]> = {}
    for (const img of (setImagesRes.data ?? []) as Row[]) {
      if (!setImageMap[img.set_id]) setImageMap[img.set_id] = []
      if (img.image_url) setImageMap[img.set_id].push(img.image_url)
    }
    const legacyImageUrlMap: Record<string, string> = {}
    for (const img of (legacyImgsRes.data ?? []) as Row[]) {
      if (img.image_url) legacyImageUrlMap[img.id] = img.image_url
    }

    type DrawEntry = { urls: string[]; claimed_at: string; used: boolean }
    const drawsByItem: Record<string, DrawEntry[]> = {}
    for (const claim of (blindboxClaims ?? []) as Row[]) {
      if (!drawsByItem[claim.item_id]) drawsByItem[claim.item_id] = []
      if (claim.set_id) {
        const urls = setImageMap[claim.set_id] ?? []
        if (urls.length > 0) drawsByItem[claim.item_id].push({ urls, claimed_at: claim.claimed_at, used: false })
      } else if (claim.image_id) {
        const url = legacyImageUrlMap[claim.image_id]
        if (url) drawsByItem[claim.item_id].push({ urls: [url], claimed_at: claim.claimed_at, used: false })
      }
    }
    for (const img of (oldLegacyRes.data ?? []) as Row[]) {
      if (!drawsByItem[img.item_id]) drawsByItem[img.item_id] = []
      if (img.image_url) drawsByItem[img.item_id].push({ urls: [img.image_url], claimed_at: img.claimed_at, used: false })
    }

    const legacySortedAsc = [...legacyRedemptions].sort(
      (a: Row, b: Row) => new Date(a.redeemed_at).getTime() - new Date(b.redeemed_at).getTime(),
    )
    for (const r of legacySortedAsc) {
      const draws = drawsByItem[r.item_id] ?? []
      const redeemTime = new Date(r.redeemed_at).getTime()
      let bestIdx = -1
      let bestDiff = Infinity
      for (let i = 0; i < draws.length; i++) {
        if (draws[i].used) continue
        const diff = Math.abs(new Date(draws[i].claimed_at).getTime() - redeemTime)
        if (diff < bestDiff) { bestDiff = diff; bestIdx = i }
      }
      if (bestIdx >= 0) {
        draws[bestIdx].used = true
        legacyImageUrls[r.id] = draws[bestIdx].urls
      }
    }
  }

  return redemptions.map((r: Row) => {
    const item = itemMap[r.item_id]
    const commodityType = item?.commodity_type ?? 'standard'
    const blindbox = isBlindbox(commodityType)

    let imageUrls: string[] = []
    if (blindbox && !r.refunded_at) {
      if (r.set_id && directSetImageMap[r.set_id]) imageUrls = directSetImageMap[r.set_id]
      else if (legacyImageUrls[r.id]) imageUrls = legacyImageUrls[r.id]
    }

    return {
      id: r.id,
      user_id: userId,
      item_id: r.item_id,
      points_spent: r.points_spent,
      redeemed_at: r.redeemed_at,
      refunded_at: r.refunded_at ?? null,
      item_title: item?.title ?? 'Deleted item',
      item_commodity_type: commodityType,
      blindbox_image_url: blindbox ? (imageUrls[0] ?? null) : null,
      blindbox_image_urls: blindbox ? imageUrls : [],
    }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// The whole store page
// ─────────────────────────────────────────────────────────────────────────────

export class StoreLoadError extends Error {}

/**
 * Everything the store page shows, fetched in parallel on the server.
 * Region filtering stays in the browser, because the viewer's region is
 * resolved there.
 */
export async function loadStore(db: SupabaseClient, service: SupabaseClient, userId: string) {
  const assetQuery = (table: string, columns: string) =>
    db.from(table).select(columns)
      .eq('is_active', true)
      .not('shop_item_id', 'is', null)
      .order('created_at', { ascending: false })

  // Round 1: everything that depends only on who is signed in.
  const [
    walletRes, itemsRes, bgRes, skinRes, roomRes, bundleRes,
    ownedRes, tracksRes, historyRes,
  ] = await Promise.all([
    db.from('student_wallets').select('*').eq('user_id', userId).maybeSingle(),
    db.from('shop_items').select('*').eq('is_active', true).order('created_at', { ascending: false }),
    assetQuery('pet_room_backgrounds', 'id, name, description, image_url, animation_zones, shop_item_id'),
    db.from('book_skins')
      .select('id, name, description, image_url, skin_type, shop_item_id, cover_layout, has_overlays')
      .eq('is_active', true).eq('skin_type', 'cover').not('shop_item_id', 'is', null)
      .order('created_at', { ascending: false }),
    assetQuery('challenge_rooms', 'id, name, description, room_url, shop_item_id'),
    assetQuery('book_texture_packages', 'id, name, description, cover_url, inner_url, shop_item_id'),
    db.from('redemptions').select('item_id, set_id, book_skin_id, pet_room_background_id')
      .eq('user_id', userId).is('refunded_at', null),
    db.from('user_unlocked_tracks').select('item_id').eq('user_id', userId),
    loadStudentRedemptions(service, userId).catch((err) => {
      console.error('[shop/store] history error:', err)
      return null
    }),
  ])

  if (itemsRes.error) throw new StoreLoadError('Failed to load shop items')

  const shopItems = (itemsRes.data ?? []) as Row[]
  const shopItemMap: Record<string, Row> = {}
  for (const si of shopItems) shopItemMap[si.id] = si

  const attach = (rows: Row[] | null | undefined): Row[] =>
    (rows ?? [])
      .filter((r) => shopItemMap[r.shop_item_id])
      .map((r) => ({ ...r, shopItem: shopItemMap[r.shop_item_id] }))

  const wallet = (walletRes.data ?? null) as Row | null

  // ── Round 2: sales totals, blind box stock, ownership ─────────────────────
  const limitedIds = shopItems.filter((i) => i.quantity !== null && i.quantity !== undefined).map((i) => i.id)
  const digitalBoxIds = shopItems.filter((i) => i.commodity_type === 'blindbox').map((i) => i.id)
  const physicalBoxIds = shopItems.filter((i) => i.commodity_type === 'physical_blindbox').map((i) => i.id)

  const myActive = (ownedRes.data ?? []) as Row[]
  const redeemedIds = [...new Set(myActive.map((r) => r.item_id))]
  const ownsQuery = (table: string) =>
    redeemedIds.length > 0
      ? db.from(table).select('shop_item_id').in('shop_item_id', redeemedIds).not('shop_item_id', 'is', null)
      : Promise.resolve({ data: [] as Row[] })

  const boxIds = [...digitalBoxIds, ...physicalBoxIds]
  const [countMap, setsRes, ...ownsResults] = await Promise.all([
    fetchSalesCounts(service, limitedIds),
    boxIds.length > 0
      ? db.from('blindbox_sets').select('item_id, quantity').in('item_id', boxIds)
      : Promise.resolve({ data: [] as Row[] }),
    ownsQuery('book_skins'),
    ownsQuery('pet_room_backgrounds'),
    ownsQuery('challenge_rooms'),
    ownsQuery('book_texture_packages'),
  ])

  // Blind box stock.
  //   digital: per student, total sets minus this student's active draws
  //   physical: shared stock, the sum of set quantities
  const remaining: Record<string, number> = {}
  const sets = ((setsRes as { data: Row[] | null }).data ?? []) as Row[]
  const totalSets: Record<string, number> = {}
  const physicalQty: Record<string, number> = {}
  for (const s of sets) {
    totalSets[s.item_id] = (totalSets[s.item_id] ?? 0) + 1
    physicalQty[s.item_id] = (physicalQty[s.item_id] ?? 0) + (s.quantity ?? 0)
  }
  const myDraws: Record<string, number> = {}
  for (const r of myActive) {
    if (r.set_id) myDraws[r.item_id] = (myDraws[r.item_id] ?? 0) + 1
  }
  for (const id of digitalBoxIds) remaining[id] = Math.max(0, (totalSets[id] ?? 0) - (myDraws[id] ?? 0))
  for (const id of physicalBoxIds) remaining[id] = physicalQty[id] ?? 0

  // Owned items (book covers, pet rooms, challenge rooms, bundles, music).
  const owned = new Set<string>()
  for (const r of myActive) {
    if (r.book_skin_id || r.pet_room_background_id) owned.add(r.item_id)
  }
  for (const res of ownsResults as { data: Row[] | null }[]) {
    for (const r of res.data ?? []) if (r.shop_item_id) owned.add(r.shop_item_id)
  }
  for (const r of (tracksRes.data ?? []) as Row[]) owned.add(r.item_id)

  const items = shopItems.map((item) => ({
    ...item,
    redemption_count: countMap[item.id] ?? 0,
    blindbox_remaining: isBlindbox(item.commodity_type) ? (remaining[item.id] ?? 999) : undefined,
  }))

  return {
    balance: wallet?.spendable_balance ?? 0,
    // Defaults to 0 before the TA migration runs.
    taBalance: wallet?.ta_balance ?? 0,
    items,
    roomBgs: attach(bgRes.data as Row[] | null).map((bg) => ({ ...bg, animation_zones: bg.animation_zones ?? [] })),
    bookSkins: attach(skinRes.data as Row[] | null),
    challengeRooms: attach(roomRes.data as Row[] | null),
    bookBundles: attach(bundleRes.data as Row[] | null),
    ownedItemIds: [...owned],
    redemptions: historyRes,
  }
}
