import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { claimPlaceImportRowSchema, saveImportedPlacesRowSchema } from '@harema/shared/validations'
import { upsertVerifiedPlace } from '@/lib/supabase/admin'
import type { ImportDeps } from './import-core'
import { fetchImportDetails } from './import-details'
import { readGate } from './resolve-place'

/** 権限なし。`claim_place_import` は、門が閉じている時にこの SQLSTATE で断る。 */
const INSUFFICIENT_PRIVILEGE = '42501'

/**
 * `import-core.ts` の依存の実体。要求ごとに作った client(`createUserSupabase()`・RLS の下)を受け取る(module scope に置かない)。
 * `userId` は核が検証済みの利用者から渡す物を写すだけ。secret key の client は `upsertVerifiedPlace` の中だけ。
 * 店の保存と追加は、DB の関数 `save_imported_places`(SECURITY INVOKER)だけを通る(表に直に書かない)。
 */
export function createImportDeps(supabase: SupabaseClient<Database>): ImportDeps {
  return {
    findSaved: async ({ userId, googlePlaceIds }) => {
      const { data, error } = await supabase
        .from('saved_places')
        .select('place_id, places!inner(google_place_id)')
        .eq('user_id', userId)
        .in('places.google_place_id', googlePlaceIds)
      if (error) return { ok: false }
      return {
        ok: true,
        // places と結べた行だけが返る(!inner)ので、place_id が null の行は無い(型のために落とす)
        rows: data.flatMap((row) =>
          row.place_id === null ? [] : [{ googlePlaceId: row.places.google_place_id, placeId: row.place_id }],
        ),
      }
    },
    readSharedGate: () => readGate(supabase),
    claim: async (count) => {
      const { data, error } = await supabase.rpc('claim_place_import', { p_count: count })
      if (error) return { ok: false, reason: error.code === INSUFFICIENT_PRIVILEGE ? 'closed' : 'failed' }
      const row = claimPlaceImportRowSchema.safeParse(data[0])
      if (!row.success) return { ok: false, reason: 'failed' }
      return { ok: true, granted: row.data.granted, reason: row.data.reason }
    },
    fetchDetails: fetchImportDetails,
    upsertVerifiedPlace,
    save: async ({ places, target }) => {
      const { data, error } = await supabase.rpc('save_imported_places', {
        p_places: places.map(({ placeId, memo, saved }) => ({ place_id: placeId, memo, saved })),
        p_target: target,
      })
      if (error) return { ok: false }
      const row = saveImportedPlacesRowSchema.safeParse(data[0])
      if (!row.success) return { ok: false }
      return {
        ok: true,
        newPlaceIds: row.data.new_place_ids,
        sharedPlaceIds: row.data.shared_place_ids,
        target: row.data.target,
      }
    },
  }
}
