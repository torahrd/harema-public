import { resolveUnsavedPlaceInputSchema } from '@harema/shared/validations'
import { handleMobileApi } from '@/lib/mobile-api/handle'
import { resolveUnsavedPlace } from '@/lib/places/resolve-place'

/**
 * mobile の、保存していない店(検索・共有から一時リストに入れる店)の実在の確かめ。Server Action `resolveUnsavedPlace` と同じ関数
 * (`lib/places/resolve-place.ts`)だけを通る: 門と同意の確かめ → Places → places の書込(用途限定の関数だけ)の順で、
 * **門が閉じている・今の改定に未同意の時は Places を呼ばず places に書かない**。認可は `handleMobileApi` が確かめた ID トークン
 * (署名・iss・aud・期限・失効)だけで、その要求の Bearer の client(RLS の下)を渡す。本文は `googlePlaceId` だけ(利用者の ID は受けない)。
 *
 * 戻り: 成功 200 `{ ok: true, placeId }`(`places.id`)・店が取れない 200 `{ ok: false, reason: 'place_unavailable' }`・
 * 門が閉じている / 未同意 403 `{ ok: false, reason: 'closed' | 'consent_required' }`・形の違い 400。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  return await handleMobileApi(request, async ({ supabase, body }) => {
    const parsed = resolveUnsavedPlaceInputSchema.safeParse(body)
    if (!parsed.success) return { status: 400, body: { ok: false, reason: 'invalid_input' } }
    const result = await resolveUnsavedPlace(supabase, parsed.data.googlePlaceId)
    if (result.ok) return { status: 200, body: { ok: true, placeId: result.placeId } }
    const status = result.reason === 'place_unavailable' ? 200 : 403
    return { status, body: { ok: false, reason: result.reason } }
  })
}
