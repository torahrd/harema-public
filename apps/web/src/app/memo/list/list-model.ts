/** 一覧の、画面の部品に頼らない計算。web だけの物(iPhone と共有する計算は `@harema/shared/memo`)。 */
import type { MemoPlacement, MemoPosition, MemoRow, MemoSort, MemoWriteAt } from '@harema/shared/memo'

/** 頁の鍵(「すべて」は `all`)。開いた「もういい」と縦の位置を、頁ごとに覚えるために使う。 */
export function pageKeyOf(listId: string | null): string {
  return listId ?? 'all'
}

// ── ジャンル ─────────────────────────────────────────────────────────────────

/** 選ぶ一覧で押した時。もう一度押すと外れる。 */
export function toggleGenre(genres: readonly string[], genre: string): string[] {
  return genres.includes(genre) ? genres.filter((other) => other !== genre) : [...genres, genre]
}

/** 行のジャンルを押した時。そのジャンルだけにし、もうそうなら外す。 */
export function onlyGenre(genres: readonly string[], genre: string): string[] {
  return genres.length === 1 && genres[0] === genre ? [] : [genre]
}

// ── 書く所 ───────────────────────────────────────────────────────────────────

export type RowBox = Pick<MemoRow, 'id' | 'status'> & { readonly top: number; readonly height: number }

/** 余白を押した高さから、書き足す所。押した高さより上に中心(字の分だけ上寄り)がある最後の行の下。 */
export function writeAtFromPoint(boxes: readonly RowBox[], y: number): MemoWriteAt {
  let at: MemoWriteAt = { afterId: null, status: 'want_to_go' }
  for (const box of boxes) if (box.top + box.height * 0.4 < y) at = { afterId: box.id, status: box.status }
  return at
}

/** 末尾のペンは、「行きたい」の最後の行の下。 */
export function writeAtFromPen(want: readonly MemoRow[]): MemoWriteAt {
  return { afterId: want.at(-1)?.id ?? null, status: 'want_to_go' }
}

/** 書く行をどの行のすぐ下に置くか。その行が出ていない時は null(1 行目の前)。 */
export function slotAfter(shown: readonly MemoRow[], write: MemoWriteAt): string | null {
  return shown.some((row) => row.id === write.afterId) ? write.afterId : null
}

export type WriteTrack = {
  readonly write: MemoWriteAt | null
  readonly freshId: string | null
  /** 書き始めた時の行。保存の応答より先に行が読み直されても、新しい店を「前から在る店」と取り違えないために持つ。 */
  readonly startRows: readonly MemoRow[]
}

/**
 * 書き終わった描画で、押した所に残す店。書くのをやめた時・書く所を通らない保存・前から在る店は null。
 * `before` は 1 つ前の描画の物。
 */
export function placementAfterWrite(
  before: WriteTrack,
  write: MemoWriteAt | null,
  freshId: string | null,
): MemoPlacement | null {
  if (before.write === null || write !== null) return null
  if (freshId === null || freshId === before.freshId) return null
  if (before.startRows.some((row) => row.id === freshId)) return null
  return { id: freshId, afterId: before.write.afterId }
}

export type Reveal = {
  readonly id: string
  /** 今のタブに無いので「すべて」へ移る */
  readonly leaveList: boolean
  /** 絞り込みに合わないので外す */
  readonly clearGenres: boolean
  /** 「もういい」を開く */
  readonly openNoThanks: boolean
}

/**
 * 書いた店(か、選んだ前から在る店)を見せる手順。書いている間と、一覧が前に出ていない間は null
 * (遅れて届いた保存で、書きかけの字が消えたり、見えている地図のタブが替わったりしないように)。
 */
export function revealOf(
  row: MemoRow,
  now: {
    readonly write: MemoWriteAt | null
    readonly active: boolean
    readonly listId: string | null
    readonly genres: readonly string[]
  },
): Reveal | null {
  if (now.write !== null || !now.active) return null
  return {
    id: row.id,
    leaveList: now.listId !== null && !row.listIds.includes(now.listId),
    clearGenres: now.genres.length > 0 && (row.genre === null || !now.genres.includes(row.genre)),
    openNoThanks: row.status === 'no_thanks',
  }
}

// ── 並べ替えと、近い順の現在地 ─────────────────────────────────────────────────

export type SortState = {
  readonly sort: MemoSort
  /** 近い順の時の、今いる所。取れるまでは null(並びは新しい順)。保存も送信もしない。 */
  readonly here: MemoPosition | null
  /** 並びが替わるたびに増える。押した所に残した店は、覚えた時の番号と同じ間だけ当てる。 */
  readonly epoch: number
  /** 位置情報が拒まれた時の帯を出しているか。 */
  readonly denied: boolean
}

export const INITIAL_SORT: SortState = { sort: 'newest', here: null, epoch: 0, denied: false }

export type NearResult =
  | { readonly kind: 'here'; readonly here: MemoPosition }
  | { readonly kind: 'denied' | 'failed'; readonly back: MemoSort }

/** 近い順でない並びを選んだ時。 */
export function chooseSort(state: SortState, sort: MemoSort): SortState {
  if (sort === state.sort) return state
  return { ...state, sort, here: null, epoch: state.epoch + 1 }
}

/** 近い順を選んだ時。押した所に残した店は、位置が取れるまで当てたままにする(戻った時に 2 回動かない)。前の帯は消す。 */
export function startNear(state: SortState): SortState {
  return { ...state, sort: 'near', here: null, denied: false }
}

/** 位置の答えを当てる。取れない時は前の並びへ戻し、帯は拒まれた時だけ出す。 */
export function applyNear(state: SortState, result: NearResult): SortState {
  if (result.kind === 'here') return { sort: 'near', here: result.here, epoch: state.epoch + 1, denied: false }
  return { ...state, sort: result.back, here: null, denied: result.kind === 'denied' }
}

export type RequestGate = {
  /** 新しい要求の番号。前の要求は古くなる。 */
  start: () => number
  /** 別の並びを選んだ時。待っている要求を全部古くする。 */
  cancel: () => void
  isCurrent: (request: number) => boolean
}

/** 遅れて届いた古い位置の答えを捨てるための番号。 */
export function createRequestGate(): RequestGate {
  let latest = 0
  return {
    start: () => ++latest,
    cancel: () => {
      latest += 1
    },
    isCurrent: (request) => request === latest,
  }
}
