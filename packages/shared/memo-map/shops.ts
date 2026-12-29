import { filterByList } from '../lists'
import {
  distanceMeters,
  filterGenres,
  genresOf,
  sortMemo,
  walkLabel,
  withinWalk,
  type MemoPosition,
  type MemoRow,
  type WalkLabel,
} from '../memo'

export type MapFilter = {
  readonly listId: string | null
  /** 空 = 絞らない。 */
  readonly genres: readonly string[]
  readonly walkOnly: boolean
  /** 並び・徒歩の字・輪に使う位置。null = 分からない(新しい順・徒歩の字なし)。 */
  readonly from: MemoPosition | null
}

/** もういい以外の、そのタブの店。 */
function tabShops(rows: readonly MemoRow[], listId: string | null): MemoRow[] {
  return filterByList(rows, listId).filter((row) => row.status !== 'no_thanks')
}

/** 地図と下の一覧に出す店と、その並び。 */
export function mapShops(rows: readonly MemoRow[], filter: MapFilter): MemoRow[] {
  const { from } = filter
  const shops = filterGenres(tabShops(rows, filter.listId), filter.genres)
  const near =
    filter.walkOnly && from !== null
      ? shops.filter((row) => row.position !== null && withinWalk(distanceMeters(from, row.position)))
      : shops
  return sortMemo(near, 'near', from)
}

/** 選ぶ一覧に出すジャンル。絞りに依らない(選んだ後も、ほかの物を足して選べるように)。 */
export function mapGenres(rows: readonly MemoRow[], listId: string | null): string[] {
  return genresOf(tabShops(rows, listId))
}

export function mapWalk(row: MemoRow, from: MemoPosition | null): WalkLabel | null {
  if (from === null || row.position === null) return null
  return walkLabel(distanceMeters(from, row.position))
}
