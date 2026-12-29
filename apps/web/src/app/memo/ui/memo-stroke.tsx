import { MEMO_STROKES, MEMO_STROKE_WIDTH, type MemoStrokeName } from '@harema/shared/memo'

/** 線だけの小さな印(戻る・開く・消す)。押す物の側に名前(字か `aria-label`)を付けるので、読み上げからは外す。 */
export function MemoStroke({ name }: { name: MemoStrokeName }) {
  const { width, height, d } = MEMO_STROKES[name]
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={MEMO_STROKE_WIDTH} />
    </svg>
  )
}
