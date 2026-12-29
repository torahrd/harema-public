import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import type { ShopSearchDeps } from './search-core'

/** DB の 1 回の締切。2 回合わせても、iPhone の通信の締切(10 秒)に収まる。 */
const RPC_TIMEOUT_MS = 4_000

/**
 * `search-core.ts` の依存の実体。要求ごとに作った本人の client(RLS の下)を受け取る(module scope に置かない)。
 * `rpc` は POST のまま使う(`get: true` にすると、書いた字が URL に載り、途中のログに残る)。secret key の client は使わない。
 */
export function createShopSearchDeps(supabase: SupabaseClient<Database>): ShopSearchDeps {
  return {
    readOpen: async () =>
      await supabase.rpc('shop_fields_open').abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS)),
    search: async (query) =>
      await supabase.rpc('search_shops', { p_query: query }).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS)),
  }
}
