import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { fetchPlaceLocation } from './details'
import {
  runStaleRefresh,
  type MobileRefreshStaleDeps,
  type RefreshablePlace,
  type StaleRefreshDeps,
} from './refresh-stale-core'
import { upsertVerifiedPlace } from '@/lib/supabase/admin'

/**
 * 30 日リフレッシュ(spec §4.3)。`cached_at` が `PLACE_CACHE_TTL_DAYS` を超えた行の lat/lng を
 * 取り直す。フィールドマスクは `lib/places/details.ts` の `id,location`(Essentials)をそのまま
 * 使い、2 個目の Places クライアントを作らない。
 *
 * 書込は Place Details の戻り値を受ける admin 関数に限定する(spec §11.1-8)。
 *
 * 判定・抽出・取り直しの手順は純粋な核(`refresh-stale-core.ts` の `runStaleRefresh`)にある。ここは実物の依存を渡す配線だけ。
 * 1 回あたり `PLACE_REFRESH_BATCH_LIMIT` 件まで・無作為(古い順に切らない)の理由も核の注釈のとおり。
 *
 * **座標を返さない。** web の呼び出し側は応答を送出した後に走らせる(`next/server` の `after()`)ので、
 * 更新はこの表示ではなく次回の表示に出る。mobile の受け口(`saved-places/refresh`)は取り直しを待って件数だけ返す
 * (`createMobileRefreshStaleDeps`)。
 *
 * **失敗を記録する列もバックオフも無い** —— 失敗の記録・上限値の再導出は
 * `docs/release-runbook.md` の R5.5-#9(および決定 D8)・R7 に係属。定期の取り直しは
 * `app/api/cron/refresh-places`、29 日の消去は DB の毎時の処理。ここは表示時に 29 日を超えた行
 * (= 座標が消えた行)を戻す口。
 */

export type { RefreshablePlace }

/** 実物の依存。Places の呼び出しは `fetchPlaceLocation`(mask は `id,location`)、書込は用途限定の `upsertVerifiedPlace` だけ。 */
function liveStaleRefreshDeps(): StaleRefreshDeps {
  return {
    fetchLocation: fetchPlaceLocation,
    upsert: upsertVerifiedPlace,
    now: Date.now,
    random: Math.random,
  }
}

export async function refreshStalePlaces(
  // 呼び出し側の形(`after(() => refreshStalePlaces(supabase, …))`)を変えない。取り直しの書込は admin 関数で、この client は使わない。
  supabase: SupabaseClient<Database>,
  places: readonly RefreshablePlace[],
): Promise<void> {
  const result = await runStaleRefresh(places, liveStaleRefreshDeps())
  // 応答は送出済みなので、この throw は画面に影響しない(`after()` がコールバックの例外を捕捉して
  // ログに出し、再送出しない)。黙って捨てると書込の失敗が誰にも観測できなくなる。
  if (result.failures.length > 0) {
    throw new AggregateError(
      result.failures,
      `30 日リフレッシュ: ${result.picked} 件中 ${result.failures.length} 件が失敗した`,
    )
  }
}

/**
 * iPhone の受け口の deps。`supabase` は包み(`handleMobileApi`)が要求ごとに作った本人のトークンの client(own-only RLS)。
 * 要求ごとに作って捨てる(module scope に置かない)。2 つ目の Places の client も admin の関数も作らない。
 */
export function createMobileRefreshStaleDeps(supabase: SupabaseClient<Database>): MobileRefreshStaleDeps {
  return {
    // user_id の絞りは書かない(own-only RLS が境界。web の /map・/saved と同じ前例)。
    readRows: async (scope) => {
      // 店データの座標の列は `memo` の時だけ読む(今の画面と出回っているアプリの道は、列が無い DB でも動く)
      if (scope === 'memo') {
        const { data, error } = await supabase
          .from('saved_places')
          .select('status, shop_latitude, places(google_place_id, cached_at)')
        if (error) throw error
        return data ?? []
      }
      const { data, error } = await supabase
        .from('saved_places')
        .select('status, places(google_place_id, cached_at)')
      if (error) throw error
      return data ?? []
    },
    refresh: (places) => runStaleRefresh(places, liveStaleRefreshDeps()),
    report: (error) => console.error(error),
  }
}
