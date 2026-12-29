import type { MemoList } from '@harema/shared/memo'

/** 押したが、まだ `row` に出ていない出し入れ。`waiting` は返事を待っている数、`stored` は通った最後の値。 */
type ListChange = { selected: boolean; waiting: number; stored: boolean | null }

type Row = { readonly listIds: readonly string[] }

export type PlaceListsSnapshot = {
  /** 押した分を重ねた、入っているリスト。 */
  readonly listIds: readonly string[]
  /** 作ったばかりで、まだ読み直した `lists` に無いリスト。 */
  readonly created: readonly MemoList[]
}

export type PlaceLists = {
  subscribe: (listener: () => void) => () => void
  /** 変わらない間は同じ参照。 */
  snapshot: () => PlaceListsSnapshot
  /** 読み直した値を入れる。画面を開いた時と、値が替わるたびに呼ぶ。 */
  sync: (row: Row, lists: readonly MemoList[]) => void
  /** 押した後の、入っているリストの全部を受ける。 */
  change: (next: readonly string[]) => void
  /** 作ったリストに、この店を入れる。 */
  addCreated: (list: MemoList) => void
  /** 削除を送る間、続きを送らず、返事も控える。 */
  pause: () => void
  /** 続きを送る。`isClosed` が真なら、溜めた分は送らずに捨てる。 */
  resume: () => void
}

/** 1 つの店の、リストの出し入れの列。押すとすぐ替え、1 つずつ順に送る。渡す関数は、画面を閉じた後も呼ぶ。 */
export function createPlaceLists({
  row: firstRow,
  send,
  isClosed,
  onFailed,
}: {
  row: Row
  /** 投げない。 */
  send: (listId: string, add: boolean) => Promise<{ ok: true } | { ok: false; reason: string }>
  /** 削除が通ったか、ログインが切れた後か。残りを送らず、知らせも出さない。 */
  isClosed: () => boolean
  onFailed: (reason: string) => void
}): PlaceLists {
  let row = firstRow
  let created: readonly MemoList[] = []
  const changes = new Map<string, ListChange>()
  const listeners = new Set<() => void>()
  let queue: Promise<void> = Promise.resolve()
  /** 止めている間だけ在る。`resume` で果たす。 */
  let hold: { released: Promise<void>; release: () => void } | null = null
  let shown: PlaceListsSnapshot = { listIds: row.listIds, created }

  function emit() {
    const listIds = row.listIds.filter((listId) => changes.get(listId)?.selected !== false)
    for (const [listId, change] of changes) {
      if (change.selected && !row.listIds.includes(listId)) listIds.push(listId)
    }
    const unchanged =
      created === shown.created &&
      listIds.length === shown.listIds.length &&
      listIds.every((listId, index) => listId === shown.listIds[index])
    if (unchanged) return
    shown = { listIds, created }
    for (const listener of [...listeners]) listener()
  }

  function press(listId: string, selected: boolean) {
    const change = changes.get(listId) ?? { selected, waiting: 0, stored: null }
    changes.set(listId, { ...change, selected, waiting: change.waiting + 1 })
    emit()
    queue = queue.then(() => sendNext(listId, selected))
  }

  async function sendNext(listId: string, selected: boolean) {
    await hold?.released
    if (isClosed()) return
    const result = await send(listId, selected)
    // 送っている間に止められたら、返事を扱うのも再開まで待つ(削除が通れば、失敗を知らせない)。
    await hold?.released
    if (isClosed()) return
    settle(listId, result.ok ? selected : null)
    if (!result.ok) onFailed(result.reason)
  }

  /** `saved` は通った値。落ちた時は null。 */
  function settle(listId: string, saved: boolean | null) {
    const change = changes.get(listId)
    if (change === undefined) return
    const waiting = change.waiting - 1
    const stored = saved ?? change.stored
    if (waiting > 0 || saved !== null) changes.set(listId, { ...change, waiting, stored })
    // 最後の 1 つが落ちた。前に通った値が在ればそこへ、無ければ `row` へ戻す。
    else if (stored !== null) changes.set(listId, { selected: stored, waiting, stored })
    else changes.delete(listId)
    emit()
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    snapshot: () => shown,
    sync(nextRow, lists) {
      if (nextRow !== row) {
        row = nextRow
        // 返事が揃った出し入れが `row` に出ていたら、重ねるのをやめる。
        for (const [listId, change] of changes) {
          if (change.waiting === 0 && row.listIds.includes(listId) === change.selected) changes.delete(listId)
        }
      }
      if (created.some((list) => lists.some((known) => known.id === list.id))) {
        created = created.filter((list) => !lists.some((known) => known.id === list.id))
      }
      emit()
    },
    change(next) {
      const now = shown.listIds
      for (const listId of next) if (!now.includes(listId)) press(listId, true)
      for (const listId of now) if (!next.includes(listId)) press(listId, false)
    },
    addCreated(list) {
      created = [...created, list]
      press(list.id, true)
    },
    pause() {
      // 開き直した画面からもう 1 回来ても、前の待ちを失わない。
      if (hold !== null) return
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      hold = { released, release }
    },
    resume() {
      hold?.release()
      hold = null
    },
  }
}
