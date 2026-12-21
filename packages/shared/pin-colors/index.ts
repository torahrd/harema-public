/**
 * ピンの色の決め方(react・DB の型は import しない)。web と mobile のピンが同じ設定から同じ色を作る
 * (同じ設定で面ごとに違う色のピンにならないため)。出どころ: 単位 pin-color の PLAN 4.2・Issue #438。
 * 色の導き方の式は、所有者に出した比較画像(Q1 の推す案 A)を描いた台本の `darker`・`tint` と同じ。
 */

export type PinScheme = 'light' | 'dark'
export type PinStatus = 'want_to_go' | 'visit_again'

/** ピンの描き方 1 組。`inner` は行きたいの中の輪・また行きたいの中の丸の色。 */
export type PinPalette = {
  readonly fill: string
  readonly stroke: string
  readonly strokeWidth: number
  readonly inner: string
}

/**
 * 既定のピンの値(今のトークンそのまま)。web の `globals.css` の `--pin-want-*`・`--pin-again-*`(明は 134〜143 行・暗は 277〜285 行)と
 * mobile の `PIN_TOKENS_LIGHT/DARK` の want*・again* が同じ値。テスト S-1・M-1 が一字ごとに照らす。
 */
export const PIN_DEFAULTS: Record<PinScheme, Record<PinStatus, PinPalette>> = {
  light: {
    want_to_go: { fill: '#BCCDDD', stroke: '#1D4063', strokeWidth: 1.7, inner: '#1D4063' },
    visit_again: { fill: '#C8984D', stroke: '#A67D39', strokeWidth: 1, inner: '#96702D' },
  },
  dark: {
    want_to_go: { fill: '#BCCDDD', stroke: '#1D4063', strokeWidth: 1.7, inner: '#1D4063' },
    visit_again: { fill: '#C8984D', stroke: '#8A6A32', strokeWidth: 1, inner: '#7C5E2C' },
  },
}

/** 既定の基本の色(利用者が選ぶ色の既定)。選んだ色がこれと同じなら、既定のピンの値をそのまま使う。 */
export const DEFAULT_BASE: Record<PinStatus, string> = {
  want_to_go: '#1D4063',
  visit_again: '#C8984D',
}

const HEX = /^#[0-9A-F]{6}$/

/**
 * 見本の色(色を選ぶ部品が並べる物。表示の設定の「行きたい」「また行きたい」とリストの編集の「リストの色」の 3 か所が同じ並びを使う)。
 * 丸の色見本の格子の並び(所有者 2026-12-21 20:32 JST の指摘・21:37 JST 決定カード「案 Y(推す)」= 36 色。値と決め方は単位 pin-color の design/DESIGN.md の Q5)。
 * 列 = 色相、段 = 濃さ(上が明るい)。12 色相を `PIN_SWATCH_COLUMNS` 列ずつの 2 帯(上 = 赤・橙・黄・黄緑・緑・青緑、下 = 緑みの青・空色・青・青紫・紫・赤紫)にし、
 * 並びは帯ごと・段ごとの行の順(上の帯の明の 6 → 中の 6 → 濃の 6 → 下の帯の明 → 中 → 濃)。1 帯の段の数は `PIN_SWATCH_ROWS_PER_BAND`。
 * 金(上の帯の黄の明)と藍(下の帯の青紫の濃)は既定の基本の色と同じ値。OS・ブラウザの色の画面は使わず、ここから選ぶ(所有者 2026-12-21 19:09 JST「選ぶ形式にしろ」)。
 * 色の並びを書く所はここだけ(テスト W-8・M-8 が画面の側に書かれていないことを照らす)。
 */
export const PIN_SWATCHES: readonly string[] = [
  // 上の帯の明の段(左から 赤・橙・黄・黄緑・緑・青緑)
  '#EC8594', // 明るい赤
  '#DB9265', // 明るい橙
  '#C8984D', // 金
  '#A4A859', // 明るい黄緑
  '#76B171', // 明るい緑
  '#3DB695', // 明るい青緑
  // 上の帯の中の段(左から 赤・橙・黄・黄緑・緑・青緑)
  '#C56373', // 赤
  '#B57145', // 橙
  '#A37A39', // 黄
  '#818639', // 黄緑
  '#548E51', // 緑
  '#099274', // 青緑
  // 上の帯の濃の段(左から 赤・橙・黄・黄緑・緑・青緑)
  '#A04153', // 濃い赤
  '#905027', // 濃い橙
  '#7F5A19', // 濃い黄
  '#5F6519', // 濃い黄緑
  '#336D32', // 濃い緑
  '#006E56', // 濃い青緑
  // 下の帯の明の段(左から 緑みの青・空色・青・青紫・紫・赤紫)
  '#00B5BC', // 明るい緑みの青
  '#08B1DC', // 明るい空色
  '#5CA8EE', // 明るい青
  '#89A0EC', // 明るい青紫
  '#C291D7', // 明るい紫
  '#E087B8', // 明るい赤紫
  // 下の帯の中の段(左から 緑みの青・空色・青・青紫・紫・赤紫)
  '#009095', // 緑みの青
  '#028CAF', // 空色
  '#2F86C9', // 青
  '#657FC7', // 青紫
  '#9E6FB3', // 紫
  '#BB6595', // 赤紫
  // 下の帯の濃の段(左から 緑みの青・空色・青・青紫・紫・赤紫)
  '#016C70', // 濃い緑みの青
  '#006984', // 濃い空色
  '#00659F', // 濃い青
  '#1D4063', // 藍
  '#7B4F90', // 濃い紫
  '#974473', // 濃い赤紫
]

