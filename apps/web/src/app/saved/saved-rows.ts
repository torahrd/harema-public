// 「保存した店」の一覧の行・件数と、店名をどこから出すかを決める純粋な関数(react・DB は import しない。node のテストが直接読む)。
import { SAVED_PLACE_STATUSES, type SavedPlaceStatus } from '@harema/shared/constants'
import { toListPosition } from './list-map-layout'
import type { PlaceDisplay, SavedListCounts, SavedListRow } from './types'

/** `saved_places` を読んだ 1 行のうち、一覧に使う列。 */
export type SavedPlaceRecord = {
  id: string
  status: SavedPlaceStatus
  shop_name: string | null
  area: string | null
  /** 店データの座標(両方在るか、両方無い)。 */
  shop_latitude: number | null
  shop_longitude: number | null
  /** 店データの店と名前だけで書いた店のうち、Google の店と結べていない物は null。 */
  places: { google_place_id: string; latitude: number | null; longitude: number | null } | null
}

/**
 * DB の行を一覧の行にする。`places` の無い行(Google の店と結べていない店)は、この画面には出さない。
 * 座標は `places` の物で、無い時だけ本人の行の物(店データ)。iPhone の一覧と同じ。
 */
export function toSavedRows(
  saved: readonly SavedPlaceRecord[],
  membership: ReadonlyMap<string, string[]>,
): SavedListRow[] {
  return saved.flatMap((row) => {
    const place = row.places
    if (!place) return []
    return [
      {
        id: row.id,
        status: row.status,
        googlePlaceId: place.google_place_id,
        position:
          toListPosition(row.status, place.latitude, place.longitude) ??
          toListPosition(row.status, row.shop_latitude, row.shop_longitude),
        listIds: membership.get(row.id) ?? [],
        shopName: row.shop_name,
        area: row.area,
      },
    ]
  })
}

/** 3 状態の件数を 1 度の走査で数える。追加クエリを撃たない(spec §4.2 に「件数」の行は無い)。 */
export function countByStatus(rows: readonly { status: SavedPlaceStatus }[]): SavedListCounts {
  const tally = new Map<SavedPlaceStatus, number>()
  for (const row of rows) {
    tally.set(row.status, (tally.get(row.status) ?? 0) + 1)
  }
  const [first, second, third] = SAVED_PLACE_STATUSES
  return {
    [first]: tally.get(first) ?? 0,
    [second]: tally.get(second) ?? 0,
    [third]: tally.get(third) ?? 0,
  }
}

/** 店名を自分で持つ行の表示(鍵は place_id)。2 行目は `area` で、無ければ空のまま(行の高さは変わらない)。 */
export function namedDisplays(
  rows: readonly Pick<SavedListRow, 'googlePlaceId' | 'shopName' | 'area'>[],
): ReadonlyMap<string, PlaceDisplay> {
  return new Map(
    rows.flatMap((row) =>
      row.shopName === null ? [] : [[row.googlePlaceId, { displayName: row.shopName, formattedAddress: row.area ?? '' }]],
    ),
  )
}

/** Google の店の情報を取りに行くか。店名を自分で持つ店と、もう取り始めた店では偽。真を返す時は `started` に印を付ける。 */
export function claimDisplayFetch(
  googlePlaceId: string,
  named: ReadonlyMap<string, PlaceDisplay>,
  started: Set<string>,
): boolean {
  if (named.has(googlePlaceId) || started.has(googlePlaceId)) return false
  started.add(googlePlaceId)
  return true
}
