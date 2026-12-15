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
export type SharedListsState = { open: false } | { open: true; lists: readonly SharedListSummary[] }

/** 門の判定(`gateOpen`)と自分の一時リストの読み(`own`・失敗は null)から入口の状態を作る。読みの失敗は閉じる側。 */
export function toSharedListsState(
  gateOpen: boolean,
  own: readonly (SharedListSummary & { token?: unknown })[] | null,
): SharedListsState {
  if (!gateOpen || own === null) return { open: false }
  return {
    open: true,
    lists: own.map((list) => ({
      id: list.id,
      name: list.name,
      placeCount: list.placeCount,
      expiresAt: list.expiresAt,
      createdAt: list.createdAt,
    })),
  }
}
