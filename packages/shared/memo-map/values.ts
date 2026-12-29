/**
 * 新しい地図の画面の値。web は CSS の px、iPhone は pt で、同じ値を使う。
 * 値の正本は harema#454 で決まった見た目の実測。縮尺は Google の地図のズームに直してある。
 */

/** `range`・`walk` は上限(これより寄らない)、`selected`・`empty` はその値。 */
export const MEMO_MAP_ZOOM = { range: 13.2, walk: 14.4, selected: 13.4, empty: 12.8 } as const

/** 店・輪を収める時の、地図の端からの余白。 */
export const MEMO_MAP_PAD = {
  range: { x: 40, top: 50, bottom: 34 },
  walk: { x: 12, top: 44, bottom: 24 },
} as const

/** 地図がこれより低い時は、上下の余白を同じ割合で縮める。`rangeTop` はピンの頭が切れない下限。 */
export const MEMO_MAP_PAD_LOW = { height: 210, rangeTop: 34 } as const

/** 選んだ店のピンの先は、地図の中央からこれだけ下(ピンと店名を合わせて中央に見せる)。 */
export const MEMO_MAP_TIP = 12

/** ピンを押して行へ送る時の、行の頭の上の空き。 */
export const MEMO_MAP_ROW_TOP = 10

/** 並びの位置を替えるのは、これ以上動いた時(m)。 */
export const MEMO_MAP_MOVED_M = 200

/** 地図の動き。初めが速い 1 − (1 − u)³。 */
export const MEMO_MAP_FLY = { ms: 460 } as const

/** 選んだピンの大きさと、替わる時間。 */
export const MEMO_MAP_PIN = { scale: 1.4, ms: 200 } as const

/** ピンの横の店名。`gap` はピンの先から横、`rise` は先から字の箱の上端まで、`edge` は画面の端との空き。 */
export const MEMO_MAP_NAME = { gap: 22, rise: 38, edge: 6 } as const

/** 徒歩圏内の輪の線。半径は `@harema/shared/memo` の `WALK_LIMIT_M`。 */
export const MEMO_MAP_RING = { light: '#5a6f84', dark: '#a5b8ca', opacity: 0.55 } as const
