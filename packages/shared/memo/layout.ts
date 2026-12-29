/**
 * メモの画面(一覧・地図・店)の寸法と色。web は CSS の px、iPhone は pt で、同じ値を使う。
 * 値の正本は harema#454 で決まった見た目(2026-12-28 15:04 JST「OK」)の実測。画面の側に同じ値を書き直さない。
 */

export type MemoScheme = 'light' | 'dark'

export type MemoColors = {
  /** 地 */
  readonly bg: string
  /** 字 */
  readonly ink: string
  /** 薄い字(ジャンル・場所・見出し・選んでいない物)。さらに透かして薄くするのは、欄の見本の字(`MEMO_PLACEHOLDER_OPACITY`)だけ。 */
  readonly sub: string
  /** 触れる字の下線 */
  readonly underline: string
  /** 罫 */
  readonly hair: string
}

export const MEMO_COLORS: Record<MemoScheme, MemoColors> = {
  light: { bg: '#FFFFFF', ink: '#262626', sub: '#6B6B6B', underline: '#B4B4B4', hair: '#D9D9D9' },
  dark: { bg: '#000000', ink: '#EEEEEE', sub: '#A0A0A0', underline: '#5C5C5C', hair: '#3A3A3A' },
}

/** 欄の見本の字の濃さ。薄い字(`sub`)に掛ける。 */
export const MEMO_PLACEHOLDER_OPACITY = 0.8

/** 組み(左の列・間・右の余白)。左の列は右揃え、右の列の左端は `left + gap` で、全部の画面で動かさない。 */
export type MemoColumns = { readonly left: number; readonly gap: number; readonly right: number }

/** これ以下の幅では狭い組みにする。 */
export const MEMO_NARROW_MAX = 359

const COLUMNS: MemoColumns = { left: 104, gap: 22, right: 26 }
const COLUMNS_NARROW: MemoColumns = { left: 88, gap: 20, right: 20 }

export function memoColumns(width: number): MemoColumns {
  return width <= MEMO_NARROW_MAX ? COLUMNS_NARROW : COLUMNS
}

/** 字の大きさと行の高さ。太字は使わない。 */
export const MEMO_TYPE = {
  /** 店の画面の店名 */
  title: { size: 27, line: 40 },
  /** 一覧の店名・タブ・店の画面の行 */
  name: { size: 18, line: 28 },
  /** 下の帯・状態 */
  bar: { size: 17, line: 48 },
  /** メモ */
  memo: { size: 16, line: 32 },
  /** ジャンル・見出し・「徒歩圏内だけ」・「戻る」・「削除する」 */
  small: { size: 14, line: 28 },
  /** 場所・徒歩の時間 */
  place: { size: 13, line: 20 },
} as const

/** 欧文と数字(EB Garamond)を、和文に対して拡大する割合。 */
export const MEMO_LATIN_SCALE = 1.08

/** 場所の前の線(リストの色)。`rise` は場所の字の基準の線から上へ。 */
export const MEMO_LINE = { width: 19.5, height: 1, gap: 7, rise: 4 } as const

/** 押せる範囲の下限。 */
export const MEMO_HIT = 44

/** 上のタブ。`top` は安全域からの距離。`tight` は送った時と地図の時。 */
export const MEMO_TABS = {
  height: 48,
  gap: 26,
  gapNarrow: 20,
  top: 52,
  topTight: 16,
  /** 字の下の線(下端からの距離と太さ)。 */
  line: { bottom: 7, height: 1 },
  lineTight: { bottom: 5, height: 3 },
  /** 選んだタブの上の縦棒(安全域からの距離)。 */
  mark: { top: 28, width: 5, height: 17 },
  /** これより下へ送ると寄る。 */
  tightAfter: 10,
} as const

/** 一覧の「＋」。`center` は安全域からの距離。 */
export const MEMO_PLUS = { center: 132, size: 13, stroke: 1.1, hitWidth: 44, hitHeight: 40 } as const

/** 一覧の行。`firstName` は安全域から 1 行目の店名の上端まで。 */
export const MEMO_ROW = {
  firstName: 153,
  top: 13,
  bottom: 12,
  height: 73,
  /** 選んだ行・書いたばかりの行の、字の左の縦棒。 */
  mark: { width: 5, height: 17, top: 19 },
  pencil: 23,
  headingTop: 34,
} as const

/** 下の帯。`height` は安全域(下)を足す前。 */
export const MEMO_BAR = {
  height: 82,
  /** 画面の下端より下へ沈める分(上の端は、安全域から `height - sink`)。 */
  sink: 2,
  top: 12,
  item: 48,
  itemPadding: 12,
  left: 30,
  leftNarrow: 14,
  pencil: 26,
  mark: { width: 4, height: 16, top: 16, left: 1 },
} as const

