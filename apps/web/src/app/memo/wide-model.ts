/** 広い画面(web だけ)の計算。一覧・店などの画面・地図を横に並べる。 */
import { distanceMeters, isCovered, layersOverViews, topLayer, withinWalk, type MemoLayer, type MemoPosition, type MemoRow } from '@harema/shared/memo'

/** 幅の境と、一覧と店などの画面の幅(px)。CSS の `@media` は変数を読めないので、css の側にも同じ数を書く(test/wide-css.test.mjs が照らす)。 */
export const MEMO_WIDE = { two: 800, three: 1180, column: 393 } as const

/** `phone` = 1 画面ずつ・`two` = 一覧と地図(店の画面は一覧の所)・`three` = 一覧と店の画面と地図。 */
export type MemoForm = 'phone' | 'two' | 'three'

export type WidePress = { readonly list: boolean; readonly bar: boolean; readonly map: boolean }

const TYPING: readonly MemoLayer['kind'][] = ['draft', 'list', 'tempSend', 'tempWrite']

/**
 * 一覧・下の帯・地図を押せるか。`held` は、上に窓が出ている間か、往復の間。
 * `phone` の一覧と地図は、選んでいる方だけが前に出るので、呼ぶ側がそれも見る。
 */
export function wideState(form: MemoForm, layers: readonly MemoLayer[], held: boolean): WidePress {
  const covered = isCovered(layers)
  // 「店を選択」の下に在る重なりは、見えていない。
  const over = layersOverViews(layers)
  const writing = topLayer(over, 'write') !== undefined
  if (form === 'phone') return { list: !covered, bar: !covered && !writing, map: !covered && !writing }
  // 書いた字を失わないよう、書く行・詳細・リスト・一時リストを送る前と書く所の間は、一番上だけを押せるようにする。
  const typing = writing || over.some(({ kind }) => TYPING.includes(kind))
  if (held || typing) return { list: !covered, bar: false, map: false }
  const beside = form === 'three' || !covered
  return { list: beside, bar: beside, map: true }
}

/** 「徒歩圏内だけ」の時に、一覧に残す行。店を絞る決まりは、地図(`mapShops`)と同じ。 */
export function walkRows(rows: readonly MemoRow[], from: MemoPosition): MemoRow[] {
  return rows.filter(({ position }) => position !== null && withinWalk(distanceMeters(from, position)))
}
