'use client'

import { useSyncExternalStore } from 'react'
import type { PinScheme } from '@harema/shared/pin-colors'

const QUERY = '(prefers-color-scheme: dark)'

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/**
 * 今の外観(OS の明暗)。選んだ色のピンとモノトーンのピンは、値を CSS の `@media` でなく JS で引くので、ここで読む
 * (globals.css の pin トークンは `@media (prefers-color-scheme: dark)` で切り替わる。Tailwind の dark バリアントは使わない)。
 * サーバの描画では明(地図のピンは client だけで描く)。
 */
export function useColorScheme(): PinScheme {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(QUERY).matches ? 'dark' : 'light'),
    () => 'light',
  )
}
