/**
 * 一時リストの 1 行と入口の状態(「リスト」の画面の一時リストの段・「リストに入れる」のシートの段・一覧の「選ぶ」の帯の数え)。
 * react・DB・Next を import しない純粋な部品(node のテストが直接読む)。client へ渡すのはこの 5 つだけ(リンクの値 `token` は詳細の画面にだけ渡す)。
 */
export type SharedListSummary = {
  id: string
  name: string
  placeCount: number
  /** ISO 8601。 */
  expiresAt: string
  /** ISO 8601(期限の変え方の文に使う)。 */
  createdAt: string
}

/** 入口の状態。門が開いている人にだけ `open`。偽・読みの失敗は入口を出さない(閉じる側)。 */
export type SharedListsState =
  | { open: false }
  | {
      open: true
      lists: readonly SharedListSummary[]
      /**
       * この単位(temp-list-unsaved)で足す入口(作る行と 0 個の時の段・作成するシートと詳細の 2 行・保存した店の一覧の下書きの帯・
       * 共有の保存のシートの「一時リストに入れる」)を出してよいか(DB の `shared_lists_search_open()`)。偽の時は今の画面のまま。
       */
      searchOpen: boolean
    }

/**
 * 門の判定(`gateOpen`)と自分の一時リストの読み(`own`・失敗は null)から入口の状態を作る。読みの失敗は閉じる側。
 * `searchOpen`(`shared_lists_search_open()` の読み。失敗は false)は、`open` の時だけ状態に載せる。
 */
export function toSharedListsState(
  gateOpen: boolean,
  own: readonly (SharedListSummary & { token?: unknown })[] | null,
  searchOpen: boolean,
): SharedListsState {
  if (!gateOpen || own === null) return { open: false }
  return {
    open: true,
    searchOpen,
    lists: own.map((list) => ({
      id: list.id,
      name: list.name,
      placeCount: list.placeCount,
      expiresAt: list.expiresAt,
      createdAt: list.createdAt,
    })),
  }
}
