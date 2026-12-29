/**
 * 公開の店データの 1 店を引く(DB の `get_shop`・harema#454)。`get_shop` を足すのは別の migration なので、生成の型に無い間も通るよう、
 * 型を合わせる所をここの 1 か所に限る。戻りは Zod で読み、誤り・関数が無い・形の違いは `ok: false`、店が無い(0 行)は `shop: null`。
 */
import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export type ShopData = {
  shopName: string
  genre: string | null
  area: string | null
  latitude: number
  longitude: number
}
export type FetchShopDataResult = { ok: true; shop: ShopData | null } | { ok: false }

type ShopDataClient = {
  rpc(
    name: 'get_shop',
    args: { p_shop_id: string },
  ): PromiseLike<{ data: unknown; error: { code?: string } | null }>
}

const shopRowsSchema = z
  .array(
    z.object({
      shop_name: z.string().min(1),
      genre: z.string().min(1).nullable(),
      area: z.string().min(1).nullable(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }),
  )
  .max(1)

/** `client` は要求ごとに作った本人の client(RLS の下)。`shopDataId` は `shopDataIdSchema` を通した 10 進の文字。投げない。 */
export async function fetchShopData(
  supabase: SupabaseClient<Database>,
  shopDataId: string,
): Promise<FetchShopDataResult> {
  try {
    const { data, error } = await (supabase as unknown as ShopDataClient).rpc('get_shop', { p_shop_id: shopDataId })
    if (error !== null) return { ok: false }
    const rows = shopRowsSchema.safeParse(data)
    if (!rows.success) return { ok: false }
    const row = rows.data[0]
    if (row === undefined) return { ok: true, shop: null }
    return {
      ok: true,
      shop: {
        shopName: row.shop_name,
        genre: row.genre,
        area: row.area,
        latitude: row.latitude,
        longitude: row.longitude,
      },
    }
  } catch {
    return { ok: false }
  }
}
