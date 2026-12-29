import { after } from 'next/server'
import { handleMobileApi } from '@/lib/mobile-api/handle'
import { fillShopNames } from '@/lib/places/name-fill'
import { runMobileRefreshStale } from '@/lib/places/refresh-stale-core'
import { createMobileRefreshStaleDeps } from '@/lib/places/refresh-stale'

/**
 * mobile で、座標が消えた(29 日を超えた)保存の店を取り直す。web の `/map`・`/saved` の取り直しと同じ核を通る。
 * 本文は `scope`(`map` か `saved`)だけ。対象はサーバが Bearer の ID トークンの client(own-only RLS)で読んだ本人の行から選び、
 * 端末から来た ID では Google を呼ばない。取り直しを待って、取り直せた件数だけを返す(識別子・座標は返さない)。
 * Places は `fetchPlaceLocation`(mask は `id,location`)、書込は用途限定の `upsertVerifiedPlace` だけ。
 *
 * 200 を返した後に、名前の無い保存した店へ店データの名前を付ける(`fillShopNames`。web の `/memo` と同じ物)。応答は待たせず、形も変えない。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, async ({ supabase, body }) => {
    const result = await runMobileRefreshStale(body, createMobileRefreshStaleDeps(supabase))
    if (result.status === 200) after(() => fillShopNames(supabase))
    return result
  })
}
