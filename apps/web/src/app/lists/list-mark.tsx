'use client'

import { usePinSettings } from '@/lib/pin-settings/context'

/**
 * リストの色の丸(色のモードで、アイコンの代わりに出す)。縁は #171918・不透明度 0.35・太さ 0.7(ピンの色の丸の縁と同じ)。
 * 直径は 10(地図の絞りの札・保存のシートの「リスト」の行・一覧の行の札・店舗詳細のリスト)と、32(丸の色見本の格子 `_ui/swatch-picker.tsx`)。縁は大きさによらず同じ。
 * リストの画面の行・リストを選ぶシートの行は丸でなくモノトーンのピン(`IconSlot`)。
 */
export function ColorDot({ color, size }: { color: string; size: 10 | 32 }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        flex: 'none',
        boxSizing: 'border-box',
        width: size,
        height: size,
        borderRadius: '50%',
        background: color,
        border: '0.7px solid rgba(23, 25, 24, 0.35)',
      }}
    />
  )
}

/** 色のモードか(設定が開いていて、分け方が色)。閉じている間は `listMode` が `icon` なので、`listMode` だけを見ればよい。 */
export function useColorMode(): boolean {
  return usePinSettings().listMode === 'color'
}

/**
 * リストの名前の前に付ける印。アイコンのモード = アイコン(今のまま・無ければ何も出さない)、色のモード = 色の丸(色が無ければ何も出さない)。
 * 札・行の中の名前に添える所(絞りの札・保存のシートの行・店舗詳細)で使う。
 */
export function ListLabel({
  list,
  size = 10,
}: {
  list: { name: string; icon: string | null; color: string | null }
  size?: 10
}) {
  const colorMode = useColorMode()
  if (colorMode) {
    if (list.color === null) return <>{list.name}</>
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <ColorDot color={list.color} size={size} />
        {list.name}
      </span>
    )
  }
  return <>{list.icon !== null ? `${list.icon} ${list.name}` : list.name}</>
}
