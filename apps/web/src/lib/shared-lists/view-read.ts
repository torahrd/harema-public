/**
 * 一時リストの読み(見る画面 `/s/[token]`・ログインなし)。cookie を読まない anon の client で `shared_list_view` を 1 回呼ぶ。
 * token は shared の Zod(16 進 64 字)を通してから DB へ渡す(形の違う値は DB に触れず null)。
 * ブラウザの印・cookie は受け取らない・読まない(ブラウザに何も残さない決定。人はニックネームで数える)。
 * 0 行・エラー・形の違う戻りは null(画面は `notFound()`。理由は区別しない)。投げない。
 * 返すのは名前・期限・店(位置の順の行の id・`google_place_id`・名前・ジャンル・場所・番号の無い店の座標・出典のリンク・このリスト専用のメモ・票の数・投票者のニックネーム(投票した順))だけ。
 * 名前などは、作った人が今の改定に同意した時だけ DB が返す(ほかは null)。ニックネームと名前は画面で React の文字として出す(`<bdi>`)。og・title には入れない。Google を呼ばない。
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { SHARED_LIST_PLACES_MAX, SHARED_LIST_VOTERS_MAX } from '@harema/shared/constants'
import { googlePlaceIdSchema, sharedListTokenSchema } from '@harema/shared/validations'

type Client = Pick<SupabaseClient<Database>, 'rpc'>

const ABORT_AFTER_MS = 5_000

export type SharedListViewPlace = {
  position: number
  /** 行の id。投票する店を指す。 */
  rowId: string
  /** Google の番号の無い店は null。 */
  googlePlaceId: string | null
  /** 作った人の側の名前(`saved_places` の本人の値・店データ・書いた字)。分からない時は null。 */
  shopName: string | null
  genre: string | null
  area: string | null
  /** 番号の無い店の座標。 */
  location: { lat: number; lng: number } | null
  /** `http(s)://` の URL の形の出典だけ(DB が決める)。 */
  sourceUrl: string | null
  sourceTitle: string | null
  /** このリスト専用のメモ(普段のメモではない)。無ければ null。 */
  memo: string | null
  /** その店の票の数。 */
  votes: number
  /** その店に投票した人のニックネーム(投票した順・保存した形)。0 票の店は空の配列。 */
  voters: string[]
}

export type SharedListView = {
  name: string
  /** ISO 8601(DB の `expires_at`)。 */
  expiresAt: string
  places: SharedListViewPlace[]
}

type ViewRow = {
  list_name: unknown
  expires_at: unknown
  position: unknown
  google_place_id: unknown
  source_url: unknown
  source_title: unknown
  memo: unknown
  votes: unknown
  voters: unknown
  row_id: unknown
  shop_name: unknown
  genre: unknown
  area: unknown
  shop_latitude: unknown
  shop_longitude: unknown
}

function isNullOrString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function toLocation(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null
}

function isNameList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= SHARED_LIST_VOTERS_MAX &&
    value.every((name) => typeof name === 'string' && name !== '')
  )
}

export async function readSharedListView(client: Client, token: unknown): Promise<SharedListView | null> {
  const parsedToken = sharedListTokenSchema.safeParse(token)
  if (!parsedToken.success) return null
  try {
    const { data, error } = await client
      .rpc('shared_list_view', { p_token: parsedToken.data })
      .abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null || !Array.isArray(data) || data.length === 0) return null
    const rows = data as ViewRow[]
    const first = rows[0]
    if (first === undefined || typeof first.list_name !== 'string' || typeof first.expires_at !== 'string') return null
    const places: SharedListViewPlace[] = []
    for (const row of rows) {
      if (row.position === null) continue // 店が 0 の時の 1 行
      const place = googlePlaceIdSchema.nullable().safeParse(row.google_place_id)
      if (
        !place.success ||
        typeof row.position !== 'number' ||
        typeof row.row_id !== 'string' ||
        !isNullOrString(row.shop_name) ||
        !isNullOrString(row.genre) ||
        !isNullOrString(row.area) ||
        !isNullOrString(row.source_url) ||
        !isNullOrString(row.source_title) ||
        !isNullOrString(row.memo) ||
        typeof row.votes !== 'number' ||
        !Number.isInteger(row.votes) ||
        row.votes < 0 ||
        !isNameList(row.voters)
      ) {
        return null
      }
      places.push({
        position: row.position,
        rowId: row.row_id,
        googlePlaceId: place.data,
        shopName: row.shop_name,
        genre: row.genre,
        area: row.area,
        location: toLocation(row.shop_latitude, row.shop_longitude),
        sourceUrl: row.source_url,
        sourceTitle: row.source_url === null ? null : row.source_title,
        memo: row.memo,
        votes: row.votes,
        voters: row.voters,
      })
    }
    if (places.length > SHARED_LIST_PLACES_MAX) return null
    places.sort((a, b) => a.position - b.position)
    return { name: first.list_name, expiresAt: first.expires_at, places }
  } catch {
    return null
  }
}
