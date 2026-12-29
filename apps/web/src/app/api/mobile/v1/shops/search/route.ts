import { handleMobileApi } from '@/lib/mobile-api/handle'
import { runShopSearch } from '@/lib/shops/search-core'
import { createShopSearchDeps } from '@/lib/shops/search-deps'

/**
 * mobile の、店のデータからの候補の検索。web の `/api/shops/search` と同じ核(`runShopSearch`)を通る。
 * Bearer の ID トークンが検証を通った後にだけ本文を読み、同意を確かめてから検索の関数に字を渡す。
 * 戻り: 成功 200・形の違い 400・未同意 403 `{ ok: false, reason: 'consent_required' }`・失敗 500。字は URL・ログ・DB に残さない。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, ({ supabase, body }) => runShopSearch(body, createShopSearchDeps(supabase)))
}
