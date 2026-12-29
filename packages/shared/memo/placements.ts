/**
 * 書いた店を、押した所に残す計算(react は import しない)。web と iPhone が同じ答えにするための正本。
 * 新しい順と古い順では、並べ替えを替えるか開き直すまで、書いた店を並びの位置でなく、書き始める時に押した行のすぐ下に置く。
 * 覚える時機と捨てる時機は、一覧の画面が決める。出どころ: harema#454。
 */
import type { MemoGroups, MemoRow, MemoSort } from './rows'

/** 書いた店 1 つと、押した行(`MemoWriteAt` の `afterId`)。 */
export type MemoPlacement = {
  /** 書いた店の `saved_places.id` */
  readonly id: string
  /** null = 頭から書いた(並びの所のまま) */
  readonly afterId: string | null
}

/**
 * `sort` で並べ・絞って・分けた後の固まりに、覚えた物を書いた順に当てる。近い順で今いる所を待つ間は、`sort` に `newest` を渡す。
 * 並びの所のままにする物: 近い順・場所ごと・ジャンルごと、頭から書いた店、押した行が同じ固まりに無い店(別のタブ・絞り込み・状態を変えた)。
 */
export function applyPlacements(groups: MemoGroups, placements: readonly MemoPlacement[], sort: MemoSort): MemoGroups {
  if (placements.length === 0 || (sort !== 'newest' && sort !== 'oldest')) return groups
  const next: Record<keyof MemoGroups, MemoRow[]> = {
    want: [...groups.want],
    again: [...groups.again],
    noThanks: [...groups.noThanks],
  }
  for (const { id, afterId } of placements) {
    for (const rows of Object.values(next)) {
      const from = rows.findIndex((row) => row.id === id)
      const row = rows[from]
      if (row === undefined) continue
      if (id === afterId || !rows.some((other) => other.id === afterId)) break
      rows.splice(from, 1)
      rows.splice(rows.findIndex((other) => other.id === afterId) + 1, 0, row)
      break
    }
  }
  return next
}