/** 地図。`top` は安全域から、`height` は 330 と画面の高さの 37% の小さい方。 */
export const MEMO_MAP = { top: 78, maxHeight: 330, heightRatio: 0.37, filterRow: 44, listGap: 30 } as const

export function memoMapHeight(screenHeight: number): number {
  return Math.round(Math.min(MEMO_MAP.maxHeight, screenHeight * MEMO_MAP.heightRatio))
}

/** 店の画面。`back`・`title` は安全域から。 */
export const MEMO_SHOP = {
  back: 46,
  title: 50,
  metaGap: 10,
  statusGap: 52,
  statusLeft: 30,
  memoGap: 46,
  memoSide: 30,
  rowsGap: 42,
  row: 56,
  icon: 21,
  trashIcon: 19,
  deleteBottom: 14,
  deleteGapMin: 40,
  underlineOffset: 7,
} as const

/**
 * 「Google Maps」の印。`top` は前の物の下から印の上端まで、`bottom` は印の下の空き。文字の大きさでは変えない。
 * Google の決まりは、高さ 16〜19・空きは左右と上が 10 以上、下が 5 以上。
 */
export const MEMO_GOOGLE = {
  height: 16,
  /** 一覧と、地図の下の一覧の末尾 */
  list: { top: 30, bottom: 14 },
  /**
   * 店の画面と、保存の前の詳細の「シェア」の下。`bottom` は一番狭い時の空きで、画面が余れば空く(見本の画面では 30)。
   * 合わせて 45 なので、メモが 2 行までなら、高さ 844 以上の iPhone で「削除する」が動かない。
   */
  shop: { top: 22, bottom: 7 },
} as const

/** 「設定」の画面。`back`・`title`・`rows` は安全域から上の端まで。 */
export const MEMO_SETTINGS = {
  back: 46,
  title: { top: 56, size: 22, line: 28 },
  rows: 128,
  row: 46,
  /** 初めの行だけ高い。 */
  firstRow: 48,
  /** 行の下端から線まで。 */
  line: 7,
  /** 塊の間。言語は、外観のすぐ下に続ける。 */
  sectionGap: 34,
  choiceGap: 22,
  /** 選んだ物の下の線が伸びる時間。 */
  drawMs: 220,
  /** 下線の付く行の、字の上と下の空き(字の行の高さは `MEMO_TYPE.name`)。 */
  linkPad: 9,
} as const

/** リストを作る・直す画面。`name`・`line`・`swatches` は安全域から上の端まで。 */
export const MEMO_LIST_EDIT = {
  name: { top: 46, height: 48, size: 22, line: 32 },
  line: 86,
  swatches: 114,
  columns: 6,
  swatchRow: 48,
  dot: 26,
  /** 選んだ丸の輪(地の色の幅と、字の色の輪の外側まで)。 */
  ring: { gap: 3, outer: 4.5 },
  side: 30,
  removeGap: 22,
  removeSize: 16,
  /** 「決定」の下の空き(安全域に足す)。 */
  doneBottom: 20,
} as const

/** 知らせ。下の帯の上の端(キーボードが出ている間はその上の端)から `gap` 上に置く。 */
export const MEMO_NOTE = {
  side: 30,
  gap: 12,
  size: 15,
  line: 24,
  padding: { y: 12, x: 16 },
  rise: 8,
  fadeMs: 220,
  visibleMs: 2600,
} as const

/** 知らせの下端の、画面の下端からの距離。`barHeight` は下の帯の高さ(安全域と文字の大きさの分を含む)。 */
export function memoNoteBottom(barHeight: number, keyboardHeight: number): number {
  return Math.max(barHeight - MEMO_BAR.sink, keyboardHeight) + MEMO_NOTE.gap
}

/** 知らせの文と、次の一手(`tail`)をつなぐ。欧文の文の後にだけ空白を入れる。 */
export function memoNoteText({ body, tail }: { readonly body: string; readonly tail?: string }): string {
  if (tail === undefined || tail === '') return body
  return /[\x21-\x7e]$/.test(body) ? `${body} ${tail}` : body + tail
}

/** 一覧と地図が替わる動き。`rowsY` は並びが入ってくる距離(地図へは上から、一覧へは下から)。 */
export const MEMO_SWITCH = {
  rowsY: 40,
  rowsOpacity: 0.2,
  rowsMs: 320,
  rowsEasing: [0.2, 0.7, 0.2, 1],
  /** タブと見出しの行が、前の画面での位置から動く時間(寄る動きと同じ曲線)。 */
  moveMs: 280,
  fadeMs: 200,
  mapMs: 300,
} as const

/** 動き。「動きを減らす」の設定では全部止める。 */
export const MEMO_MOTION = { enterX: 28, enterUpY: 20, enterMs: 280, easing: [0.2, 0.7, 0.2, 1], tightMs: 280, tightEasing: [0.3, 0.05, 0.1, 1] } as const
