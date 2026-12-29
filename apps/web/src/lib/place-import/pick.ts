import { LIST_NAME_MAX_LENGTH, MEMO_MAX_LENGTH } from '@harema/shared/constants'
import type { PlaceImportList } from '@harema/shared/place-import'

/**
 * 取り込む店の選び(純粋。harema#119)。
 *
 * 選びは Place ID の集合 1 つ。同じ店は、どのリストに在っても 1 つのチェックとして動く。選べるのは `max` 件まで。
 * - 保存済みの店(`saved`)は選べず、数えない。
 * - 自分の一時リストに在る店(`shared`)は 1 件ずつなら選べて、数える。リストの「すべて」は飛ばす(毎日同じ店を選び直さないため)。
 */
export type PickContext = {
  saved: ReadonlySet<string>
  shared: ReadonlySet<string>
  max: number
}

export type Picked = ReadonlySet<string>

export type ListMark = 'all' | 'some' | 'none'

const pickedPlaces = (list: PlaceImportList, picked: Picked) => list.places.filter((place) => picked.has(place.placeId))

/** 選んでいる店が 1 つでも在るリスト。 */
const pickedLists = (lists: readonly PlaceImportList[], picked: Picked): PlaceImportList[] =>
  lists.filter((list) => pickedPlaces(list, picked).length > 0)

/** 選べる数。今日の残りと合計の残りの小さい方。 */
export function pickMax({ dayLeft, totalLeft }: { dayLeft: number; totalLeft: number }): number {
  return Math.max(0, Math.min(dayLeft, totalLeft))
}

/** 初めの選び。いつも 0(初めから入れると、選んでいない店が勝手に決まる)。 */
export function initialPick(): Picked {
  return new Set()
}

/** リストの印。分母は、保存済みを除いた店(一時リストに在る店は入る)。 */
export function listMark(list: PlaceImportList, picked: Picked, saved: Picked): ListMark {
  const count = pickedPlaces(list, picked).length
  if (count === 0) return 'none'
  return count === list.places.filter((place) => !saved.has(place.placeId)).length ? 'all' : 'some'
}

/**
 * 「すべて」で足す店。そのリストの一番下の「保存済みか一時リストの店」の次から下へ、足りなければ頭へ戻って、残りの枠まで。
 * 頭から選ばないのは、取り込めない店が頭に溜まると、毎日同じ店を送って進まなくなるため。
 */
function addable(list: PlaceImportList, picked: Picked, { saved, shared, max }: PickContext): string[] {
  const ids = list.places.map((place) => place.placeId)
  const isDone = (id: string) => saved.has(id) || shared.has(id)
  const start = ids.findLastIndex(isDone) + 1
  return [...ids.slice(start), ...ids.slice(0, start)]
    .filter((id) => !isDone(id) && !picked.has(id))
    .slice(0, Math.max(0, max - picked.size))
}

/** リストの「すべて」を押せるか。足せる店も、外せる店も無ければ押せない。 */
export function canToggleList(list: PlaceImportList, picked: Picked, context: PickContext): boolean {
  return addable(list, picked, context).length > 0 || pickedPlaces(list, picked).length > 0
}

/** リストの「すべて」を押す。足せる店が在れば足し、無ければそのリストの選びを全部外す。 */
export function toggleList(list: PlaceImportList, picked: Picked, context: PickContext): Picked {
  if (!canToggleList(list, picked, context)) return picked
  const next = new Set(picked)
  const adding = addable(list, picked, context)
  for (const id of adding) next.add(id)
  if (adding.length === 0) for (const { placeId } of list.places) next.delete(placeId)
  return next
}

/** 店のチェックを押せるか。選んだ店は、いつでも外せる。 */
export function canTogglePlace(placeId: string, picked: Picked, { saved, max }: PickContext): boolean {
  return picked.has(placeId) || (!saved.has(placeId) && picked.size < max)
}

/** 店のチェックを押す。 */
export function togglePlace(placeId: string, picked: Picked, context: PickContext): Picked {
  if (!canTogglePlace(placeId, picked, context)) return picked
  const next = new Set(picked)
  if (!next.delete(placeId)) next.add(placeId)
  return next
}

/**
 * 頁を取り直した後の選び。保存済みの店と、**新しく**一時リストに入った店を外す(応答だけが切れて戻った人が、入った店をもう一度送らない)。
 * 前から一時リストに在り、手で選んだ店は残す。
 */
export function dropImported(
  picked: Picked,
  before: Pick<PickContext, 'shared'>,
  after: Pick<PickContext, 'saved' | 'shared'>,
): Picked {
  return new Set([...picked].filter((id) => !after.saved.has(id) && (!after.shared.has(id) || before.shared.has(id))))
}

/** 取り込む 1 店。サーバへ送るのは `placeId` と `memo` だけで、`name` は端末の中で結果を見せるためだけに使う。 */
export type ImportRow = {
  placeId: string
  name: string
  memo: string
  /** メモを 500 字で切った店か。 */
  memoCut: boolean
}

export type MergedSelection = {
  /** 取り込む店(重なりを除く)。 */
  rows: ImportRow[]
  /** 選んだ店のうち、2 つ以上のリストに在る物が 1 つでも在るか。 */
  overlaps: boolean
  /** 番号の無い行の名前。1 店でも選んだリストの分だけ。 */
  unresolved: string[]
}

/** 選んだ店を 1 行ずつにする。名前とメモは、画面で上に在るリストから順に見て、空でない最初の物。 */
export function mergeSelections(lists: readonly PlaceImportList[], picked: Picked): MergedSelection {
  const rows = new Map<string, ImportRow>()
  let overlaps = false
  for (const list of lists) {
    for (const { placeId, name, memo } of pickedPlaces(list, picked)) {
      // 切ったメモは必ずちょうど 500 字(リストは切った数だけを返す)
      const memoCut = list.memoCut > 0 && Array.from(memo).length === MEMO_MAX_LENGTH
      const same = rows.get(placeId)
      if (same === undefined) {
        rows.set(placeId, { placeId, name, memo, memoCut })
        continue
      }
      overlaps = true
      if (same.name === '') same.name = name
      if (same.memo === '') {
        same.memo = memo
        same.memoCut = memoCut
      }
    }
  }
  return {
    rows: [...rows.values()],
    overlaps,
    unresolved: pickedLists(lists, picked).flatMap((list) => list.unresolved),
  }
}

/** 新しい追加先の名前の初めの値。選んだ店が在るリストが 1 つだけなら、その名前の先頭 15 字。ほかは空。 */
export function initialTargetName(lists: readonly PlaceImportList[], picked: Picked): string {
  const [only, ...others] = pickedLists(lists, picked)
  if (only === undefined || others.length > 0) return ''
  return Array.from(only.name.trim()).slice(0, LIST_NAME_MAX_LENGTH).join('')
}
