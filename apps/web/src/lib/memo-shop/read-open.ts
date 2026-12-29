import 'server-only'

import type { Database } from '@harema/supabase/types'
import type { SupabaseClient } from '@supabase/supabase-js'

const ABORT_AFTER_MS = 5_000

/** 店の名前などを書ける人か(DB の `shop_fields_open()`)。読めない・投げた・形の違いは `failed`。 */
export type ShopFieldsGate = 'open' | 'closed' | 'failed'

/** 門の 3 つの答え。`client` は要求ごとに作った本人の client(RLS の下)。投げない。 */
export async function readShopFieldsGate(supabase: SupabaseClient<Database>): Promise<ShopFieldsGate> {
  try {
    const { data, error } = await supabase
      .rpc('shop_fields_open')
      .abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null || typeof data !== 'boolean') return 'failed'
    return data ? 'open' : 'closed'
  } catch {
    return 'failed'
  }
}

/** 改定に同意していて、店の名前などを書けるか(harema#454)。画面が読む口。読めない時は false。 */
export async function readShopFieldsOpen(supabase: SupabaseClient<Database>): Promise<boolean> {
  return (await readShopFieldsGate(supabase)) === 'open'
}
