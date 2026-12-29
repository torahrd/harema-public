import 'server-only'

import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EditMemoShopDeps } from './edit-core'

const DB_TIMEOUT_MS = 5_000

/**
 * `edit-core.ts` の web の実体の依存。client は要求ごとに作った物・`userId` は検証済みの利用者の物だけ。
 * 絞りは `user_id` の条件と RLS の 2 枚。無効なログインは、呼ぶ前の `getVerifiedUser()` が止めている。
 */
export function createEditMemoShopDeps(supabase: SupabaseClient<Database>, userId: string): EditMemoShopDeps {
  return {
    update: async ({ savedPlaceId, change }) => {
      const { data, error, status } = await supabase
        .from('saved_places')
        .update(change)
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
        .select('id')
        .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS))
      if (error !== null) return { ok: false, code: error.code, status }
      return { ok: true, found: data.length > 0 }
    },
    read: async (savedPlaceId) => {
      const { data, error, status } = await supabase
        .from('saved_places')
        .select('status, memo, source_text, source_title')
        .eq('user_id', userId)
        .eq('id', savedPlaceId)
        .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS))
        .maybeSingle()
      if (error !== null) return { ok: false, code: error.code, status }
      return { ok: true, row: data }
    },
    whyMissing: async () => 'not_found',
  }
}
