/**
 * 保存していない店(検索・共有から一時リストに入れる店)の実在の確かめ。Server Action `resolveUnsavedPlace`・一時リストの核の
 * `resolvePlace` の依存と、mobile の受け口 `POST /api/mobile/v1/shared-lists/place` が、この関数だけを通る(Places を呼ぶ道をここの 1 つにする)。
 *
 * 順序に意味がある: **門の確かめ → Places(`fetchPlaceLocation`)→ places の書込(`upsertVerifiedPlace`)**。
 *   1. 本人の RLS の client で `shared_lists_search_open()`(入口の門)と `agreement_state().notice_due`(改定に未同意か)を読み、
 *      門が閉じている・読めない → `closed`・未同意 → `consent_required`。**この 2 つの時は Places を呼ばず、places に書かない**
 *      (塞ぐ損: 同意していない人・適用の前の人の要求で、Places の課金と places の行が増える)。
 *   2. 今の保存の道と同じ確かめ(`fetchPlaceLocation`・field は `id,location` だけ)。実在しない・失敗 → `place_unavailable`。
 *   3. 検証済みの座標を、用途限定の admin 関数(`upsertVerifiedPlace`)で places に書き、その `places.id` を返す。
 *
 * 認可: 呼ぶ側が `getVerifiedUser()`(Server Action)・`handleMobileApi`(受け口)で本人を確かめた後に、**その要求の client**(RLS の下)を渡す。
 * ここは利用者の ID を受け取らない(client から来た ID を使わない)。`google_place_id` は店を指すためだけの値。
 * 秘密の鍵の client は `upsertVerifiedPlace`(`lib/supabase/admin.ts`・`server-only`・呼ぶたびに作る)の中だけ。この file は module scope に client を置かない。
 *
 * 置き方の約束: `server-only` の file(`details.ts`・`supabase/admin.ts`)は、実体を呼ぶ時にだけ動的に読む(`resolveUnsavedPlace`)。
 * 核 `runResolveUnsavedPlace` は依存を受け取る形で、node の検査が直接読める(順序の検査 T-W3)。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { agreementStateRowSchema } from '@harema/shared/validations'
import type { ResolvePlaceResult } from '../shared-lists/share-core'
import type { ResolvedPlace } from './details'

export type { ResolvePlaceResult }

type GateClient = Pick<SupabaseClient<Database>, 'rpc'>

export type ResolvePlaceDeps = {
  /** 今の保存の道と同じ確かめ(Place Details の `id,location`)。実在しない・失敗は null。 */
  fetchPlaceLocation: (googlePlaceId: string) => Promise<ResolvedPlace | null>
  /** 検証済みの座標を places に書く(用途限定の admin 関数)。`places.id` を返す。投げることがある。 */
  upsertVerifiedPlace: (place: ResolvedPlace) => Promise<string>
}

const ABORT_AFTER_MS = 5_000

/**
 * Places を呼んでよいかの門。読めない・拒否・形の違いは `closed`(閉じる側に倒す)。投げない。
 * `notice_due` が真(見ていないお知らせ付きの改定が適用済み = 今の改定に未同意)は `consent_required`。
 * `notice_due` が偽でも、`agreed`(今の規約・ポリシーに同意済み)か `lists_open`(登録済みでリストを使える)が偽なら `closed`
 * (登録の前の人は `notice_due` が偽で返るため。同意していない人の要求で Places を呼ばない・places に書かない)。
 */
export async function readGate(client: GateClient): Promise<'open' | 'closed' | 'consent_required'> {
  try {
    const search = await client.rpc('shared_lists_search_open').abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (search.error !== null || search.data !== true) return 'closed'
    const state = await client.rpc('agreement_state').abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (state.error !== null) return 'closed'
    const row = agreementStateRowSchema.safeParse(Array.isArray(state.data) ? state.data[0] : undefined)
    if (!row.success) return 'closed'
    if (row.data.notice_due) return 'consent_required'
    if (!row.data.agreed || !row.data.lists_open) return 'closed'
    return 'open'
  } catch {
    return 'closed'
  }
}

/** 実在の確かめの本体(依存を受け取る)。門が閉じている・未同意の時は `deps` に触れない。 */
export async function runResolveUnsavedPlace(
  client: GateClient,
  googlePlaceId: string,
  deps: ResolvePlaceDeps,
): Promise<ResolvePlaceResult> {
  const gate = await readGate(client)
  if (gate !== 'open') return { ok: false, reason: gate }
  const resolved = await deps.fetchPlaceLocation(googlePlaceId)
  if (resolved === null) return { ok: false, reason: 'place_unavailable' }
  try {
    return { ok: true, placeId: await deps.upsertVerifiedPlace(resolved) }
  } catch {
    return { ok: false, reason: 'place_unavailable' }
  }
}

/**
 * 実体の依存で確かめる(Server Action と受け口が呼ぶ口)。`client` は要求ごとに作った本人の client(RLS の下)。
 * `details.ts`・`supabase/admin.ts` は `server-only`。ここから動的に読むので、client の側からは読めない(build が止まる)。
 */
export async function resolveUnsavedPlace(client: GateClient, googlePlaceId: string): Promise<ResolvePlaceResult> {
  return await runResolveUnsavedPlace(client, googlePlaceId, {
    fetchPlaceLocation: async (id) => (await import('./details')).fetchPlaceLocation(id),
    upsertVerifiedPlace: async (place) => (await import('@/lib/supabase/admin')).upsertVerifiedPlace(place),
  })
}
