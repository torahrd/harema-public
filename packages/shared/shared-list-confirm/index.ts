/**
 * 一時リストの「店を外す」「リストを削除する」確かめの窓の文を、行の中身から選ぶ純粋な関数(react・DB の型は import しない)。
 * web と iPhone が同じ関数で選ぶ(同じ件数の組で同じ文になる)。単位 temp-list-unsaved の A9・PLAN 1.5。
 *
 * 返す鍵は辞書の `web.sharedList` の中の相対の鍵(例 `remove.confirmBody`)。web も iPhone も同じ `web.sharedList` を読む。
 * 保存した店から入れた行 = `saved_place_id` が非 null。検索・共有から入れた保存していない店の行 = null。
 */

/** 外す確かめの本文の鍵。保存した店から入れた行は今の文(保存した店には残る)・保存していない店は残る旨を書かない文。 */
export type RemoveConfirmKey = 'remove.confirmBody' | 'remove.confirmBodyUnsaved'

/**
 * 削除する確かめの本文の鍵。
 * - 保存した店だけのリスト = 今の文(入れていた店は消えず、保存した店に残る)
 * - 両方を含むリスト = 入れていた店のうち保存した店は消えずに残る
 * - 保存していない店だけのリスト = 保存した店に触れない文
 */
export type DeleteConfirmKey = 'detail.deleteConfirmBody' | 'detail.deleteConfirmBodyMixed' | 'detail.deleteConfirmBodyUnsavedOnly'

/** 店の行の、保存した店から入れた行かどうかを決める列(`shared_list_places.saved_place_id`)。 */
export interface PlaceKindRow {
  readonly savedPlaceId: string | null
}

/** リストの店の内訳(保存した店から入れた行の数・保存していない店の行の数)。 */
export interface PlaceKindCounts {
  readonly saved: number
  readonly unsaved: number
}

export function removeConfirmKey(row: PlaceKindRow): RemoveConfirmKey {
  return row.savedPlaceId === null ? 'remove.confirmBodyUnsaved' : 'remove.confirmBody'
}

export function countPlaceKinds(rows: readonly PlaceKindRow[]): PlaceKindCounts {
  let saved = 0
  let unsaved = 0
  for (const row of rows) {
    if (row.savedPlaceId === null) unsaved += 1
    else saved += 1
  }
  return { saved, unsaved }
}

export function deleteConfirmKey(counts: PlaceKindCounts): DeleteConfirmKey {
  if (counts.unsaved === 0) return 'detail.deleteConfirmBody'
  return counts.saved === 0 ? 'detail.deleteConfirmBodyUnsavedOnly' : 'detail.deleteConfirmBodyMixed'
}
