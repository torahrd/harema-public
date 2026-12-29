import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { z } from 'zod'
import { matchGooglePlace } from './match-place'
import { runNameFill, type NameFillDeps } from './name-fill-core'

/** 同時に確かめる保存した店の数。 */
const CONCURRENCY = 4

/** `claim_shop_name_checks` の 1 行。番号は、JS の数で誤差の出ない範囲だけを受ける(`z.int()`)。 */
const claimRowsSchema = z.array(
  z.object({
    saved_place_id: z.string(),
    google_place_id: z.string(),
    shop_id: z.int(),
    shop_name: z.string(),
    latitude: z.number(),
    longitude: z.number(),
  }),
)

/** 実物の依存。DB は渡された本人の client の RPC 2 つだけ、Google は `matchGooglePlace` だけ(店データの名前と座標だけを渡す)。 */
function liveNameFillDeps(supabase: SupabaseClient<Database>): NameFillDeps {
  return {
    claim: async () => {
      const { data, error } = await supabase.rpc('claim_shop_name_checks')
      if (error) throw error
      return claimRowsSchema.parse(data).map((row) => ({
        savedPlaceId: row.saved_place_id,
        googlePlaceId: row.google_place_id,
        shopId: row.shop_id,
        name: row.shop_name,
        latitude: row.latitude,
        longitude: row.longitude,
      }))
    },
    match: matchGooglePlace,
    finish: async (savedPlaceId, shopId) => {
      const { data, error } = await supabase.rpc('finish_shop_name_check', {
        p_saved_place_id: savedPlaceId,
        p_shop_id: shopId,
      })
      if (error) throw error
      return data
    },
  }
}

/**
 * 本人の、名前の無い保存した店に、店データの名前・ジャンル・場所を付ける(harema#454)。応答を送った後に呼ぶ(`next/server` の `after()`)。
 * `supabase` は要求ごとに作った本人の client(管理権限の鍵を使わない)。誰のどの店を・何軒まで確かめるか・同意の門・1 日の上限は、DB の関数が決める。
 * 投げない。ログは件数だけの 1 行で、確かめる店が無かった時は出さない(誤りの本文も出さない)。
 */
export async function fillShopNames(supabase: SupabaseClient<Database>): Promise<void> {
  const result = await runNameFill(liveNameFillDeps(supabase), { concurrency: CONCURRENCY })
  if (result.places === 0 && !result.stopped) return
  console.log(
    `places.name_fill places=${result.places} calls=${result.calls} filled=${result.filled} unmatched=${result.unmatched} failed=${result.failed} stopped=${result.stopped}`,
  )
}
