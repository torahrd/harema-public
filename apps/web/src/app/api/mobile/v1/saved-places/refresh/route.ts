import { handleMobileApi } from '@/lib/mobile-api/handle'
import { runMobileRefreshStale } from '@/lib/places/refresh-stale-core'
import { createMobileRefreshStaleDeps } from '@/lib/places/refresh-stale'

/**
 * mobile で、座標が消えた(29 日を超えた)保存の店を取り直す。web の `/map`・`/saved` の取り直しと同じ核を通る。
 * 本文は `scope`(`map` か `saved`)だけ。対象はサーバが Bearer の ID トークンの client(own-only RLS)で読んだ本人の行から選び、
 * 端末から来た ID では Google を呼ばない。取り直しを待って、取り直せた件数だけを返す(識別子・座標は返さない)。
 * Places は `fetchPlaceLocation`(mask は `id,location`)、書込は用途限定の `upsertVerifiedPlace` だけ。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, async ({ supabase, body }) =>
    runMobileRefreshStale(body, createMobileRefreshStaleDeps(supabase)),
  )
}
