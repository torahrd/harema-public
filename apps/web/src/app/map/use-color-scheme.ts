'use client'

import { ColorScheme } from '@vis.gl/react-google-maps'
import { useSyncExternalStore } from 'react'
import type { PinScheme } from '@harema/shared/pin-colors'
import { currentLook, subscribeLook, type MemoLook } from '@/lib/look'

const QUERY = '(prefers-color-scheme: dark)'

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', onChange)
  const unsubscribeLook = subscribeLook(onChange)
  return () => {
    media.removeEventListener('change', onChange)
    unsubscribeLook()
  }
}

function getSnapshot(): PinScheme {
  const look = currentLook()
  if (look !== 'system') return look
  return window.matchMedia(QUERY).matches ? 'dark' : 'light'
}

/**
 * 今の外観(外観の選び。「端末と同じ」なら OS の明暗)。選んだ色のピンとモノトーンのピンは、値を CSS の `@media` でなく JS で引くので、ここで読む
 * (globals.css の pin トークンは `@media (prefers-color-scheme: dark)` で切り替わる。Tailwind の dark バリアントは使わない)。
 * サーバの描画では明(地図のピンは client だけで描く)。
 */
export function useColorScheme(): PinScheme {
  return useSyncExternalStore(subscribe, getSnapshot, () => 'light')
}

/** 外観の選び(端末と同じ・明るい・暗い)。サーバの描画では「端末と同じ」。 */
export function useLook(): MemoLook {
  return useSyncExternalStore(subscribeLook, currentLook, () => 'system')
}

/** `<picture>` の暗い方の `<source>` に付ける条件(script は CSS の条件しか書き換えない)。 */
export function useDarkMedia(): string {
  const look = useLook()
  return look === 'system' ? QUERY : look === 'dark' ? 'all' : 'not all'
}

const MAP_SCHEMES = {
  system: ColorScheme.FOLLOW_SYSTEM,
  light: ColorScheme.LIGHT,
  dark: ColorScheme.DARK,
} as const satisfies Record<MemoLook, ColorScheme>

/** 地図の色。作る時にだけ決まる(選びを替えられるのは地図の無い「設定」だけなので、今の地図 2 つが作り直しになる事は無い)。 */
export function useMapColorScheme(): ColorScheme {
  return MAP_SCHEMES[useLook()]
}
