import { runResolveMemoGooglePlaceId } from '@/lib/memo-shop/link-core'
import { createLinkMemoShopDeps } from '@/lib/memo-shop/link-deps'
import { handleMobileApi } from '@/lib/mobile-api/handle'

/**
 * mobile のメモ型の画面の、店データの店と Google の店の結びつけ(harema#454)。Server Action `resolveMemoGooglePlaceId` と同じ核を通る。
 * 本文は `{ savedPlaceId }`(保存した行)か `{ shopDataId }`(保存の前。何も書かない)。戻り: 形の違い 400・ほかは 200。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, async ({ user, supabase, body }) => {
    const result = await runResolveMemoGooglePlaceId(body, () => createLinkMemoShopDeps(supabase, user.id))
    return { status: !result.ok && result.reason === 'invalid_input' ? 400 : 200, body: result }
  })
}
