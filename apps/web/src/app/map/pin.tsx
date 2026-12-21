import type { PinMark } from '@harema/shared/lists'
import { MONO_PIN, PIN_MARK_CENTER, pinPalette, type PinScheme, type PinStatus } from '@harema/shared/pin-colors'
import { useColorScheme } from './use-color-scheme'

/** ピンの輪郭の path(24×30)。一覧の地図の灰色のピン(saved/list-pin.tsx)と共有する。 */
export const PIN_OUTLINE_PATH =
  'M12 1.3 C6 1.3 1.7 5.7 1.7 11 C1.7 18 12 28.6 12 28.6 C12 28.6 22.3 18 22.3 11 C22.3 5.7 18 1.3 12 1.3 Z'

/**
 * リストのアイコン(1 文字)を出す字体。本文の字体を先に(数字・# を本文と同じ形にする)、絵文字は絵文字の字体。
 * 並びは globals.css の `--ff-sans` と揃える(総称の sans-serif は絵文字の字体の後ろ)。
 */
const ICON_FONT =
  'var(--font-noto-sans, \'Noto Sans\'), var(--font-noto-sans-jp, \'Noto Sans JP\'), "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** 輪郭・塗り・中の印の色(CSS の値か、`#RRGGBB`)。`inner` は行きたいの中の輪・また行きたいの中の丸。 */
type PinColors = { fill: string; stroke: string; inner: string }

/** 既定の色(基本の色を選んでいない人): globals.css の pin トークン(明暗は `@media` で切り替わる)。 */
const CSS_COLORS: Record<PinStatus, PinColors> = {
  want_to_go: { fill: 'var(--pin-want-fill)', stroke: 'var(--pin-want-stroke)', inner: 'var(--pin-want-stroke)' },
  visit_again: { fill: 'var(--pin-again-fill)', stroke: 'var(--pin-again-stroke)', inner: 'var(--pin-again-core)' },
}

/** `base` が null なら CSS の値のまま(DOM の属性は今と同じ)。選んだ色なら `pinPalette` の値を直に入れる。 */
function colorsFor(status: PinStatus, base: string | null, scheme: PinScheme): PinColors {
  if (base === null) return CSS_COLORS[status]
  const palette = pinPalette(status, base, scheme)
  return { fill: palette.fill, stroke: palette.stroke, inner: palette.inner }
}

/**
 * リストのアイコンつきのピン(所有者の決定 2026-11-16・harema#152)。24×30 のまま、頭の中の丸の代わりに
 * アイコンを中心 (12, 11) に 12px で置く。また行きたいは、アイコンの下に直径 15(r 7.5)の丸い地(`--pin-plain-fill`。行きたいの中の `--pin-want-fill` とは別の札)を敷く。
 * 輪郭の path・色・太さは状態ごとに `Pin` のアイコンなしと同じ(色と形の区別を残す)。
 * `<text>` には `fill` を明示する(根の `fill="none"` が字にも効いて絵が出なくなるため)。
 */
function IconPin({ status, icon, colors }: { status: PinStatus; icon: string; colors: PinColors }) {
  const again = status === 'visit_again'
  return (
    <svg
      viewBox="0 0 24 30"
      width="24"
      height="30"
      fill="none"
      style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(var(--pin-shadow))' }}
    >
      <path
        d={PIN_OUTLINE_PATH}
        fill={colors.fill}
        stroke={colors.stroke}
        strokeWidth={again ? '1' : '1.7'}
      />
      {again && <circle cx="12" cy="11" r="7.5" fill="var(--pin-plain-fill)" />}
      <text
        x="12"
        y="11.4"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="12"
        style={{ fontFamily: ICON_FONT }}
        fill={again ? 'var(--fg-1)' : 'var(--pin-want-glyph)'}
      >
        {icon}
      </text>
    </svg>
  )
}

/**
 * モノトーンのピン(色のモードで、色のリストに入った店。#438 の 3)。24×30・輪郭は `PIN_OUTLINE_PATH`・影は今の `--pin-shadow`。
 * 値は shared の `MONO_PIN`(明暗で別)。頭の丸にリストの色を置く。基本の色の設定には左右されない。
 */
function MonoPin({ status, color, scheme }: { status: PinStatus; color: string; scheme: PinScheme }) {
  const spec = MONO_PIN[scheme][status]
  const { cx, cy } = PIN_MARK_CENTER
  return (
    <svg
      viewBox="0 0 24 30"
      width="24"
      height="30"
      fill="none"
      style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(var(--pin-shadow))' }}
    >
      <path d={PIN_OUTLINE_PATH} fill={spec.fill} stroke={spec.stroke} strokeWidth={spec.strokeWidth} />
      {spec.under !== null && <circle cx={cx} cy={cy} r={spec.under.r} fill={spec.under.fill} />}
      <circle
        cx={cx}
        cy={cy}
        r={spec.dot.r}
        fill={color}
        stroke={spec.dot.edge?.color}
        strokeOpacity={spec.dot.edge?.opacity}
        strokeWidth={spec.dot.edge?.width}
      />
    </svg>
  )
}

/**
 * 状態別ピン(spec §7 / design Pin.dc.html sys="a" を逐語移植)。24×30px・viewBox 0 0 24 30。
 * 行きたい(want_to_go)= 藍の輪郭 / また行きたい(visit_again)= 金の充填。もういいは地図に
 * 出さない(クエリ層で除外)ので描かない。色・drop-shadow は globals.css の pin トークン
 * (@media 追従・Tailwind の dark バリアントは使わない)。押すと詳細へ行く処理は
 * このコンポーネントでなく map-screen 側(`AdvancedMarker` の `onClick`)が持つ。
 *
 * `mark`(`pinMarkFor` の答え): basic = 今の基本のピン・icon = リストのアイコンつき・mono = モノトーンのピン。
 * `base` は利用者が選んだ基本の色(null = 既定。null の間は CSS の値のまま描き、DOM の属性は今と同じ)。モノトーンは `base` に左右されない。
 */
export function Pin({ status, mark, base }: { status: PinStatus; mark: PinMark; base: string | null }) {
  const scheme = useColorScheme()
  if (mark.kind === 'mono') {
    return <MonoPin status={status} color={mark.color} scheme={scheme} />
  }
  const colors = colorsFor(status, base, scheme)
  if (mark.kind === 'icon') {
    return <IconPin status={status} icon={mark.icon} colors={colors} />
  }
  if (status === 'visit_again') {
    return (
      <svg
        viewBox="0 0 24 30"
        width="24"
        height="30"
        fill="none"
        style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(var(--pin-shadow))' }}
      >
        <path d={PIN_OUTLINE_PATH} fill={colors.fill} stroke={colors.stroke} strokeWidth="1" />
        <circle cx="12" cy="11" r="3.3" fill={colors.inner} />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 24 30"
      width="24"
      height="30"
      fill="none"
      style={{ display: 'block', overflow: 'visible', filter: 'drop-shadow(var(--pin-shadow))' }}
    >
      <path d={PIN_OUTLINE_PATH} fill={colors.fill} stroke={colors.stroke} strokeWidth="1.7" />
      <circle cx="12" cy="11" r="3.6" stroke={colors.inner} strokeWidth="1.7" />
    </svg>
  )
}
