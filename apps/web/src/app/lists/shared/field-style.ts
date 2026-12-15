import type { CSSProperties } from 'react'

/** 入力欄の枠(保存のシート `map/save-sheet.tsx` の `fieldStyle` と同じ値。フォーカスの輪も同じ)。 */
export const FOCUS_RING = '0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)'

export function fieldStyle(focused: boolean): CSSProperties {
  return {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    border: `1px solid ${focused ? 'var(--border-accent)' : 'var(--border)'}`,
    borderRadius: 'var(--radius-control)',
    padding: '11px 12px',
    fontFamily: 'var(--ff-sans)',
    // 16px は iOS がフォーカス時に自動ズームしない下限。プレースホルダもこの寸を継がせる。
    fontSize: 16,
    color: 'var(--fg-1)',
    background: 'var(--surface)',
    outline: 'none',
    boxShadow: focused ? FOCUS_RING : 'none',
    scrollMarginTop: 8,
    transition: 'border-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease)',
  }
}

/** メモの欄(保存のシートのメモの欄と同じ値: 高さ 67・上の余白 11px・行 27px・2 行ぶん)。 */
export function memoFieldStyle(focused: boolean): CSSProperties {
  return { ...fieldStyle(focused), padding: '11px 12px 0', height: 67, lineHeight: '27px', resize: 'none' }
}

/** 一覧の頭の「選ぶ」と同じ値の小さなボタン(「このメモを使う」「変更する」)。 */
export const SMALL_BUTTON_STYLE: CSSProperties = {
  fontFamily: 'var(--ff-sans)',
  fontSize: 13,
  lineHeight: '20px',
  letterSpacing: '0.02em',
  flex: 'none',
  height: 36,
  boxSizing: 'border-box',
  padding: '0 12px',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-control)',
  background: 'var(--surface)',
  color: 'var(--fg-1)',
  cursor: 'pointer',
}
