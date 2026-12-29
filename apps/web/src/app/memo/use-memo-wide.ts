'use client'

import { createContext, useContext, useSyncExternalStore, type RefObject } from 'react'
import type { MemoPosition } from '@harema/shared/memo'
import { MEMO_WIDE, type MemoForm } from './wide-model'

const TWO = `(min-width: ${MEMO_WIDE.two}px)`
const THREE = `(min-width: ${MEMO_WIDE.three}px)`

function subscribe(onChange: () => void): () => void {
  const queries = [TWO, THREE].map((query) => window.matchMedia(query))
  for (const query of queries) query.addEventListener('change', onChange)
  return () => {
    for (const query of queries) query.removeEventListener('change', onChange)
  }
}

function formNow(): MemoForm {
  if (window.matchMedia(THREE).matches) return 'three'
  return window.matchMedia(TWO).matches ? 'two' : 'phone'
}

/** サーバは幅を知らない。見える形は CSS が決めるので、電話の形で描いても画面はずれない。 */
export function serverForm(): MemoForm {
  return 'phone'
}

/** 今の幅の形。窓の幅が境をまたいだら描き直す。 */
export function useMemoForm(): MemoForm {
  return useSyncExternalStore(subscribe, formNow, serverForm)
}

/** 一覧から地図へ頼む事。 */
export type WideMap = {
  /** ジャンルの絞りと「徒歩圏内だけ」を両方外す。 */
  showAll: () => void
  /** × で閉じた位置の帯を戻し、位置をもう一度求める。 */
  askHere: () => void
  /** 「徒歩圏内だけ」を外す。書いた店を選ぶ事は残る。 */
  walkOff: () => void
}

/** 広い画面の時だけの、外枠・一覧・地図の受け渡し。電話の形の間は、始めの値のまま。 */
export type MemoWide = {
  readonly form: MemoForm
  /** 開いている店。 */
  readonly shopId: string | null
  /** 店・詳細・設定・リストのどれかが開いているか。 */
  readonly side: boolean
  /** 開いている店を、もう一度押した回数。 */
  readonly pressed: number
  /** 「徒歩圏内だけ」の中心。null = 絞っていない。 */
  readonly walkFrom: MemoPosition | null
  readonly mapRef: RefObject<WideMap | null>
  readonly registerMap: (map: WideMap | null) => void
  readonly onWalk: (from: MemoPosition | null) => void
  /** 位置の答えをまだ待っているか。 */
  readonly onLocating: (pending: boolean) => void
  /** 店を消す窓が出ているか。 */
  readonly onConfirming: (open: boolean) => void
}

export const MemoWideContext = createContext<MemoWide>({
  form: 'phone',
  shopId: null,
  side: false,
  pressed: 0,
  walkFrom: null,
  mapRef: { current: null },
  registerMap: () => {},
  onWalk: () => {},
  onLocating: () => {},
  onConfirming: () => {},
})

export function useMemoWide(): MemoWide {
  return useContext(MemoWideContext)
}
