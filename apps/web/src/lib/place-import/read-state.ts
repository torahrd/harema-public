import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { z } from 'zod'

const ABORT_AFTER_MS = 5_000

export type PlaceImportState = {
  /** 取り込みを使えるか(門)。偽なら入口を出さず、`/import` も開かない。 */
  open: boolean
  /** 本人の今日の残り。 */
  userDayLeft: number
  /** 全員の今日の残り(1 人の上限で頭が切ってある)。 */
  allDayLeft: number
  /** 本人の合計の残り。 */
  userTotalLeft: number
  /** 全員の合計の残り(1 人の上限で頭が切ってある)。 */
  allTotalLeft: number
  /** 今日の残り(本人と全員の小さい方)。 */
  dayLeft: number
  /** 合計の残り(本人と全員の小さい方)。 */
  totalLeft: number
  /** 1 日の件数が戻る時刻(ISO 8601)。読めない時は null。 */
  resetsAt: string | null
}

export const PLACE_IMPORT_CLOSED: PlaceImportState = {
  open: false,
  userDayLeft: 0,
  allDayLeft: 0,
  userTotalLeft: 0,
  allTotalLeft: 0,
  dayLeft: 0,
  totalLeft: 0,
  resetsAt: null,
}

const left = z.int().min(0)
const rowSchema = z.object({
  import_open: z.boolean(),
  user_day_left: left,
  all_day_left: left,
  user_total_left: left,
  all_total_left: left,
  resets_at: z.iso.datetime({ offset: true }),
})

/**
 * 取り込みを使えるかと残りの件数(DB の `place_import_state()`)。失敗(通信・拒否・形の違い・打ち切り・関数がまだ無い)は閉じる側。投げない。
 * 呼ぶ側は要求ごとに作った client(`createUserSupabase()`)を渡す。
 */
export async function readPlaceImportState(client: Pick<SupabaseClient<Database>, 'rpc'>): Promise<PlaceImportState> {
  try {
    const { data, error } = await client.rpc('place_import_state').abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null) return PLACE_IMPORT_CLOSED
    const row = rowSchema.safeParse(data[0])
    if (!row.success || !row.data.import_open) return PLACE_IMPORT_CLOSED
    const { user_day_left, all_day_left, user_total_left, all_total_left, resets_at } = row.data
    return {
      open: true,
      userDayLeft: user_day_left,
      allDayLeft: all_day_left,
      userTotalLeft: user_total_left,
      allTotalLeft: all_total_left,
      dayLeft: Math.min(user_day_left, all_day_left),
      totalLeft: Math.min(user_total_left, all_total_left),
      resetsAt: resets_at,
    }
  } catch {
    return PLACE_IMPORT_CLOSED
  }
}

/**
 * 本人が保存した店の Google の Place ID(選ぶ画面の「保存済み」の印)。本人の client で読み、本人の行だけに絞るのは RLS。
 * 失敗と例外は空の並び(印が付かないだけで、送っても「保存済み」になる)。投げない。PostgREST の上限(1,000 行)を超えた分も同じ。
 */
export async function readSavedPlaceIds(client: Pick<SupabaseClient<Database>, 'from'>): Promise<string[]> {
  try {
    const { data, error } = await client
      .from('saved_places')
      .select('places!inner(google_place_id)')
      .abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null) return []
    return data.map((row) => row.places.google_place_id)
  } catch {
    return []
  }
}

/** 本人の一時リストに在る店の Google の Place ID(選ぶ画面の「一時リスト」の印)。期限の過ぎた物は RLS が隠す。ほかは上と同じ。 */
export async function readSharedPlaceIds(client: Pick<SupabaseClient<Database>, 'from'>): Promise<string[]> {
  try {
    const { data, error } = await client
      .from('shared_list_places')
      .select('places!inner(google_place_id)')
      .abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null) return []
    return data.map((row) => row.places.google_place_id)
  } catch {
    return []
  }
}
