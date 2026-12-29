import 'server-only'

import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { matchGooglePlace } from '@/lib/places/match-place'
import { ensurePlaceId } from '@/lib/supabase/admin'
import type { LinkMemoShopDeps } from './link-core'
import { readShopFieldsGate } from './read-open'
import { fetchShopData } from './shop-data'

const UNIQUE_VIOLATION = '23505'

/**
 * `link-core.ts` の実体の依存。client は要求ごとに作った物・`userId` は検証済みの利用者の物だけ(絞りは `user_id` の条件と RLS の 2 枚)。
 * 共有の places へは、照らしが返した識別子だけを用途限定の関数(`ensurePlaceId`)に渡す。
 */
export function createLinkMemoShopDeps(supabase: SupabaseClient<Database>, userId: string): LinkMemoShopDeps {
  return {
    readGate: () => readShopFieldsGate(supabase),
    readRow: async (savedPlaceId) => {
      const { data, error } = await supabase
        .from('saved_places')
        .select('shop_id, shop_latitude, google_checked_at, places(google_place_id)')
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
        .maybeSingle()
      if (error !== null) return { ok: false }
      if (data === null) return { ok: true, row: null }
      return {
        ok: true,
        row: {
          googlePlaceId: data.places?.google_place_id ?? null,
          shopDataId: data.shop_id === null ? null : String(data.shop_id),
          hasShopLocation: data.shop_latitude !== null,
          googleCheckedAt: data.google_checked_at,
        },
      }
    },
    fetchShop: (shopDataId) => fetchShopData(supabase, shopDataId),
    match: matchGooglePlace,
    ensurePlaceId,
    linkRow: async ({ savedPlaceId, placeId }) => {
      const { data, error } = await supabase
        .from('saved_places')
        .update({ place_id: placeId })
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
        .is('place_id', null)
        .select('id')
      if (error !== null) return { ok: false, conflict: error.code === UNIQUE_VIOLATION }
      return { ok: true, linked: data.length > 0 }
    },
    markChecked: async (savedPlaceId) => {
      // 失敗は見ない(次に開いた時に、もう一度引くだけ)
      await supabase
        .from('saved_places')
        .update({ google_checked_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
    },
    now: Date.now,
  }
}
