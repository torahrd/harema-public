import 'server-only'

import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { z } from 'zod'
import { fetchPlaceLocation } from '@/lib/places/details'
import { upsertVerifiedPlace } from '@/lib/supabase/admin'
import { runLinkMemoShop } from './link-core'
import { createLinkMemoShopDeps } from './link-deps'
import { readShopFieldsGate } from './read-open'
import type { SaveMemoShopDeps } from './save-core'
import { fetchShopData } from './shop-data'
import { runFillSourceTitle, type SourceTitleJob } from './title-core'
import { createFillSourceTitleDeps } from './title-deps'

const savedRowSchema = z.object({
  saved_place_id: z.uuid(),
  outcome: z.enum(['created', 'exists', 'already_saved']),
})

/**
 * `save-core.ts` の実体の依存。client は要求ごとに作った本人の物(RLS の下・module scope に置かない)。
 * 店の行とリストは DB の関数 `save_memo_shop`(SECURITY INVOKER)だけを通り、共有の places へは用途限定の関数だけで書く。
 */
export function createSaveMemoShopDeps(supabase: SupabaseClient<Database>): SaveMemoShopDeps {
  return {
    readGate: () => readShopFieldsGate(supabase),
    fetchShop: (shopDataId) => fetchShopData(supabase, shopDataId),
    fetchPlaceLocation,
    upsertVerifiedPlace,
    saveRow: async (row) => {
      const { data, error } = await supabase.rpc('save_memo_shop', {
        p_id: row.id,
        p_place_id: row.placeId,
        p_shop_id: row.shopDataId === null ? null : Number(row.shopDataId),
        p_shop_name: row.shopName,
        p_genre: row.genre,
        p_area: row.area,
        p_shop_latitude: row.shopLatitude,
        p_shop_longitude: row.shopLongitude,
        p_status: row.status,
        p_memo: row.memo,
        p_source_text: row.sourceText,
        p_source_title: row.sourceTitle,
        p_list_ids: row.listIds,
      })
      if (error !== null) return { ok: false, code: error.code, message: error.message }
      const saved = savedRowSchema.safeParse(data[0])
      if (!saved.success) return { ok: false, code: null, message: null }
      return { ok: true, id: saved.data.saved_place_id, outcome: saved.data.outcome }
    },
  }
}

/**
 * 保存・書き直しの応答の後の仕事(Google の店と結ぶ・出典の題を取る)。Server Action と受け口が同じ 1 か所を通る。仕事が無ければ何もしない。
 * 保存した後に題を取るのは、改定で足した取り扱いなので、改定に同意した人の分だけ(門が読めない時も取らない。結ぶ側は、中で門を見る)。
 * `supabase` はその要求の中で作った物、`userId` は検証済みの利用者の物。2 つの仕事は投げない(店名・URL・識別子をログに出さない)。
 */
export function scheduleMemoShopJobs(
  supabase: SupabaseClient<Database>,
  userId: string,
  jobs: { linkId: string | null; titleJob: SourceTitleJob | null },
): void {
  const { linkId, titleJob } = jobs
  if (linkId === null && titleJob === null) return
  after(() =>
    Promise.allSettled([
      linkId === null ? null : runLinkMemoShop(linkId, 'after_save', createLinkMemoShopDeps(supabase, userId)),
      titleJob === null
        ? null
        : readShopFieldsGate(supabase).then((gate) =>
            gate === 'open' ? runFillSourceTitle(titleJob, createFillSourceTitleDeps(supabase, userId)) : undefined,
          ),
    ]),
  )
}
