'use client'

import { useTranslations } from 'next-intl'
import { createContext, useSyncExternalStore, type MouseEvent } from 'react'
import type { MemoHistory, MemoPlacement } from '@harema/shared/memo'
import { MAP_VIEW_START, runEvents, type MapCamera, type MapSeen, type MapState, type MapView } from '@harema/shared/memo-map'
import type { ListMenu } from './list/list-controls'
import type { SortState } from './list/list-model'
import type { MapPlace } from './map/use-map-location'

/**
 * 「設定」からほかの画面(一時リスト・取り込み)へ進む時の控え。戻った時に、設定とその下の画面を、押した時の所から出す。
 * 近い順の時と地図には今いる所が入るので、JS の記憶だけに 1 つ置く(保存も送信もしない)。次に `/memo` が開くと、使っても使わなくても捨てる。
 * 一覧か地図か・リストは URL(`search`)が持つ。
 */
export type MemoListKeep = {
  readonly sort: SortState
  /** 書いた所に残した店。 */
  readonly placed: { readonly epoch: number; readonly items: readonly MemoPlacement[] }
  readonly noThanksOpen: ReadonlySet<string>
  readonly controlsOpen: boolean
  readonly menu: ListMenu | null
  /** 頁ごとの縦の位置。 */
  readonly tops: ReadonlyMap<string, number>
}

export type MemoMapKeep = {
  readonly state: MapState
  /** 青い点と、位置の許可。 */
  readonly place: MapPlace
  /** 位置の帯を × で閉じたか。 */
  readonly dismissed: boolean
  /** 地図の中心と拡大。null = 地図がまだ出ていない。 */
  readonly camera: MapCamera | null
  /** 下の一覧の、頁ごとの縦の位置。 */
  readonly tops: ReadonlyMap<string, number>
}

export type MemoKeep = {
  /** 控えた人。違う人の画面には使わない。 */
  readonly sub: string
  /** 設定の重なりの番号。 */
  readonly settingsKey: number
  readonly search: string
  readonly genres: readonly string[]
  readonly settingsTop: number
  readonly list: MemoListKeep | null
  /** null = 地図を 1 度も前に出していない。 */
  readonly map: MemoMapKeep | null
}

type Kept = MemoKeep & {
  /** 進んだ先の画面の「戻る」で来たか。 */
  readonly returning: boolean
}

let kept: Kept | null = null

export function putKeep(keep: MemoKeep): void {
  kept = { ...keep, returning: false }
}

export function hasKeep(): boolean {
  return kept !== null
}

export function dropKeep(): void {
  kept = null
}

/** 画面の「戻る」で `/memo` へ行く前に印を立て、控えた query を返す。控えが無ければ null。 */
export function startReturn(): string | null {
  if (kept === null) return null
  kept = { ...kept, returning: true }
  return kept.search
}

/**
 * `/memo` を開いた時の始めの値。`saved` は、履歴の項目に残っていた重なり。
 * ブラウザの「戻る」は、同じ設定が残っている項目に着くので、履歴の値で開く。画面の「戻る」は、新しい項目なので、設定だけを重ねて開く
 * (その下の画面の項目は、外枠 `memo-app.tsx` が最初の書き込みで足す)。
 */
export function readKeep(sub: string, saved: MemoHistory | null): { keep: MemoKeep; history: MemoHistory } | null {
  if (kept === null || kept.sub !== sub) return null
  const { settingsKey } = kept
  if (saved !== null && saved.layers.some((layer) => layer.kind === 'settings' && layer.key === settingsKey)) {
    return { keep: kept, history: saved }
  }
  if (!kept.returning) return null
  return { keep: kept, history: { layers: [{ kind: 'settings', key: settingsKey }], depth: 0 } }
}

/** 近い順の位置を待っている間は、その時に見えている新しい順で控える(待っている答えは、画面と一緒に捨てられる)。 */
export function keepSort(state: SortState): SortState {
  return state.sort === 'near' && state.here === null ? { ...state, sort: 'newest' } : state
}

/** 控えから始める地図の状態。離れている間に消えた店の選びは外し、「徒歩圏内だけ」の答えは待ち直さない。 */
export function startMap(keep: MemoMapKeep | null, seen: MapSeen): MapView {
  if (keep === null) return MAP_VIEW_START
  const view: MapView = { ...MAP_VIEW_START, state: { ...keep.state, wantsWalk: null } }
  return runEvents(view, [{ type: 'rows', before: seen.rows }], seen).view
}

/** 同じタブでそのまま開く押し方か(新しいタブで開く押し方・ほかで止めた物は偽)。 */
export function isPlainClick(event: MouseEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  )
}

/** 進んだ先の画面の「戻る」を押した時。控えが在れば `/memo` へ移り、無ければ Link に任せる。 */
export function returnToMemo(event: MouseEvent, router: { push: (href: string) => void }): void {
  if (!isPlainClick(event)) return
  const search = startReturn()
  if (search === null) return
  event.preventDefault()
  router.push(`/memo${search}`)
}

const neverChanges = () => () => {}

/** 進んだ先の 3 つの画面の「戻る」の Link に付ける。`label` は、設定へ戻る時の読み上げ名(null は、今の名前のまま)。 */
export function useMemoBack(router: { push: (href: string) => void }): {
  label: string | null
  onClick: (event: MouseEvent) => void
} {
  const t = useTranslations('memo.common')
  const returns = useSyncExternalStore(neverChanges, hasKeep, () => false)
  return { label: returns ? t('back') : null, onClick: (event) => returnToMemo(event, router) }
}

/** 一覧と地図への受け渡し。`list`・`map` は始めの値、`register…` は、今の値を読む関数の登録。 */
export const MemoKeepContext = createContext<{
  readonly list: MemoListKeep | null
  readonly map: MemoMapKeep | null
  readonly registerList: (read: (() => MemoListKeep) | null) => void
  readonly registerMap: (read: (() => MemoMapKeep) | null) => void
}>({ list: null, map: null, registerList: () => {}, registerMap: () => {} })
