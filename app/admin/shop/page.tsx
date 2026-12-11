'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState, useCallback } from 'react'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { AdminHeader } from '@/components/admin/AdminHeader'
import { AssetPreviewOverlay, type PreviewPane } from '@/components/shop/AssetPreviewOverlay'
import dynamicImport from 'next/dynamic'
import {
  validateShopItemForm,
  buildShopItemInsert,
} from '@/lib/utils/shop'
import type {
  ShopItem,
  ShopItemForm,
  RedemptionWithDetails,
  StudentBalance,
  BlindboxSet,
} from '@/lib/types/shop'

const AnimatedRoomLayer = dynamicImport(() => import('@/components/pet-room/AnimatedRoomLayer'), { ssr: false })

// ─────────────────────────────────────────────────────────────────────────────
// Teacher Admin Shop Page
//
// Allows teachers to create/edit/deactivate shop items, view all redemptions,
// and see each student's current spendable balance.
//
// NOTE: Student total_score is NEVER modified here. Spendable balance is
// computed as SUM(locked submissions) - SUM(redemptions.points_spent).
// ─────────────────────────────────────────────────────────────────────────────

const EMPTY_FORM: ShopItemForm = {
  title: '',
  description: '',
  details: '',
  cost: '',
  image_url: '',
  quantity: '',
  category: 'other',
  commodity_type: 'standard',
  food_xp: '',
  target_species: '',
  draws_per_redemption: '1',
  music_file: '',
}

// ── Admin Room Browse Modal (with Edit/Off/Delete per item) ───────────────────
/**
 * Admin browse modal for a cluster of picture-and-price assets.
 *
 * Serves challenge rooms and their book bundles; they differ only in aspect
 * ratio and title, so one component avoids a second near-copy of a screen with
 * a delete button on it.
 */
