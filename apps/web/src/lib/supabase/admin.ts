import 'server-only'

import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { clientEnv } from '@/env/client'
import { serverEnv } from '@/env/server'
import type { ResolvedPlace } from '@/lib/places/details'

/**
 * SUPABASE_SECRET_KEY を持つ admin クライアント。
 *
 * この module の外に出さない。用途は、Place Details で検証した座標の places への書込
 * (`upsertVerifiedPlace`)と、定期の取り直しの対象の取得(`claimPlaceRefreshBatch`・共有の places の
 * google_place_id を返すだけで利用者の ID は返さない)と、定期実行の成否の 3 つの真偽の読み取り
 * (`readCronHealth`・引数なし・利用者のデータも識別子も返さない)と、店データの店と結べた Google の店の
 * 識別子だけの places の行を用意する事(`ensurePlaceId`・在る行は変えない)の 4 つだけ。本人の削除は DB の `begin_withdrawal()`・`finish_withdrawal()` と Firebase の
 * `accounts:delete`(本人の ID トークン)で行い、secret key では行わない。
 */
function createAdminClient() {
  return createSupabaseClient<Database>(
    clientEnv.supabaseUrl,
    serverEnv.supabaseSecretKey,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    },
  )
}

/** Place Details の戻り値だけを受け、共有 places 行を更新する。 */
export async function upsertVerifiedPlace(place: ResolvedPlace): Promise<string> {
  if (
    !place.googlePlaceId || !Number.isFinite(place.latitude) ||
    !Number.isFinite(place.longitude) || place.latitude < -90 ||
    place.latitude > 90 || place.longitude < -180 || place.longitude > 180
  ) {
    throw new Error('Invalid place payload')
  }
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('places')
    .upsert(
      {
        google_place_id: place.googlePlaceId,
        latitude: place.latitude,
        longitude: place.longitude,
        cached_at: new Date().toISOString(),
      },
      { onConflict: 'google_place_id' },
    )
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

/**
 * 店データの店と結べた Google の店の places の行を用意し、`places.id` を返す(harema#454)。引数は `matchGooglePlace` の戻りだけ
 * (端末から来た値を渡さない)。在る行は座標も `cached_at` も変えない。
 * 無い時は座標なしで足す。`cached_at` を今にしないのは、今にすると「新しい行」とみなされ、自分の座標を持たない人が同じ店を
 * 取り込んだ時に、取り直しの対象に選ばれずピンが出ないため。
 */
export async function ensurePlaceId(googlePlaceId: string): Promise<string> {
  if (!googlePlaceId) throw new Error('Invalid place payload')
  const admin = createAdminClient()
  const { error: insertError } = await admin
    .from('places')
    .upsert(
      { google_place_id: googlePlaceId, latitude: null, longitude: null, cached_at: '1970-01-01T00:00:00Z' },
      { onConflict: 'google_place_id', ignoreDuplicates: true },
    )
  if (insertError) throw insertError
  const { data, error } = await admin.from('places').select('id').eq('google_place_id', googlePlaceId).single()
  if (error) throw error
  return data.id
}

/**
 * 定期の取り直しの対象(保存されていて cached_at が古い places の google_place_id)を、DB の台帳が
 * UTC の 1 日に 1 回だけ返す(`claim_place_refresh_batch`)。呼び出しは `app/api/cron/refresh-places` の
 * CRON_SECRET の照合を通った後だけ。空文字・文字列でない値は捨てる。
 */
export async function claimPlaceRefreshBatch(limit: number): Promise<string[]> {
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('claim_place_refresh_batch', { p_limit: limit })
  if (error) throw error
  return (data ?? []).flatMap((row) =>
    typeof row.google_place_id === 'string' && row.google_place_id !== ''
      ? [row.google_place_id]
      : [],
  )
}

/**
 * 定期実行の成否の 3 つの真偽(`cron_health()`・refresh_places / cleanup_ogp / purge_coords)の最初の行。
 * 呼び出しは `app/api/health/cron` だけ。引数は無く、外から来た値は渡さない。エラーは投げる(中身は口が出さない)。
 */
export async function readCronHealth(): Promise<unknown> {
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('cron_health')
  if (error) throw error
  return data?.[0]
}