/** 格子の列の数(1 つの帯の色相の数)。 */
export const PIN_SWATCH_COLUMNS = 6

/** 1 つの帯の段の数(明・中・濃)。`PIN_SWATCHES.length` は 2 帯 × 列 × 段。 */
export const PIN_SWATCH_ROWS_PER_BAND = 3

/**
 * 選んだ丸の中のチェックの色。明るい丸なら真(墨 `#171918` を使う)・暗い丸なら偽(白を使う)。
 * 式は比較画像の台本 `gen-q5.js` の `isLight` と同じ(0.299r + 0.587g + 0.114b > 150)。
 */
export function swatchCheckInk(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** `value` が見本のどれかと一字も違わない時だけ真。見本の外の値・null は偽(部品はどの見本にも選んだ印を付けない)。 */
export function isSwatch(value: string | null): boolean {
  return value !== null && PIN_SWATCHES.includes(value)
}

/** 見本を押した値を、DB に持つ値にする。既定の色と同じ見本は null(既定の色を DB に書かない)。 */
export function storedBase(status: PinStatus, picked: string): string | null {
  return picked === DEFAULT_BASE[status] ? null : picked
}

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  )
}

function rgbToHsl([r0, g0, b0]: [number, number, number]): [number, number, number] {
  const r = r0 / 255
  const g = g0 / 255
  const b = b0 / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h /= 6
  }
  return [h, s, l]
}

function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const f = (t0: number): number => {
    let t = t0
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]
}

/** 選んだ色を少し暗くした色(HSL の明度 L から d を引く。金 #C8984D → 輪郭 #A67D39 の差を全ての色に当てる)。 */
function darker(hex: string, d: number): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex))
  return rgbToHex(hslToRgb([h, s, Math.max(0, l - d)]))
}

/** 選んだ色の淡い色(白へ t だけ寄せる。藍 #1D4063 → 白藍 #BCCDDD に近い)。 */
function tint(hex: string, t: number): string {
  return rgbToHex(hexToRgb(hex).map((v) => v + (255 - v) * t) as [number, number, number])
}

/**
 * 状態ごとのピンの値。`base` は利用者が選んだ基本の色(null・既定と同じ色は今の既定の値をそのまま返す)。
 * - 行きたい: 輪郭と中の輪 = 選んだ色・塗り = 選んだ色の淡い色(白へ 74%)。
 * - また行きたい: 塗り = 選んだ色・輪郭 = 明度を 0.10 下げた色・中の丸 = 明度を 0.16 下げた色。
 * 選んだ色の時は明暗で同じ値(既定の時だけ、また行きたいの輪郭と中の丸が暗い外観で変わる)。
 * `base` が `#RRGGBB`(大文字)でない時は既定の値(読みの入口が先に直す)。
 */
export function pinPalette(status: PinStatus, base: string | null, scheme: PinScheme): PinPalette {
  if (base === null || base === DEFAULT_BASE[status] || !HEX.test(base)) {
    return PIN_DEFAULTS[scheme][status]
  }
  if (status === 'want_to_go') {
    return { fill: tint(base, 0.74), stroke: base, strokeWidth: 1.7, inner: base }
  }
  return { fill: base, stroke: darker(base, 0.1), strokeWidth: 1, inner: darker(base, 0.16) }
}

/** モノトーンのピン(色のモードで、色のリストに入った店)の値。#438 の 3 の逐語。24×30・輪郭は `PIN_OUTLINE_PATH`・影は今のまま。 */
export type MonoPinSpec = {
  readonly fill: string
  readonly stroke: string
  readonly strokeWidth: number
  /** 色の丸の下に敷く丸(また行きたい・明るい外観だけ)。無ければ null。 */
  readonly under: { readonly r: number; readonly fill: string } | null
  /** 頭の色の丸(中心 (12, 11))。`edge` は丸の縁(地図や塗りに近い色を選んでも見えるため)。 */
  readonly dot: {
    readonly r: number
    readonly edge: { readonly color: string; readonly opacity: number; readonly width: number } | null
  }
}

/** ピンの頭の中心(24×30 の座標)。 */
export const PIN_MARK_CENTER = { cx: 12, cy: 11 } as const

export const MONO_PIN: Record<PinScheme, Record<PinStatus, MonoPinSpec>> = {
  light: {
    want_to_go: {
      fill: '#FFFFFF',
      stroke: '#171918',
      strokeWidth: 1.7,
      under: null,
      dot: { r: 5.6, edge: { color: '#171918', opacity: 0.35, width: 0.7 } },
    },
    visit_again: {
      fill: '#2A2D2B',
      stroke: '#171918',
      strokeWidth: 1,
      under: { r: 6.9, fill: '#FFFFFF' },
      dot: { r: 5.6, edge: null },
    },
  },
  dark: {
    want_to_go: {
      fill: '#2A2D2B',
      stroke: '#FAFAFA',
      strokeWidth: 1.7,
      under: null,
      dot: { r: 5.6, edge: { color: '#FAFAFA', opacity: 0.5, width: 0.7 } },
    },
    visit_again: {
      fill: '#FAFAFA',
      stroke: '#171918',
      strokeWidth: 1,
      under: null,
      dot: { r: 5.6, edge: { color: '#171918', opacity: 0.35, width: 0.7 } },
    },
  },
}
