import type { CSSProperties } from 'react'

/** `--memo-line-color` に色を入れる style。null は CSS の側の既定(線 = 薄い字の色・タブ = 字の色)。 */
export function lineColorStyle(color: string | null): CSSProperties | undefined {
  if (color === null) return undefined
  const style: CSSProperties & { '--memo-line-color': string } = { '--memo-line-color': color }
  return style
}

/** 場所の前の線。`colors` は `lineColors` の答え(1 本を等分して塗る)。 */
export function MemoLine({ colors }: { colors: readonly (string | null)[] }) {
  return (
    <span className="memo-line" aria-hidden="true">
      {colors.map((color, index) => (
        <i key={index} style={lineColorStyle(color)} />
      ))}
    </span>
  )
}
