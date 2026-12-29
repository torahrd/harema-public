import { MEMO_ICONS, MEMO_ICON_VIEWBOX, type MemoIconName } from '@harema/shared/memo'

/** メモの画面のアイコン。隣に字が在るか、押す物の側に `aria-label` を付けるので、読み上げからは外す。 */
export function MemoIcon({ name, size }: { name: MemoIconName; size: number }) {
  return (
    <svg className="memo-icon" width={size} height={size} viewBox={MEMO_ICON_VIEWBOX} aria-hidden="true">
      <path d={MEMO_ICONS[name]} />
    </svg>
  )
}