function AssetBrowseAdminModal({
  title, aspect, assets, items, onClose, onEdit, onDeactivate, onReactivate, onDelete,
}: {
  title: string
  aspect: string
  assets: Array<{ id: string; name: string; imageUrl: string; preview: PreviewPane[]; shop_item_id: string }>
  items: ShopItem[]
  onClose: () => void
  onEdit: (item: ShopItem) => void
  onDeactivate: (id: string) => void
  onReactivate: (id: string) => void
  onDelete: (id: string) => void
}) {
  const { t } = useLanguage()
  const [preview, setPreview] = useState<{ name: string; panes: PreviewPane[] } | null>(null)

  return (
    /* Preview is a sibling — nested, its click-outside would bubble into this
       modal's own and close both. */
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
          <div>
            <div className="font-bold text-gray-900">{title} ({assets.length})</div>
            <div className="text-xs text-gray-400 mt-0.5">{t('shopAdmin.previewHint')}</div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">×</button>
        </div>
        <div className="overflow-y-auto p-4 grid grid-cols-2 gap-4">
          {assets.map(asset => {
            const shopItem = items.find(i => i.id === asset.shop_item_id)
            return (
              <div
                key={asset.id}
                className={`bg-gray-50 rounded-xl overflow-hidden border border-gray-100 flex flex-col ${shopItem && !shopItem.is_active ? 'opacity-60' : ''}`}
              >
                <div
                  className={`relative w-full ${aspect} overflow-hidden group cursor-zoom-in`}
                  onClick={() => setPreview({ name: asset.name, panes: asset.preview })}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.imageUrl} alt={asset.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <div className="absolute inset-0 flex items-end justify-end p-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/10">
                    <span className="bg-black/60 text-white text-xs font-semibold px-2.5 py-1 rounded-full">🔍 {t('shop.preview')}</span>
                  </div>
                  {shopItem && !shopItem.is_active && (
                    <div className="absolute top-1.5 right-1.5 bg-gray-700/80 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                      {t('shopAdmin.inactive')}
                    </div>
                  )}
                </div>
                <div className="p-2.5">
                  <p className="font-semibold text-gray-900 text-sm truncate mb-0.5">{asset.name}</p>
                  {shopItem && <p className="text-primary-600 font-bold text-xs mb-2">{shopItem.cost} pts</p>}
                  {shopItem && (
                    <div className="flex gap-1">
                      <button
                        onClick={() => onEdit(shopItem)}
                        className="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                      >
                        {t('shopAdmin.edit')}
                      </button>
                      {shopItem.is_active ? (
                        <button
                          onClick={() => onDeactivate(shopItem.id)}
                          className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          {t('shopAdmin.off')}
                        </button>
                      ) : (
                        <button
                          onClick={() => onReactivate(shopItem.id)}
                          className="text-xs font-semibold px-2 py-1 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                        >
                          {t('shopAdmin.on')}
                        </button>
                      )}
                      <button
                        onClick={() => onDelete(shopItem.id)}
                        className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                        title={t('shopAdmin.deleteTitle')}
                      >
                        🗑️
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
    {preview && (
      <AssetPreviewOverlay
        name={preview.name}
        panes={preview.panes}
        onClose={() => setPreview(null)}
      />
    )}
    </>
  )
}

function RoomBrowseAdminModal({
  roomBgs,
  items,
  onClose,
  onEdit,
  onDeactivate,
  onReactivate,
  onDelete,
}: {
  roomBgs: Array<{ id: string; name: string; image_url: string; animation_zones: any[]; shop_item_id: string }>
  items: ShopItem[]
  onClose: () => void
  onEdit: (item: ShopItem) => void
  onDeactivate: (id: string) => void
  onReactivate: (id: string) => void
  onDelete: (id: string) => void
}) {
  const { t } = useLanguage()
  const [previewBg, setPreviewBg] = useState<typeof roomBgs[0] | null>(null)

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
        <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <div>
              <div className="font-bold text-gray-900">🏠 Room Backgrounds ({roomBgs.length})</div>
              <div className="text-xs text-gray-400 mt-0.5">Click image to preview · Edit/Off/Delete per room</div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">×</button>
          </div>
          <div className="overflow-y-auto p-4 grid grid-cols-2 gap-4">
            {roomBgs.map(bg => {
              const shopItem = items.find(i => i.id === bg.shop_item_id)
              return (
                <div key={bg.id} className={`bg-gray-50 rounded-xl overflow-hidden border border-gray-100 flex flex-col ${shopItem && !shopItem.is_active ? 'opacity-60' : ''}`}>
                  {/* Image — click to animated preview */}
                  <div className="relative w-full aspect-video cursor-zoom-in group overflow-hidden"
                    onClick={() => setPreviewBg(bg)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bg.image_url} alt={bg.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
                      <span className="bg-black/60 text-white text-xs font-semibold px-2.5 py-1 rounded-full">▶ Preview</span>
                    </div>
                    {shopItem && !shopItem.is_active && (
                      <div className="absolute top-1.5 right-1.5 bg-gray-700/80 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full">{t('shopAdmin.inactive')}</div>
                    )}
                    {bg.animation_zones?.length > 0 && (
                      <div className="absolute top-1.5 left-1.5 bg-black/50 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full">✨ Animated</div>
                    )}
                  </div>
                  {/* Card body */}
                  <div className="p-2.5">
                    <p className="font-semibold text-gray-900 text-sm truncate mb-0.5">{bg.name}</p>
                    {shopItem && (
                      <p className="text-primary-600 font-bold text-xs mb-2">{shopItem.cost} pts</p>
                    )}
                    {shopItem && (
                      <div className="flex gap-1">
                        <button
                          onClick={() => onEdit(shopItem)}
                          className="flex-1 text-xs font-semibold px-2 py-1 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                        >
                          Edit
                        </button>
                        {shopItem.is_active ? (
                          <button
                            onClick={() => onDeactivate(shopItem.id)}
                            className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                          >
                            Off
                          </button>
                        ) : (
                          <button
                            onClick={() => onReactivate(shopItem.id)}
                            className="text-xs font-semibold px-2 py-1 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                          >
                            On
                          </button>
                        )}
                        <button
                          onClick={() => onDelete(shopItem.id)}
                          className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                          title="Permanently delete shop item"
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Animated full-screen preview — stacks on top of browse modal */}
      {previewBg && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewBg(null)}>
          <div className="relative w-full max-w-3xl rounded-2xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewBg.image_url} alt={previewBg.name} className="w-full block" draggable={false} />
            {previewBg.animation_zones?.length > 0 && (
              <AnimatedRoomLayer imageUrl={previewBg.image_url} zones={previewBg.animation_zones} />
            )}
            <button onClick={() => setPreviewBg(null)}
              className="absolute top-3 right-3 z-10 bg-black/50 hover:bg-black/70 text-white text-sm font-bold px-3 py-1.5 rounded-full">
              ✕ Close preview
            </button>
            <div className="absolute bottom-3 left-3 bg-black/50 text-white px-3 py-1.5 rounded-xl text-sm font-semibold">
              {previewBg.name}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ── Admin Book Cover Browse Modal (with Edit/Off/Delete per item) ─────────────
function BookBrowseAdminModal({
  bookSkins,
  items,
  onClose,
  onEdit,
  onDeactivate,
  onReactivate,
  onDelete,
}: {
  bookSkins: Array<{ id: string; name: string; image_url: string; shop_item_id: string }>
  items: ShopItem[]
  onClose: () => void
  onEdit: (item: ShopItem) => void
  onDeactivate: (id: string) => void
  onReactivate: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [previewSkin, setPreviewSkin] = useState<typeof bookSkins[0] | null>(null)

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
        <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <div>
              <div className="font-bold text-gray-900">📖 Book Covers ({bookSkins.length})</div>
              <div className="text-xs text-gray-400 mt-0.5">Click image to zoom preview · Edit/Off/Delete per cover</div>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">×</button>
          </div>
          <div className="overflow-y-auto p-4">
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {bookSkins.map(skin => {
                const shopItem = items.find(i => i.id === skin.shop_item_id)
                return (
                  <div key={skin.id} className={`bg-gray-50 rounded-xl overflow-hidden border border-gray-100 flex flex-col ${shopItem && !shopItem.is_active ? 'opacity-60' : ''}`}>
                    {/* Portrait image — click to zoom */}
                    <div className="relative cursor-zoom-in group" style={{ aspectRatio: '400/620' }}
                      onClick={() => setPreviewSkin(skin)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={skin.image_url} alt={skin.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
                        <span className="bg-black/60 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">🔍 Zoom</span>
                      </div>
                      {shopItem && !shopItem.is_active && (
                        <div className="absolute top-1 right-1 bg-gray-700/80 text-white text-[9px] font-semibold px-1 py-0.5 rounded-full">Off</div>
                      )}
                    </div>
                    {/* Card body */}
                    <div className="p-2 flex flex-col flex-1">
                      <p className="font-semibold text-gray-900 text-xs truncate mb-0.5">{skin.name}</p>
                      {shopItem && (
                        <p className="text-primary-600 font-bold text-[10px] mb-1.5">{shopItem.cost} pts</p>
                      )}
                      {shopItem && (
                        <div className="flex gap-1">
                          <button
                            onClick={() => onEdit(shopItem)}
                            className="flex-1 text-[10px] font-semibold px-1.5 py-1 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                          >
                            Edit
                          </button>
                          {shopItem.is_active ? (
                            <button
                              onClick={() => onDeactivate(shopItem.id)}
                              className="text-[10px] font-semibold px-1.5 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                            >
                              Off
                            </button>
                          ) : (
                            <button
                              onClick={() => onReactivate(shopItem.id)}
                              className="text-[10px] font-semibold px-1.5 py-1 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                            >
                              On
                            </button>
                          )}
                          <button
                            onClick={() => onDelete(shopItem.id)}
                            className="text-[10px] font-semibold px-1 py-1 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                            title="Permanently delete shop item"
                          >
                            🗑️
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen zoom preview — stacks on top of browse modal */}
      {previewSkin && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewSkin(null)}>
          <div className="relative max-h-full" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewSkin.image_url} alt={previewSkin.name} className="max-h-[85vh] w-auto rounded-xl shadow-2xl" />
            <button onClick={() => setPreviewSkin(null)}
              className="absolute top-2 right-2 bg-black/50 hover:bg-black/70 text-white text-sm font-bold px-3 py-1.5 rounded-full">
              ✕
            </button>
            <div className="absolute bottom-2 left-2 bg-black/50 text-white px-3 py-1 rounded-xl text-xs font-semibold">
              {previewSkin.name}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default function AdminShopPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const supabase = createClient()

  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<ShopItem[]>([])
  const [redemptions, setRedemptions] = useState<RedemptionWithDetails[]>([])
  const [studentBalances, setStudentBalances] = useState<StudentBalance[]>([])
  const [form, setForm] = useState<ShopItemForm>(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  /*
    One job at a time: the page used to stack the item form, the item list,
    prizes to hand out, every purchase and every balance on one long scroll.
    The form opens only when making or editing an item.
  */
  const [tab, setTab] = useState<'items' | 'handout' | 'purchases' | 'balances'>('items')
  const [showForm, setShowForm] = useState(false)
  // ?tab=handout opens straight on that tab (the admin home links there).
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('tab')
    if (want === 'handout' || want === 'purchases' || want === 'balances') setTab(want)
  }, [])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refunding, setRefunding] = useState<string | null>(null)
  // Physical prizes waiting to be handed over. handoutSupported is false until
  // migration 20261220 adds redemptions.handed_out_at.
  const [handoutSupported, setHandoutSupported] = useState(false)
  const [handingOut, setHandingOut] = useState<string | null>(null)
  // Image upload state
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [uploadingBlindbox, setUploadingBlindbox] = useState(false)
  // Set-based blind box state
  // Each set: { id (temp or real), name, quantity (physical copies), existingImages, newFiles, newPreviews, removedImageIds }
  type SetDraft = {
    tempId: string          // client-only id for new sets; real UUID for existing
    dbId: string | null     // null = not yet saved to DB
    name: string
    quantity: string        // physical copies of this set ('' = unlimited for digital)
    existingImages: Array<{ id: string; image_url: string }>
    newFiles: File[]
    newPreviews: string[]
    removedImageIds: string[]
  }
  const [setDrafts, setSetDrafts] = useState<SetDraft[]>([])

  const [physicalBlindboxInventory, setPhysicalBlindboxInventory] = useState<Record<string, { total: number; remaining: number }>>({})

  // Room backgrounds + book skins cluster (same as user shop)
  interface RoomBg { id: string; name: string; image_url: string; animation_zones: any[]; shop_item_id: string }
  interface BookSkin { id: string; name: string; image_url: string; shop_item_id: string }
  // Challenge rooms + their book bundles — same shop_item_id pattern again.
  interface ChallengeRoomRow { id: string; name: string; room_url: string; shop_item_id: string }
  /** inner_url so the preview can show the pair — a bundle is cover AND pages. */
  interface BundleRow { id: string; name: string; cover_url: string; inner_url: string | null; shop_item_id: string }
  const [roomBgs, setRoomBgs] = useState<RoomBg[]>([])
  const [bookSkins, setBookSkins] = useState<BookSkin[]>([])
  const [challengeRooms, setChallengeRooms] = useState<ChallengeRoomRow[]>([])
  const [bookBundles, setBookBundles] = useState<BundleRow[]>([])
  const [showRoomBrowse, setShowRoomBrowse] = useState(false)
  const [showBookBrowse, setShowBookBrowse] = useState(false)
  const [showChallengeRoomBrowse, setShowChallengeRoomBrowse] = useState(false)
  const [showBundleBrowse, setShowBundleBrowse] = useState(false)
  // Preview states for clicking individual images
  const [previewRoom, setPreviewRoom] = useState<RoomBg | null>(null)
  const [previewCover, setPreviewCover] = useState<BookSkin | null>(null)

  const loadData = useCallback(async () => {
    try {
    // Start the requests that don't depend on the item list right away, so
    // they run alongside it instead of one after another.
    const redemptionsPromise = fetch('/api/shop/admin-redemptions', { cache: 'no-store' })
    const studentRolesPromise = supabase
      .from('user_roles')
      .select('user_id, roles!inner(name)')
      .eq('roles.name', 'student')
    const assetsPromise = Promise.all([
      supabase
        .from('pet_room_backgrounds')
        .select('id, name, image_url, animation_zones, shop_item_id')
        .eq('is_active', true)
        .not('shop_item_id', 'is', null),
      supabase
        .from('book_skins')
        .select('id, name, image_url, shop_item_id')
        .eq('is_active', true)
        .eq('skin_type', 'cover')
        .not('shop_item_id', 'is', null),
      supabase
        .from('challenge_rooms')
        .select('id, name, room_url, shop_item_id')
        .eq('is_active', true)
        .not('shop_item_id', 'is', null),
      supabase
        .from('book_texture_packages')
        .select('id, name, cover_url, inner_url, shop_item_id')
        .eq('is_active', true)
        .not('shop_item_id', 'is', null),
    ])

    // Fetch all shop items (active + inactive) — hide pet categories on main
    const { data: shopItems, error: itemsError } = await supabase
      .from('shop_items')
      .select('*')
      .not('category', 'in', '("food","accessory","pet")')
      .order('created_at', { ascending: false })

    if (itemsError) {
      setError('Failed to load shop items')
      return
    }
    setItems(shopItems ?? [])

    // Fetch room backgrounds and book skins with shop_item_id for cluster display
    try {
      const shopItemMap: Record<string, any> = {}
      for (const si of shopItems ?? []) shopItemMap[si.id] = si

      const [
        { data: bgRows },
        { data: skinRows },
        { data: crRows },
        { data: btpRows },
      ] = await assetsPromise
      if (bgRows) setRoomBgs(bgRows.filter((bg: any) => shopItemMap[bg.shop_item_id]).map((bg: any) => ({ ...bg, animation_zones: bg.animation_zones ?? [] })))
      if (skinRows) setBookSkins(skinRows.filter((s: any) => shopItemMap[s.shop_item_id]))
      if (crRows) setChallengeRooms((crRows as any[]).filter(r => shopItemMap[r.shop_item_id]))
      if (btpRows) setBookBundles((btpRows as any[]).filter(b => shopItemMap[b.shop_item_id]))
    } catch (_) {}

    // Fetch inventory for physical_blindbox items (set quantities)
    const physicalBoxIds = (shopItems ?? [])
      .filter((i: any) => i.commodity_type === 'physical_blindbox')
      .map((i: any) => i.id)

    if (physicalBoxIds.length > 0) {
      const { data: sets } = await supabase
        .from('blindbox_sets')
        .select('item_id, quantity')
        .in('item_id', physicalBoxIds)

      const inv: Record<string, { total: number; remaining: number }> = {}
      for (const s of sets ?? []) {
        if (!inv[s.item_id]) inv[s.item_id] = { total: 0, remaining: 0 }
        const qty = s.quantity ?? 0
        inv[s.item_id].total += qty
        if (qty > 0) inv[s.item_id].remaining += qty
      }
      setPhysicalBlindboxInventory(inv)
    }

    // Fetch all redemptions via server route (service role bypasses RLS)
    const redemptionsRes = await redemptionsPromise
    if (redemptionsRes.ok) {
      const { redemptions: redemptionData, handout_supported } = await redemptionsRes.json()
      setHandoutSupported(handout_supported === true)
      setRedemptions((redemptionData ?? []).map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        item_id: r.item_id,
        points_spent: r.points_spent,
        redeemed_at: r.redeemed_at,
        student_name: r.student_name,
        item_title: r.item_title,
        item_commodity_type: r.item_commodity_type,
        blindbox_image_url: r.blindbox_image_url ?? null,
        refunded_at: r.refunded_at ?? null,
        handed_out_at: r.handed_out_at ?? null,
      })))
    } else {
      console.error('[admin/shop] admin-redemptions error:', await redemptionsRes.text())
    }

    // Fetch all students and their balances from student_wallets (single query)
    // NOTE: do NOT filter by class_id — students may only have class-scoped roles
    const { data: studentRoles } = await studentRolesPromise

    const studentIds = [...new Set((studentRoles ?? []).map((r: any) => r.user_id))]

    if (studentIds.length > 0) {
      const [profilesResult, walletsResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, first_name, last_name')
          .in('id', studentIds),
        supabase
          .from('student_wallets')
          .select('user_id, total_earned, total_spent, spendable_balance')
          .in('user_id', studentIds),
      ])

      const profiles = profilesResult.data ?? []
      const walletMap: Record<string, { total_earned: number; total_spent: number; spendable_balance: number }> = {}
      for (const w of walletsResult.data ?? []) {
        walletMap[w.user_id] = w
      }

      const balances: StudentBalance[] = profiles.map((p: any) => {
        const wallet = walletMap[p.id]
        return {
          user_id: p.id,
          student_name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unknown',
          total_earned: wallet?.total_earned ?? 0,
          total_spent: wallet?.total_spent ?? 0,
          spendable_balance: wallet?.spendable_balance ?? 0,
        }
      })

      setStudentBalances(balances.sort((a, b) => b.spendable_balance - a.spendable_balance))
    }
    } catch (err) {
      console.error('[admin/shop] loadData error:', err)
      setError('Failed to load data: ' + String(err))
    }
  }, [supabase])

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }

      // Verify teacher role
      const { data: userRoles } = await supabase
        .from('user_roles')
        .select('role_id')
        .eq('user_id', user.id)
        .is('class_id', null)

      if (userRoles && userRoles.length > 0) {
        const { data: roleData } = await supabase
          .from('roles')
          .select('name')
          .in('id', userRoles.map((r: any) => r.role_id))

        const isTeacher = roleData?.some(
          (r: any) => r.name === 'teacher' || r.name === 'administrator'
        )
        if (!isTeacher) {
          router.push('/login')
          return
        }
      } else {
        router.push('/login')
        return
      }

      await loadData()
      setLoading(false)
    }
    init()
  }, [router, supabase, loadData])

  function handleFormChange(field: keyof ShopItemForm, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setFormErrors((prev) => ({ ...prev, [field]: '' }))
  }

  function handleCategoryChange(value: string) {
    setForm((prev) => ({
      ...prev,
      category: value,
      // Clear food_xp when switching away from food
      food_xp: value === 'food' ? prev.food_xp : '',
      // Clear target_species when switching away from pet
      target_species: value === 'pet' ? prev.target_species : '',
    }))
    setFormErrors((prev) => ({ ...prev, category: '', food_xp: '', target_species: '' }))
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setFormErrors((prev) => ({ ...prev, image_url: 'Image must be less than 5MB' }))
      return
    }
    if (!file.type.startsWith('image/')) {
      setFormErrors((prev) => ({ ...prev, image_url: 'File must be an image' }))
      return
    }
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
    setFormErrors((prev) => ({ ...prev, image_url: '' }))
  }

  function clearImage() {
    setImageFile(null)
    setImagePreview(null)
    setForm((prev) => ({ ...prev, image_url: '' }))
  }

  // ── Set-based blind box helpers ──────────────────────────────────────────

  function addSet() {
    setSetDrafts(prev => [...prev, {
      tempId: `new-${Date.now()}-${Math.random()}`,
      dbId: null,
      name: `Set ${prev.length + 1}`,
      quantity: form.commodity_type === 'physical_blindbox' ? '0' : '',
      existingImages: [],
      newFiles: [],
      newPreviews: [],
      removedImageIds: [],
    }])
  }

  function removeSet(tempId: string) {
    setSetDrafts(prev => prev.filter(s => s.tempId !== tempId))
  }

  function updateSetName(tempId: string, name: string) {
    setSetDrafts(prev => prev.map(s => s.tempId === tempId ? { ...s, name } : s))
  }

  function updateSetQuantity(tempId: string, quantity: string) {
    setSetDrafts(prev => prev.map(s => s.tempId === tempId ? { ...s, quantity } : s))
  }

  function addImagesToSet(tempId: string, files: File[]) {
    const valid = files.filter(f => f.type.startsWith('image/') && f.size <= 5 * 1024 * 1024)
    const previews = valid.map(f => URL.createObjectURL(f))
    setSetDrafts(prev => prev.map(s =>
      s.tempId === tempId
        ? { ...s, newFiles: [...s.newFiles, ...valid], newPreviews: [...s.newPreviews, ...previews] }
        : s
    ))
  }

  function removeNewImageFromSet(tempId: string, index: number) {
    setSetDrafts(prev => prev.map(s => {
      if (s.tempId !== tempId) return s
      return {
        ...s,
        newFiles: s.newFiles.filter((_, i) => i !== index),
        newPreviews: s.newPreviews.filter((_, i) => i !== index),
      }
    }))
  }

  function toggleRemoveExistingImage(tempId: string, imageId: string) {
    setSetDrafts(prev => prev.map(s => {
      if (s.tempId !== tempId) return s
      const already = s.removedImageIds.includes(imageId)
      return {
        ...s,
        removedImageIds: already
          ? s.removedImageIds.filter(id => id !== imageId)
          : [...s.removedImageIds, imageId],
      }
    }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const validation = validateShopItemForm(form)
    if (!validation.valid) {
      setFormErrors(validation.errors)
      // Show a summary error so it's visible
      const firstError = Object.values(validation.errors)[0]
      setError('Please fix the form errors: ' + firstError)
      return
    }
    setError(null)

    setSubmitting(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      // Upload image to Supabase Storage if a new file was selected
      let finalImageUrl = form.image_url.trim() || null
      if (imageFile) {
        setUploadingImage(true)
        const fileExt = imageFile.name.split('.').pop()
        const fileName = `${user.id}/${Date.now()}.${fileExt}`
        const { error: uploadError } = await supabase.storage
          .from('shop-images')
          .upload(fileName, imageFile)
        setUploadingImage(false)
        if (uploadError) {
          setError('Failed to upload image: ' + uploadError.message)
          setSubmitting(false)
          return
        }
        const { data: { publicUrl } } = supabase.storage
          .from('shop-images')
          .getPublicUrl(fileName)
        finalImageUrl = publicUrl
      }

      if (editingId) {
        // For physical_blindbox, auto-compute quantity from set quantities
        const computedQuantity = form.commodity_type === 'physical_blindbox'
          ? (setDrafts.some(s => s.quantity !== '')
              ? setDrafts.reduce((sum, s) => sum + (s.quantity !== '' ? parseInt(s.quantity, 10) || 0 : 0), 0)
              : null)
          : (form.quantity.trim() !== '' ? parseInt(form.quantity, 10) : null)

        // Update existing item
        const { error: updateError } = await supabase
          .from('shop_items')
          .update({
            title: form.title.trim(),
            description: form.description.trim() || null,
            details: form.details.trim() || null,
            cost: parseInt(form.cost, 10),
            image_url: finalImageUrl,
            quantity: computedQuantity,
            commodity_type: form.commodity_type || 'standard',
            category: form.category || 'other',
            food_xp: form.category === 'food' ? parseInt(form.food_xp, 10) : null,
            target_species: form.category === 'pet' ? form.target_species || null : null,
            draws_per_redemption: Math.max(1, Math.min(20, parseInt(form.draws_per_redemption || '1', 10) || 1)),
            music_file: form.commodity_type === 'music_track' ? (form.music_file.trim() || null) : null,
          })
          .eq('id', editingId)

        if (updateError) {
          setError('Failed to update item')
          return
        }

        // Handle set-based blindbox changes when editing
        if (form.commodity_type === 'blindbox' || form.commodity_type === 'physical_blindbox') {
          setUploadingBlindbox(true)
          for (const draft of setDrafts) {
            // Delete removed existing images
            if (draft.removedImageIds.length > 0) {
              await supabase.from('blindbox_images').delete().in('id', draft.removedImageIds)
            }

            let setDbId = draft.dbId
            if (!setDbId) {
              // Create new set in DB
              const { data: newSet, error: setErr } = await supabase
                .from('blindbox_sets')
                .insert({
                  item_id: editingId,
                  name: draft.name,
                  sort_order: setDrafts.indexOf(draft),
                  quantity: form.commodity_type === 'physical_blindbox'
                    ? parseInt(draft.quantity || '0', 10) : null,
                })
                .select('id')
                .single()
              if (setErr) {
                setError('Failed to create set "' + draft.name + '": ' + setErr.message + '. Have you run supabase/add-blindbox-sets.sql?')
                setUploadingBlindbox(false)
                return
              }
              setDbId = newSet?.id ?? null
            } else {
              // Update set name and quantity
              await supabase.from('blindbox_sets').update({
                name: draft.name,
                quantity: form.commodity_type === 'physical_blindbox'
                  ? parseInt(draft.quantity || '0', 10) : null,
              }).eq('id', setDbId)
            }

            if (!setDbId) continue

            // Upload new images for this set
            const existingCount = draft.existingImages.filter(img => !draft.removedImageIds.includes(img.id)).length
            for (let i = 0; i < draft.newFiles.length; i++) {
              const file = draft.newFiles[i]
              const fileExt = file.name.split('.').pop()
              const fileName = `blindbox/${editingId}/${setDbId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`
              const { error: uploadErr } = await supabase.storage.from('shop-images').upload(fileName, file)
              if (uploadErr) {
                setError('Failed to upload image to set "' + draft.name + '": ' + uploadErr.message)
                setUploadingBlindbox(false)
                return
              }
              const { data: { publicUrl } } = supabase.storage.from('shop-images').getPublicUrl(fileName)
              const { error: imgInsertErr } = await supabase.from('blindbox_images').insert({
                item_id: editingId,
                set_id: setDbId,
                image_url: publicUrl,
                sort_order: existingCount + i,
              })
              if (imgInsertErr) {
                setError('Failed to save image record: ' + imgInsertErr.message)
                setUploadingBlindbox(false)
                return
              }
            }
          }
          setUploadingBlindbox(false)
        }
      } else {
        // Create new item — override image_url with uploaded URL
        // For physical_blindbox, auto-compute quantity from set quantities
        const newItemQuantity = form.commodity_type === 'physical_blindbox'
          ? (setDrafts.some(s => s.quantity !== '')
              ? setDrafts.reduce((sum, s) => sum + (s.quantity !== '' ? parseInt(s.quantity, 10) || 0 : 0), 0)
              : null)
          : undefined  // let buildShopItemInsert handle it from form.quantity

        const payload = {
          ...buildShopItemInsert(form, user.id),
          image_url: finalImageUrl,
          details: form.details.trim() || null,
          commodity_type: form.commodity_type || 'standard',
          music_file: form.commodity_type === 'music_track' ? (form.music_file.trim() || null) : null,
          ...(newItemQuantity !== undefined ? { quantity: newItemQuantity } : {}),
        }
        const { data: newItem, error: insertError } = await supabase
          .from('shop_items')
          .insert(payload)
          .select('id')
          .single()
        if (insertError || !newItem) {
          setError('Failed to create item')
          return
        }

        // Upload set-based blindbox images for new item
        if ((form.commodity_type === 'blindbox' || form.commodity_type === 'physical_blindbox') && setDrafts.length > 0) {
          setUploadingBlindbox(true)
          for (let si = 0; si < setDrafts.length; si++) {
            const draft = setDrafts[si]

            // Create the set in DB (always, even if no images yet)
            const { data: newSet, error: setErr } = await supabase
              .from('blindbox_sets')
              .insert({
                item_id: newItem.id,
                name: draft.name,
                sort_order: si,
                quantity: form.commodity_type === 'physical_blindbox'
                  ? parseInt(draft.quantity || '0', 10) : null,
              })
              .select('id')
              .single()
            if (setErr || !newSet?.id) continue
            const setDbId = newSet.id

            // Upload images for this set
            for (let i = 0; i < draft.newFiles.length; i++) {
              const file = draft.newFiles[i]
              const fileExt = file.name.split('.').pop()
              const fileName = `blindbox/${newItem.id}/${setDbId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`
              const { error: uploadErr } = await supabase.storage.from('shop-images').upload(fileName, file)
              if (!uploadErr) {
                const { data: { publicUrl } } = supabase.storage.from('shop-images').getPublicUrl(fileName)
                await supabase.from('blindbox_images').insert({
                  item_id: newItem.id,
                  set_id: setDbId,
                  image_url: publicUrl,
                  sort_order: i,
                })
              }
            }
          }
          setUploadingBlindbox(false)
        }
      }

      setForm(EMPTY_FORM)
      setEditingId(null)
      setShowForm(false)
      setImageFile(null)
      setImagePreview(null)
      setSetDrafts([])
      await loadData()
    } finally {
      setSubmitting(false)
    }
  }

  function handleEdit(item: ShopItem) {
    setEditingId(item.id)
    setTab('items')
    setShowForm(true)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
    setForm({
      title: item.title,
      description: item.description ?? '',
      details: (item as any).details ?? '',
      cost: String(item.cost),
      image_url: item.image_url ?? '',
      quantity: item.quantity !== null ? String(item.quantity) : '',
      category: item.category ?? 'other',
      commodity_type: item.commodity_type ?? 'standard',
      food_xp: item.food_xp !== null ? String(item.food_xp) : '',
      target_species: item.target_species ?? '',
      draws_per_redemption: String(item.draws_per_redemption ?? 1),
      music_file: (item as any).music_file ?? '',
    })
    setImageFile(null)
    setImagePreview(item.image_url ?? null)
    setSetDrafts([])

    // Fetch existing blindbox sets and their images if applicable
    if (item.commodity_type === 'blindbox' || item.commodity_type === 'physical_blindbox') {
      // Fetch sets first, then images separately (nested select doesn't work for this FK direction)
      supabase
        .from('blindbox_sets')
        .select('id, name, sort_order, quantity')
        .eq('item_id', item.id)
        .order('sort_order', { ascending: true })
        .then(async ({ data: sets }) => {
          if (sets && sets.length > 0) {
            // Fetch all images for this item that belong to a set
            const { data: allImages } = await supabase
              .from('blindbox_images')
              .select('id, image_url, sort_order, set_id')
              .eq('item_id', item.id)
              .not('set_id', 'is', null)
              .order('sort_order', { ascending: true })

            const imagesBySet: Record<string, Array<{ id: string; image_url: string }>> = {}
            for (const img of allImages ?? []) {
              if (!imagesBySet[img.set_id]) imagesBySet[img.set_id] = []
              imagesBySet[img.set_id].push({ id: img.id, image_url: img.image_url })
            }

            setSetDrafts(sets.map((s: any) => ({
              tempId: s.id,
              dbId: s.id,
              name: s.name,
              quantity: s.quantity !== null && s.quantity !== undefined ? String(s.quantity) : '',
              existingImages: imagesBySet[s.id] ?? [],
              newFiles: [],
              newPreviews: [],
              removedImageIds: [],
            })))
          } else {
            // Legacy: item has images but no sets — show one default set
            supabase
              .from('blindbox_images')
              .select('id, image_url')
              .eq('item_id', item.id)
              .is('set_id', null)
              .order('sort_order', { ascending: true })
              .then(({ data: imgs }) => {
                if (imgs && imgs.length > 0) {
                  setSetDrafts([{
                    tempId: 'legacy',
                    dbId: null,
                    name: 'Set 1',
                    quantity: '',
                    existingImages: imgs,
                    newFiles: [],
                    newPreviews: [],
                    removedImageIds: [],
                  }])
                }
              })
          }
        })
    }

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDeactivate(itemId: string) {
    const { error: deactivateError } = await supabase
      .from('shop_items')
      .update({ is_active: false })
      .eq('id', itemId)

    if (deactivateError) {
      setError('Failed to deactivate item')
      return
    }
    await loadData()
  }

  async function handleReactivate(itemId: string) {
    await supabase.from('shop_items').update({ is_active: true }).eq('id', itemId)
    await loadData()
  }

  async function handleDelete(itemId: string) {
    if (!confirm('Permanently delete this item? This cannot be undone.')) return
    const { error: deleteError } = await supabase
      .from('shop_items')
      .delete()
      .eq('id', itemId)
    if (deleteError) {
      setError('Failed to delete item: ' + deleteError.message)
      return
    }
    await loadData()
  }

  async function handleHandout(redemptionId: string, handedOut: boolean) {
    setHandingOut(redemptionId)
    setError(null)
    try {
      const res = await fetch('/api/shop/handout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ redemption_id: redemptionId, handed_out: handedOut }),
      })
      if (!res.ok) {
        setError(t('shop.handoutFailed'))
        return
      }
      const stamp = handedOut ? new Date().toISOString() : null
      setRedemptions((prev) => prev.map((r) => (r.id === redemptionId ? { ...r, handed_out_at: stamp } : r)))
    } catch {
      setError(t('shop.handoutFailed'))
    } finally {
      setHandingOut(null)
    }
  }

  async function handleRefund(redemptionId: string, pointsSpent: number, studentName: string) {
    if (!confirm(`Refund ${pointsSpent} pts to ${studentName}? This will restore their points. For blindbox items, their draw will also be cleared so they can redraw.`)) return
    setRefunding(redemptionId)
    setError(null)
    try {
      const res = await fetch('/api/shop/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ redemption_id: redemptionId }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError('Refund failed: ' + (data.error || 'Unknown error'))
        return
      }
      await loadData()
    } finally {
      setRefunding(null)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10 flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4">🛍️</div>
          <p className="text-gray-600">{t('shopAdmin.loading')}</p>
        </div>
      </div>
    )
  }

  const handoutWaitingCount = redemptions.filter((r) =>
    !r.refunded_at &&
    !r.handed_out_at &&
    (r.item_commodity_type === 'physical' || r.item_commodity_type === 'physical_blindbox')).length

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-blue/10">
      {/* ── Preview Modals ── */}
      {previewRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewRoom(null)}>
          <div className="relative w-full max-w-3xl rounded-2xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewRoom.image_url} alt={previewRoom.name} className="w-full block" />
            {previewRoom.animation_zones?.length > 0 && <AnimatedRoomLayer imageUrl={previewRoom.image_url} zones={previewRoom.animation_zones} />}
            <button onClick={() => setPreviewRoom(null)} className="absolute top-3 right-3 bg-black/50 hover:bg-black/70 text-white text-sm font-bold px-3 py-1.5 rounded-full">✕</button>
            <div className="absolute bottom-3 left-3 bg-black/50 text-white px-3 py-1.5 rounded-xl text-sm font-semibold">{previewRoom.name}</div>
          </div>
        </div>
      )}
      {previewCover && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewCover(null)}>
          <div className="relative max-h-full" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewCover.image_url} alt={previewCover.name} className="max-h-[85vh] w-auto rounded-xl shadow-2xl" />
            <button onClick={() => setPreviewCover(null)} className="absolute top-2 right-2 bg-black/50 hover:bg-black/70 text-white text-sm font-bold px-3 py-1.5 rounded-full">✕</button>
            <div className="absolute bottom-2 left-2 bg-black/50 text-white px-3 py-1 rounded-xl text-xs font-semibold">{previewCover.name}</div>
          </div>
        </div>
      )}
      {/* ── Room Browse Modal ── */}
      {showRoomBrowse && (
        <RoomBrowseAdminModal
          roomBgs={roomBgs}
          items={items}
          onClose={() => setShowRoomBrowse(false)}
          onEdit={(item) => { setShowRoomBrowse(false); handleEdit(item) }}
          onDeactivate={async (id) => { await handleDeactivate(id) }}
          onReactivate={async (id) => { await handleReactivate(id) }}
          onDelete={async (id) => { await handleDelete(id) }}
        />
      )}
      {/* ── Book Browse Modal ── */}
      {showBookBrowse && (
        <BookBrowseAdminModal
          bookSkins={bookSkins}
          items={items}
          onClose={() => setShowBookBrowse(false)}
          onEdit={(item) => { setShowBookBrowse(false); handleEdit(item) }}
          onDeactivate={async (id) => { await handleDeactivate(id) }}
          onReactivate={async (id) => { await handleReactivate(id) }}
          onDelete={async (id) => { await handleDelete(id) }}
        />
      )}
      {/* ── Challenge Room Browse Modal ── */}
      {showChallengeRoomBrowse && (
        <AssetBrowseAdminModal
          title={`🪟 ${t('shop.challengeRooms')}`}
          aspect="aspect-video"
          assets={challengeRooms.map(r => ({
            id: r.id, name: r.name, imageUrl: r.room_url, shop_item_id: r.shop_item_id,
            preview: [{ url: r.room_url }],
          }))}
          items={items}
          onClose={() => setShowChallengeRoomBrowse(false)}
          onEdit={(item) => { setShowChallengeRoomBrowse(false); handleEdit(item) }}
          onDeactivate={async (id) => { await handleDeactivate(id) }}
          onReactivate={async (id) => { await handleReactivate(id) }}
          onDelete={async (id) => { await handleDelete(id) }}
        />
      )}
      {/* ── Challenge Book Browse Modal ── */}
      {showBundleBrowse && (
        <AssetBrowseAdminModal
          title={`📚 ${t('shop.challengeBooks')}`}
          aspect="aspect-[3/4]"
          assets={bookBundles.map(b => ({
            id: b.id, name: b.name, imageUrl: b.cover_url, shop_item_id: b.shop_item_id,
            preview: b.inner_url
              ? [{ url: b.cover_url, label: t('shop.previewCover') },
                 { url: b.inner_url, label: t('shop.previewInnerPage') }]
              : [{ url: b.cover_url }],
          }))}
          items={items}
          onClose={() => setShowBundleBrowse(false)}
          onEdit={(item) => { setShowBundleBrowse(false); handleEdit(item) }}
          onDeactivate={async (id) => { await handleDeactivate(id) }}
          onReactivate={async (id) => { await handleReactivate(id) }}
          onDelete={async (id) => { await handleDelete(id) }}
        />
      )}
      <AdminHeader
        title={t('shopAdmin.pageTitle')}
        actions={
          <Button
            size="sm"
            variant={showForm || editingId ? 'outline' : 'primary'}
            onClick={() => {
              if (showForm || editingId) {
                setEditingId(null); setShowForm(false); setForm(EMPTY_FORM); setImageFile(null); setImagePreview(null); setSetDrafts([])
              } else {
                setTab('items'); setShowForm(true)
              }
            }}
          >
            {showForm || editingId ? t('adminHeader.closeForm') : t('shopAdmin.newItem')}
          </Button>
        }
      />

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
            {error}
          </div>
        )}

        <nav className="flex flex-wrap gap-2 border-b border-gray-200" aria-label={t('shopAdmin.pageTitle')}>
          {([
            ['items', t('shopAdmin.tabItems', { count: items.length })],
            ['handout', t('shopAdmin.tabHandout', { count: handoutWaitingCount })],
            ['purchases', t('shopAdmin.tabPurchases')],
            ['balances', t('shopAdmin.tabBalances')],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`-mb-px px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                tab === key ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-500 hover:text-gray-800'
              } ${key === 'handout' && handoutWaitingCount > 0 && tab !== key ? 'text-amber-600' : ''}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* ── Create / Edit Form ── */}
        {tab === 'items' && (showForm || editingId) && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            {editingId ? t('shopAdmin.editItem') : t('shopAdmin.createItem')}
          </h2>
          {editingId && (
            <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
              Editing: <strong>{items.find(i => i.id === editingId)?.title}</strong>
            </div>
          )}
          <Card>
            <Card.Body>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('shopAdmin.itemTitle')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => handleFormChange('title', e.target.value)}
                    maxLength={100}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                    placeholder={t('shopAdmin.titlePlaceholder')}
                  />
                  {formErrors.title && (
                    <p className="text-red-500 text-xs mt-1">{formErrors.title}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description
                  </label>
                  <textarea
                    value={form.description}
                    onChange={(e) => handleFormChange('description', e.target.value)}
                    maxLength={500}
                    rows={2}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                    placeholder={t('shopAdmin.shortDescPlaceholder')}
                  />
                  {formErrors.description && (
                    <p className="text-red-500 text-xs mt-1">{formErrors.description}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Details (collapsible — shown to students)
                  </label>
                  <textarea
                    value={form.details}
                    onChange={(e) => handleFormChange('details', e.target.value)}
                    rows={3}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                    placeholder={t('shopAdmin.detailsPlaceholder')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('shopAdmin.commodityType')}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['standard', 'blindbox', 'physical', 'physical_blindbox', 'music_track'] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => handleFormChange('commodity_type', type)}
                        className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 transition-colors ${
                          form.commodity_type === type
                            ? type === 'blindbox' ? 'border-purple-500 bg-purple-50 text-purple-700'
                              : type === 'physical' ? 'border-amber-500 bg-amber-50 text-amber-700'
                              : type === 'physical_blindbox' ? 'border-rose-500 bg-rose-50 text-rose-700'
                              : type === 'music_track' ? 'border-yellow-600 bg-yellow-50 text-yellow-800'
                              : 'border-primary-500 bg-primary-50 text-primary-700'
                            : 'border-gray-200 text-gray-500 hover:border-gray-300'
                        }`}
                      >
                        {type === 'standard' ? '🎁 Standard'
                          : type === 'blindbox' ? '🎲 Blind Box'
                          : type === 'physical' ? '📦 Physical'
                          : type === 'music_track' ? '🎵 Music Track'
                          : '📦🎲 Physical Box'}
                      </button>
                    ))}
                  </div>
                  {form.commodity_type === 'blindbox' && (
                    <p className="text-xs text-purple-600 mt-1">Students draw one set at a time. Each set is a group of images revealed together. Define sets below.</p>
                  )}
                  {form.commodity_type === 'physical' && (
                    <p className="text-xs text-amber-600 mt-1">You will receive an in-app notification when a student redeems this item.</p>
                  )}
                  {form.commodity_type === 'physical_blindbox' && (
                    <p className="text-xs text-rose-600 mt-1">Student gets a random image from the pool (each claimed once) AND you get notified to ship the physical item.</p>
                  )}
                  {/* Music file field */}
                  {form.commodity_type === 'music_track' && (
                    <div className="mt-3">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Music Filename <span className="text-red-500">*</span>
                        <span className="text-gray-400 font-normal ml-1">(file must exist in /public/music/)</span>
                      </label>
                      <input
                        type="text"
                        value={form.music_file}
                        onChange={e => handleFormChange('music_file', e.target.value)}
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                        placeholder="e.g. chill-beats.mp3"
                      />
                      <p className="text-xs text-amber-600 mt-1">Students who buy this track will hear it in their music player. Upload the MP3 to /public/music/ first.</p>
                    </div>
                  )}
                </div>

                {/* Draws per redemption hidden for set-based boxes — sets define the group size */}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {t('shopAdmin.category')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { value: 'other', label: '🎁 Other' },
                      ] as const).map(({ value, label }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => handleCategoryChange(value)}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold border-2 transition-colors ${
                            form.category === value
                              ? 'border-primary-500 bg-primary-50 text-primary-700'
                              : 'border-gray-200 text-gray-500 hover:border-gray-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {formErrors.category && (
                      <p className="text-red-500 text-xs mt-1">{formErrors.category}</p>
                    )}
                  </div>

                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {t('shopAdmin.costPoints')} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      value={form.cost}
                      onChange={(e) => handleFormChange('cost', e.target.value)}
                      min={1}
                      max={10000}
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                      placeholder={t('shopAdmin.costPlaceholder')}
                    />
                    {formErrors.cost && (
                      <p className="text-red-500 text-xs mt-1">{formErrors.cost}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {form.commodity_type === 'physical_blindbox'
                        ? 'Total inventory (auto-computed from sets)'
                        : 'Quantity (blank = unlimited)'}
                    </label>
                    {form.commodity_type === 'physical_blindbox' ? (
                      <div className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 text-gray-500">
                        {setDrafts.some(s => s.quantity !== '')
                          ? `${setDrafts.reduce((sum, s) => sum + (s.quantity !== '' ? parseInt(s.quantity, 10) || 0 : 0), 0)} total items`
                          : 'Set per-set quantities below'}                      </div>
                    ) : (
                      <input
                        type="number"
                        value={form.quantity}
                        onChange={(e) => handleFormChange('quantity', e.target.value)}
                        min={1}
                        max={9999}
                        className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                        placeholder={t('shopAdmin.unlimited')}
                      />
                    )}
                    {formErrors.quantity && (
                      <p className="text-red-500 text-xs mt-1">{formErrors.quantity}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('shopAdmin.imageOptional')}
                  </label>
                  {imagePreview ? (
                    <div className="flex items-start gap-3">
                      <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-gray-200 shrink-0">
                        <img
                          src={imagePreview}
                          alt="Item preview"
                          className="w-full h-full object-contain bg-gray-50"
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <p className="text-xs text-gray-500">{t('shopAdmin.currentImage')}</p>
                        <button
                          type="button"
                          onClick={clearImage}
                          className="px-2 py-1 bg-red-500 text-white text-xs rounded-lg hover:bg-red-600 w-fit"
                        >
                          {t('shopAdmin.remove')}
                        </button>
                        <label htmlFor="shop-item-image" className="cursor-pointer px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-lg hover:bg-gray-200 w-fit">
                          {t('shopAdmin.replace')}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageChange}
                            className="hidden"
                            id="shop-item-image"
                          />
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageChange}
                        className="hidden"
                        id="shop-item-image"
                      />
                      <label htmlFor="shop-item-image" className="cursor-pointer">
                        <div className="text-3xl mb-1">📸</div>
                        <div className="text-sm text-gray-600">{t('shopAdmin.clickToUpload')}</div>
                      </label>
                    </div>
                  )}
                  {formErrors.image_url && (
                    <p className="text-red-500 text-xs mt-1">{formErrors.image_url}</p>
                  )}
                </div>

                {/* Blind box draw sets */}
                {(form.commodity_type === 'blindbox' || form.commodity_type === 'physical_blindbox') && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-sm font-medium text-gray-700">
                        {form.commodity_type === 'physical_blindbox' ? 'Inventory Sets' : 'Draw Sets'} <span className="text-red-500">*</span>
                        <span className="text-gray-400 font-normal ml-1 text-xs">
                          {form.commodity_type === 'physical_blindbox'
                            ? '— each set is a physical item; set quantity = copies in stock'
                            : '— each draw reveals all images in one randomly selected set'}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={addSet}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors"
                      >
                        + Add Set
                      </button>
                    </div>

                    {setDrafts.length === 0 && (
                      <div className="border-2 border-dashed border-purple-200 rounded-xl p-6 text-center text-sm text-purple-400">
                        No sets yet. Click "Add Set" to create your first draw set.
                      </div>
                    )}

                    <div className="space-y-4">
                      {setDrafts.map((draft, si) => (
                        <div key={draft.tempId} className="border border-purple-200 rounded-xl p-4 bg-purple-50/50">
                          {/* Set header */}
                          <div className="flex items-center gap-2 mb-3">
                            <span className="text-purple-500 font-bold text-sm">#{si + 1}</span>
                            <input
                              type="text"
                              value={draft.name}
                              onChange={e => updateSetName(draft.tempId, e.target.value)}
                              className="flex-1 border border-purple-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 bg-white"
                              placeholder={t('shopAdmin.setNamePlaceholder')}
                            />
                            {form.commodity_type === 'physical_blindbox' && (
                              <div className="flex items-center gap-1 shrink-0">
                                <label className="text-xs text-gray-500 whitespace-nowrap">{t('shopAdmin.qtyInStock')}</label>
                                <input
                                  type="number"
                                  value={draft.quantity}
                                  onChange={e => updateSetQuantity(draft.tempId, e.target.value)}
                                  min={0}
                                  max={9999}
                                  className="w-16 border border-purple-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 bg-white text-center"
                                  placeholder="0"
                                  title="How many physical copies of this set are available"
                                />
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => removeSet(draft.tempId)}
                              className="text-xs px-2 py-1 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 shrink-0"
                            >
                              {t('shopAdmin.removeSet')}
                            </button>
                          </div>

                          {/* Existing images */}
                          {draft.existingImages.length > 0 && (
                            <div className="mb-2">
                              <p className="text-xs text-gray-500 mb-1">{t('shopAdmin.savedImages')}</p>
                              <div className="grid grid-cols-5 gap-1.5">
                                {draft.existingImages.map(img => {
                                  const removed = draft.removedImageIds.includes(img.id)
                                  return (
                                    <div key={img.id} className={`relative aspect-square rounded-lg overflow-hidden border ${removed ? 'border-red-300 opacity-40' : 'border-purple-200'}`}>
                                      <img src={img.image_url} alt="" className="w-full h-full object-cover" />
                                      {removed ? (
                                        <button
                                          type="button"
                                          onClick={() => toggleRemoveExistingImage(draft.tempId, img.id)}
                                          className="absolute inset-0 flex items-center justify-center bg-red-100/80 text-red-600 text-[10px] font-semibold"
                                        >
                                          Undo
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => toggleRemoveExistingImage(draft.tempId, img.id)}
                                          className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center hover:bg-red-600"
                                        >
                                          ×
                                        </button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}

                          {/* New image previews */}
                          {draft.newPreviews.length > 0 && (
                            <div className="mb-2">
                              <p className="text-xs text-gray-500 mb-1">{t('shopAdmin.newImages')}</p>
                              <div className="grid grid-cols-5 gap-1.5">
                                {draft.newPreviews.map((url, i) => (
                                  <div key={i} className="relative aspect-square rounded-lg overflow-hidden border border-purple-300">
                                    <img src={url} alt="" className="w-full h-full object-cover" />
                                    <button
                                      type="button"
                                      onClick={() => removeNewImageFromSet(draft.tempId, i)}
                                      className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center hover:bg-red-600"
                                    >
                                      ×
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Add images to this set */}
                          <label
                            htmlFor={`set-images-${draft.tempId}`}
                            className="cursor-pointer flex items-center gap-2 text-xs text-purple-600 hover:text-purple-800 mt-1"
                          >
                            <span className="text-base">🖼️</span>
                            <span>{t('shopAdmin.addImagesToSet')}</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              id={`set-images-${draft.tempId}`}
                              className="hidden"
                              onChange={e => {
                                addImagesToSet(draft.tempId, Array.from(e.target.files ?? []))
                                e.target.value = ''
                              }}
                            />
                          </label>

                          <p className="text-[10px] text-purple-400 mt-1">
                            {draft.existingImages.filter(img => !draft.removedImageIds.includes(img.id)).length + draft.newFiles.length} image(s) in this set
                            {form.commodity_type === 'physical_blindbox' && (
                              <span className="ml-2 text-orange-500 font-semibold">
                                · {draft.quantity || '0'} physical {parseInt(draft.quantity || '0', 10) === 1 ? 'copy' : 'copies'} in stock
                              </span>
                            )}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-3">
                  <Button type="submit" disabled={submitting || uploadingImage || uploadingBlindbox}>
                    {uploadingBlindbox ? t('shopAdmin.uploadingImages') : uploadingImage ? t('shopAdmin.uploadingImage') : submitting ? t('status.saving') : editingId ? t('shopAdmin.saveChanges') : t('shopAdmin.createItemBtn')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => { setEditingId(null); setShowForm(false); setForm(EMPTY_FORM); setImageFile(null); setImagePreview(null); setSetDrafts([]) }}
                  >
                    {t('action.cancel')}
                  </Button>
                </div>
              </form>
            </Card.Body>
          </Card>
        </section>

        )}

        {/* ── Item List ── */}
        {tab === 'items' && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4">{t('shopAdmin.items')}</h2>
          {items.length === 0 ? (
            <Card>
              <Card.Body>
                <p className="text-center text-gray-500 py-6">{t('shopAdmin.noItems')}</p>
              </Card.Body>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {/* ── Room Backgrounds cluster card ── */}
              {roomBgs.length > 0 && (
                <div className="group bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:border-primary-200 cursor-pointer flex flex-col"
                  onClick={() => setShowRoomBrowse(true)}>
                  <div className="relative w-full aspect-square bg-gray-50 overflow-hidden">
                    <div className="grid grid-cols-2 w-full h-full">
                      {roomBgs.slice(0, 4).map((bg, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={bg.image_url} alt={bg.name} className="w-full h-full object-cover" />
                      ))}
                    </div>
                    <div className="absolute top-1.5 left-1.5 bg-white/90 text-primary-700 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">🏠 {roomBgs.length}</div>
                  </div>
                  <div className="p-2"><p className="font-semibold text-xs">{t('shop.roomBackgrounds')}</p><p className="text-gray-400 text-[10px]">{t('shopAdmin.clickToBrowse')}</p></div>
                </div>
              )}
              {/* ── Book Covers cluster card ── */}
              {bookSkins.length > 0 && (
                <div className="group bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:border-amber-200 cursor-pointer flex flex-col"
                  onClick={() => setShowBookBrowse(true)}>
                  <div className="relative w-full aspect-square bg-amber-50 overflow-hidden">
                    <div className="grid grid-cols-2 w-full h-full">
                      {bookSkins.slice(0, 4).map((s, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={s.image_url} alt={s.name} className="w-full h-full object-cover" />
                      ))}
                    </div>
                    <div className="absolute top-1.5 left-1.5 bg-white/90 text-amber-700 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">📖 {bookSkins.length}</div>
                  </div>
                  <div className="p-2"><p className="font-semibold text-xs">{t('shop.bookCovers')}</p><p className="text-gray-400 text-[10px]">{t('shopAdmin.clickToBrowse')}</p></div>
                </div>
              )}
              {/* ── Challenge Rooms cluster card ── */}
              {challengeRooms.length > 0 && (
                <div className="group bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:border-sky-200 cursor-pointer flex flex-col"
                  onClick={() => setShowChallengeRoomBrowse(true)}>
                  <div className="relative w-full aspect-square bg-sky-50 overflow-hidden">
                    <div className="grid grid-cols-2 w-full h-full">
                      {challengeRooms.slice(0, 4).map((r, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={r.room_url} alt={r.name} className="w-full h-full object-cover" />
                      ))}
                    </div>
                    <div className="absolute top-1.5 left-1.5 bg-white/90 text-sky-700 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">🪟 {challengeRooms.length}</div>
                  </div>
                  <div className="p-2"><p className="font-semibold text-xs">{t('shop.challengeRooms')}</p><p className="text-gray-400 text-[10px]">{t('shopAdmin.clickToBrowse')}</p></div>
                </div>
              )}
              {/* ── Challenge Books cluster card ── */}
              {bookBundles.length > 0 && (
                <div className="group bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 hover:border-rose-200 cursor-pointer flex flex-col"
                  onClick={() => setShowBundleBrowse(true)}>
                  <div className="relative w-full aspect-square bg-rose-50 overflow-hidden">
                    <div className="grid grid-cols-2 w-full h-full">
                      {bookBundles.slice(0, 4).map((b, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={b.cover_url} alt={b.name} className="w-full h-full object-cover" />
                      ))}
                    </div>
                    <div className="absolute top-1.5 left-1.5 bg-white/90 text-rose-700 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">📚 {bookBundles.length}</div>
                  </div>
                  <div className="p-2"><p className="font-semibold text-xs">{t('shop.challengeBooks')}</p><p className="text-gray-400 text-[10px]">{t('shopAdmin.clickToBrowse')}</p></div>
                </div>
              )}
              {items.filter(item => {
                // Exclusion from this grid is what puts an item in a folder.
                const roomIds = new Set(roomBgs.map(bg => bg.shop_item_id))
                const bookIds = new Set(bookSkins.map(s => s.shop_item_id))
                const crIds = new Set(challengeRooms.map(r => r.shop_item_id))
                const btpIds = new Set(bookBundles.map(b => b.shop_item_id))
                return !roomIds.has(item.id) && !bookIds.has(item.id)
                  && !crIds.has(item.id) && !btpIds.has(item.id)
              }).map((item) => {
                const isBlindbox = item.commodity_type === 'blindbox' || item.commodity_type === 'physical_blindbox'
                const isPhysical = item.commodity_type === 'physical'
                const isPhysicalBlindbox = item.commodity_type === 'physical_blindbox'
                return (
                  <div
                    key={item.id}
                    className={`group bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 flex flex-col ${!item.is_active ? 'opacity-50' : ''}`}
                  >
                    {/* Image area */}
                    <div className="relative w-full aspect-square bg-gray-50 overflow-hidden">
                      {isBlindbox ? (
                        item.image_url ? (
                          <div className="relative w-full h-full">
                            <img src={item.image_url} alt={item.title} className="w-full h-full object-cover" />
                            <div className="absolute bottom-1 right-1 bg-purple-600/80 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded-full">
                              🎁 Mystery
                            </div>
                          </div>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-purple-100 to-purple-200">
                            <span className="text-7xl select-none">🎁</span>
                          </div>
                        )
                      ) : isPhysical ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-amber-50 to-amber-100">
                          {item.image_url ? (
                            <img src={item.image_url} alt={item.title} className="w-full h-full object-cover" />
                          ) : (
                            <>
                              <span className="text-4xl mb-1">📦</span>
                              <span className="text-xs font-semibold text-amber-600">{t('shop.catPhysicalPrize')}</span>
                            </>
                          )}
                        </div>
                      ) : (
                        item.image_url ? (
                          <img src={item.image_url} alt={item.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-4xl select-none">🎁</div>
                        )
                      )}
                      {!item.is_active && (
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <span className="bg-white text-gray-800 text-xs font-semibold px-3 py-1 rounded-full">{t('shopAdmin.inactive')}</span>
                        </div>
                      )}
                    </div>

                    {/* Card body */}
                    <div className="p-3 flex flex-col flex-1">
                      {/* Commodity badge */}
                      {(isBlindbox || isPhysical) && (
                        <div className="mb-1">
                          {isPhysicalBlindbox ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded-full">📦🎲 Physical Box</span>
                          ) : isBlindbox ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">🎁 Blind Box</span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">📦 Physical</span>
                          )}
                        </div>
                      )}
                      <h3 className="font-semibold text-gray-900 text-sm leading-snug mb-0.5 line-clamp-2">{item.title}</h3>
                      {item.description && (
                        <p className="text-gray-500 text-xs line-clamp-2 mb-1">{item.description}</p>
                      )}
                      <div className="mt-auto pt-2 flex items-center justify-between gap-1">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-primary-600 font-bold text-sm">
                            {item.cost}<span className="text-gray-400 font-normal text-xs ml-0.5">pts</span>
                            {!isPhysicalBlindbox && item.quantity !== null && (
                              <span className="text-gray-400 font-normal text-xs ml-1">· {item.quantity} max</span>
                            )}
                          </span>
                          {isPhysicalBlindbox && physicalBlindboxInventory[item.id] !== undefined && (
                            <div className="flex items-center gap-1">
                              {physicalBlindboxInventory[item.id].remaining === 0 ? (
                                <span className="text-[10px] font-semibold text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full">
                                  🚫 Sold out
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                  📦 {physicalBlindboxInventory[item.id].remaining} left
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleEdit(item)}
                            className="text-xs font-semibold px-2 py-1 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                          >
                            Edit
                          </button>
                          {item.is_active ? (
                            <button
                              onClick={() => handleDeactivate(item.id)}
                              className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                            >
                              Off
                            </button>
                          ) : (
                            <button
                              onClick={() => handleReactivate(item.id)}
                              className="text-xs font-semibold px-2 py-1 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                            >
                              On
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(item.id)}
                            className="text-xs font-semibold px-2 py-1 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                            title="Permanently delete"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        )}

        {/* ── Physical prizes waiting to be handed out ── */}
        {tab === 'handout' && (() => {
          const waiting = redemptions
            .filter((r) =>
              !r.refunded_at &&
              !r.handed_out_at &&
              (r.item_commodity_type === 'physical' || r.item_commodity_type === 'physical_blindbox'))
            .sort((a, b) => new Date(a.redeemed_at).getTime() - new Date(b.redeemed_at).getTime())
          return (
            <section>
              <h2 className="text-lg font-bold text-gray-900 mb-1">
                {t('shop.handoutTitle', { count: waiting.length })}
              </h2>
              <p className="text-sm text-gray-500 mb-4">
                {handoutSupported ? t('shop.handoutHint') : t('shop.handoutNeedsMigration')}
              </p>
              <Card>
                <Card.Body>
                  {waiting.length === 0 ? (
                    <p className="text-center text-gray-500 py-4">{t('shop.handoutNone')}</p>
                  ) : (
                    <ul className="divide-y divide-gray-50">
                      {waiting.map((r) => (
                        <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                          {r.blindbox_image_url ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={r.blindbox_image_url} alt="" className="w-10 h-10 object-cover rounded-lg border border-gray-200 flex-shrink-0" />
                          ) : (
                            <span className="w-10 h-10 flex items-center justify-center rounded-lg bg-amber-50 flex-shrink-0">📦</span>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900 truncate">{r.student_name}</div>
                            <div className="text-gray-600 truncate">{r.item_title}</div>
                          </div>
                          <span className="text-gray-400 text-xs whitespace-nowrap">
                            {new Date(r.redeemed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                          <button
                            disabled={!handoutSupported || handingOut === r.id}
                            onClick={() => handleHandout(r.id, true)}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            {handingOut === r.id ? '…' : t('shop.handoutMark')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card.Body>
              </Card>
            </section>
          )
        })()}

        {/* ── Redemption Log ── */}
        {tab === 'purchases' && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4">{t('shopAdmin.redemptions')}</h2>
          <Card>
            <Card.Body>
              {redemptions.length === 0 ? (
                <p className="text-center text-gray-500 py-6">{t('shopAdmin.noRedemptions')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-gray-100">
                        <th className="pb-2 pr-4 font-medium">Student</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.colItem')}</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.colPrize')}</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.colPoints')}</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.colDate')}</th>
                        <th className="pb-2 font-medium"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {redemptions.map((r) => (
                        <tr key={r.id} className={r.refunded_at ? 'opacity-50' : ''}>
                          <td className="py-2 pr-4 font-medium text-gray-900">
                            {r.student_name}
                          </td>
                          <td className="py-2 pr-4 text-gray-700">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={r.refunded_at ? 'line-through text-gray-400' : ''}>{r.item_title}</span>
                              {r.refunded_at && (
                                <span className="text-[10px] font-semibold bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full">{t('shop.refunded')}</span>
                              )}
                              {!r.refunded_at && r.item_commodity_type === 'blindbox' && (
                                <span className="text-[10px] font-semibold bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full">🎁 Blind Box</span>
                              )}
                              {!r.refunded_at && r.item_commodity_type === 'physical_blindbox' && (
                                <span className="text-[10px] font-semibold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded-full">📦🎲 Physical Box</span>
                              )}
                              {!r.refunded_at && r.item_commodity_type === 'physical' && (
                                <span className="text-[10px] font-semibold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">📦 Physical</span>
                              )}
                              {!r.refunded_at && r.handed_out_at && (
                                <button
                                  type="button"
                                  disabled={handingOut === r.id}
                                  onClick={() => handleHandout(r.id, false)}
                                  title={t('shop.handoutUndo')}
                                  className="text-[10px] font-semibold bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full hover:bg-green-200 disabled:opacity-50"
                                >
                                  ✓ {t('shop.handedOut')}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2 pr-4">
                            {r.blindbox_image_url ? (
                              <a href={r.blindbox_image_url} target="_blank" rel="noopener noreferrer" className="relative block w-10 h-10">
                                <img
                                  src={r.blindbox_image_url}
                                  alt="Prize"
                                  className={`w-10 h-10 object-cover rounded-lg border border-gray-200 hover:opacity-80 transition-opacity ${r.refunded_at ? 'opacity-40 grayscale' : ''}`}
                                  title="Click to view full size"
                                />
                              </a>
                            ) : (
                              <span className="text-gray-300 text-xs">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-4 text-primary-600 font-semibold">
                            -{r.points_spent}
                          </td>
                          <td className="py-2 pr-4 text-gray-500">
                            {new Date(r.redeemed_at).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-2">
                            {r.refunded_at ? (
                              <span className="text-xs text-gray-400 italic">—</span>
                            ) : (
                              <button
                                disabled={refunding === r.id}
                                onClick={() => handleRefund(r.id, r.points_spent, r.student_name)}
                                className="text-xs font-semibold px-2 py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                title={`Refund ${r.points_spent} pts to ${r.student_name}`}
                              >
                                {refunding === r.id ? '…' : 'Refund'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card.Body>
          </Card>
        </section>

        )}

        {/* ── Student Balances ── */}
        {tab === 'balances' && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-2">{t('shopAdmin.balances')}</h2>
          <p className="text-sm text-gray-500 mb-4">
            Spendable balance = total earned (never reduced) − total spent on redemptions
          </p>
          <Card>
            <Card.Body>
              {studentBalances.length === 0 ? (
                <p className="text-center text-gray-500 py-6">{t('shopAdmin.noStudents')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-gray-500 border-b border-gray-100">
                        <th className="pb-2 pr-4 font-medium">Student</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.totalEarned')}</th>
                        <th className="pb-2 pr-4 font-medium">{t('shopAdmin.totalSpent')}</th>
                        <th className="pb-2 font-medium">{t('shopAdmin.spendable')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {studentBalances.map((s) => (
                        <tr key={s.user_id}>
                          <td className="py-2 pr-4 font-medium text-gray-900">
                            {s.student_name}
                          </td>
                          <td className="py-2 pr-4 text-gray-700">{s.total_earned}</td>
                          <td className="py-2 pr-4 text-gray-700">{s.total_spent}</td>
                          <td className="py-2 font-bold text-primary-600">
                            {s.spendable_balance}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card.Body>
          </Card>
        </section>
        )}
      </main>
    </div>
  )
}
