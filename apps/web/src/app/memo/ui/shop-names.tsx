'use client'

import { APILoadingStatus, useApiLoadingStatus, useMapsLibrary } from '@vis.gl/react-google-maps'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { MEMO_BAR, type MemoRow } from '@harema/shared/memo'
import { getPlaceDetails } from '@/lib/places/details-cache'
import { useMapsAuthFailure } from '../../map/use-maps-auth-failure'

/**
 * 名前を持っていない今までの店(`shopName` が null)の、Google の店名を都度出す口。一覧・地図・店の画面が同じ答えを使う。
 * 取った名前はメモリだけに持ち、保存もサーバへの送信もしない(Google の規約・spec §4.1)。
 * 1 つの店につき 1 回だけ取り、失敗しても自動では取り直さない(1 回ごとに料金がかかる)。
 */
type Entry = { name: string | null; state: 'loading' | 'ready' | 'failed' }

const LOADING: Entry = { name: null, state: 'loading' }
const FAILED: Entry = { name: null, state: 'failed' }

type Store = {
  get: (placeId: string) => Entry
  subscribe: (listener: () => void) => () => void
  load: (library: google.maps.PlacesLibrary, placeId: string) => void
}

function createStore(): Store {
  const entries = new Map<string, Entry>()
  const started = new Set<string>()
  const listeners = new Set<() => void>()
  const put = (placeId: string, entry: Entry) => {
    entries.set(placeId, entry)
    for (const listener of listeners) listener()
  }
  return {
    get: (placeId) => entries.get(placeId) ?? LOADING,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    load: (library, placeId) => {
      if (started.has(placeId)) return
      started.add(placeId)
      getPlaceDetails(library, placeId, ['displayName']).then(
        (place) => {
          const name = place.displayName
          put(placeId, typeof name === 'string' && name !== '' ? { name, state: 'ready' } : FAILED)
        },
        () => put(placeId, FAILED),
      )
    },
  }
}

type ShopNames = {
  store: Store
  library: google.maps.PlacesLibrary | null
  /** 地図の script が読めない(通信の失敗・鍵の制限)。どの店名も取れない。 */
  unavailable: boolean
}

const ShopNamesContext = createContext<ShopNames | null>(null)

/** `APIProvider` の内側に 1 つ置く。 */
export function ShopNamesProvider({ children }: { children: ReactNode }) {
  const library = useMapsLibrary('places')
  const status = useApiLoadingStatus()
  // 鍵の拒否は `useApiLoadingStatus` に出ない(maps-auth-failure.ts)。
  const refused = useMapsAuthFailure()
  const unavailable = refused || status === APILoadingStatus.FAILED
  const [store] = useState(createStore)
  const value = useMemo(() => ({ store, library, unavailable }), [store, library, unavailable])
  return <ShopNamesContext.Provider value={value}>{children}</ShopNamesContext.Provider>
}

export type ShopName = {
  /** 出す店名。読んでいる間と失敗の時は null。 */
  name: string | null
  state: 'loading' | 'ready' | 'failed'
  /** Google の店名を出しているか(Google の印が要る画面かの判断に使う)。 */
  fromGoogle: boolean
}

/**
 * 行の店名。`shopName` が有ればそれを返すだけで、Google を呼ばない。
 * `visible` が真になった時に 1 回取る(一覧は見えた行だけ真にする。店の画面はいつも真)。
 */
export function useShopName(row: Pick<MemoRow, 'shopName' | 'googlePlaceId'>, visible: boolean): ShopName {
  const context = useContext(ShopNamesContext)
  if (context === null) throw new Error('ShopNamesProvider is missing')
  const { store, library, unavailable } = context
  const placeId = row.shopName === null ? row.googlePlaceId : null
  const entry = useSyncExternalStore(
    store.subscribe,
    useCallback(() => (placeId === null ? LOADING : store.get(placeId)), [store, placeId]),
    () => LOADING,
  )
  useEffect(() => {
    if (visible && library !== null && placeId !== null) store.load(library, placeId)
  }, [visible, library, placeId, store])

  if (row.shopName !== null) return { name: row.shopName, state: 'ready', fromGoogle: false }
  if (placeId === null) return { name: null, state: 'failed', fromGoogle: false }
  if (unavailable && entry.state === 'loading') return { ...FAILED, fromGoogle: true }
  return { ...entry, fromGoogle: true }
}

/** 見えたとみなすまでの時間(iPhone の `useSeenFor` と同じ)。 */
const SEEN_MS = 150

/**
 * 要素が画面に入って 150 ms とどまったか(`useShopName` の `visible` に渡す)。返す `ref` を行に付ける。
 * 勢いよく送って通り過ぎた行と、下の帯に隠れている行は数えない(店名 1 つごとに料金がかかり、1 日の上限は全員で共用)。
 * 横に並べた隣の頁の行も数えるので、頁を横に並べる所では使わない(見ていない行の店名まで取る)。
 */
export function useSeen(): { ref: (element: Element | null) => void; seen: boolean } {
  const [element, ref] = useState<Element | null>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (element === null || seen) return
    let timer: number | undefined
    const observer = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(timer)
        if (entries.at(-1)?.isIntersecting === true) timer = window.setTimeout(() => setSeen(true), SEEN_MS)
      },
      { rootMargin: `0px 0px -${MEMO_BAR.height}px 0px` },
    )
    observer.observe(element)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [element, seen])
  return { ref, seen }
}
