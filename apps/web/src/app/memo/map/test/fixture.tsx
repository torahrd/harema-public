'use client'

/**
 * 画面の検査(screen.sh)だけが描く、架空の行の頁。外枠(memo-app.tsx)と同じ入れ子で `MemoMapView` を直に置き、
 * 台本から `window.memoMapTest.set(...)` で状態を替える。本番の頁には入らない(頁のファイルは screen.sh が作って消す)。
 */
import { APIProvider, useMap } from '@vis.gl/react-google-maps'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { SavedPlaceStatus } from '@harema/shared/constants'
import type { MemoList, MemoRow } from '@harema/shared/memo'
import { createMemoShopKeep } from '@harema/shared/memo-shop'
import { clientEnv } from '@/env/client'
import { setLook, type MemoLook } from '@/lib/look'
import { FullViewportShell } from '../../../full-viewport-shell'
import { memoFontClass } from '../../fonts'
import { MemoAppContext } from '../../memo-context'
import { MemoBar } from '../../ui/memo-bar'
import { ShopNamesProvider } from '../../ui/shop-names'
import { MemoMapView } from '../memo-map'
import '../../memo.css'

const list = (id: string, name: string, color: string, month: string): MemoList => ({
  id,
  name,
  icon: null,
  color,
  created_at: `2026-${month}-01T00:00:00Z`,
})
const LISTS = [
  list('l2', 'お茶', '#76B171', '02'),
  list('l1', '夜', '#657FC7', '01'),
  list('l3', '旅先', '#DB9265', '03'),
]

/** 番号が大きいほど新しい。 */
const made = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 3_600_000).toISOString()

function shop(id: string, order: number, given: Partial<MemoRow>): MemoRow {
  const shopName = given.shopName === undefined ? `架空の店 ${id}` : given.shopName
  return {
    id,
    status: 'want_to_go',
    createdAt: made(order),
    googlePlaceId: shopName === null ? `g-${id}` : null,
    shopDataId: null,
    position: null,
    listIds: [],
    genre: null,
    area: '見本町',
    ...given,
    shopName,
  }
}
const at = (lat: number, lng: number) => ({ lat, lng })

/** A: 架空の 9 店。名前・場所・位置の組は作り物で、位置は公園・池・墓地の中(店の無い所)に置く。 */
const ROWS_A: MemoRow[] = [
  shop('a1', 1009, { shopName: 'みほん食堂', listIds: ['l1'], area: '見本町一丁目', position: at(35.6764, 139.6993) }),
  shop('a2', 1008, { shopName: '架空のお茶の店', genre: 'お茶', listIds: ['l2'], area: '池のほとり', position: at(35.7121, 139.771) }),
  shop('a3', 1007, { shopName: 'Sample Three', genre: 'イタリアン', area: '見本町', position: at(35.6852, 139.71) }),
  shop('a4', 1006, { shopName: 'Sample Four', genre: 'イタリアン', listIds: ['l1'], area: '見本坂', position: at(35.6256, 139.6618) }),
  shop('a5', 1005, { shopName: '見本SAMPLE', genre: '韓国料理', area: '架空台', position: at(35.6545, 139.748) }),
  shop('a6', 1004, { shopName: 'SAMPLE SIX', listIds: ['l3'], area: '遠い町' }),
  shop('a7', 1003, { shopName: 'abc', listIds: ['l1', 'l2'], status: 'visit_again', area: '架空区見本町', position: at(35.666, 139.722) }),
  shop('a8', 1002, { shopName: '見本', genre: '和食蕎麦', listIds: ['l1'], status: 'visit_again', area: '見本通り', position: at(35.669, 139.696) }),
  shop('a9', 1001, { shopName: 'Sample Nine', genre: 'ビストロ', listIds: ['l1'], status: 'no_thanks', area: '見本町', position: at(35.6852, 139.7528) }),
]
const STATUSES: SavedPlaceStatus[] = ['want_to_go', 'visit_again', 'want_to_go']
const GENRES = ['和食', '酒場', 'カフェ', '中華', '鮨', 'イタリアン', null]
/** 店の多い組。`named` が偽の時は、店名を Google から取る店だけ。 */
const many = (count: number, named: boolean): MemoRow[] =>
  Array.from({ length: count }, (_, n) =>
    shop(`m${n}`, count - n, {
      ...(named ? {} : { shopName: null }),
      status: STATUSES[n % 3] ?? 'want_to_go',
      genre: GENRES[n % 7] ?? null,
      listIds: n % 3 === 0 ? ['l1'] : n % 3 === 1 ? ['l2'] : [],
      position: at(35.6 + (n % 97) / 900, 139.6 + (n % 71) / 500),
    }),
  )
const SETS = {
  A: ROWS_A,
  none: [],
  N: many(300, false),
  M: many(300, true),
  L: many(1000, true),
} satisfies Record<string, MemoRow[]>
type SetName = keyof typeof SETS

type TestState = {
  rows: readonly MemoRow[]
  lists: readonly MemoList[]
  listId: string | null
  genres: readonly string[]
  freshId: string | null
  open: boolean
  active: boolean
  front: boolean
  openedAt: number
}
type Patch = Partial<Omit<TestState, 'rows'>> & {
  rows?: SetName
  /** 足す店(新しい順の一番上に入る)。 */
  add?: (Partial<MemoRow> & { id: string })[]
  /** 直す店。null = 消す。 */
  edit?: Record<string, Partial<MemoRow> | null>
}

declare global {
  interface Window {
    memoMapTest?: {
      set: (patch: Patch) => void
      state: TestState
      calls: [string, unknown][]
      /** 答えを待っている同意。 */
      consents: { resolve: (agreed: boolean) => void; reject: (error: Error) => void }[]
      look: (look: MemoLook) => void
    }
    memoMap?: google.maps.Map | null
  }
}

function applyPatch(before: TestState, { rows: name, add, edit, ...patch }: Patch): TestState {
  let rows = name === undefined ? before.rows : SETS[name]
  if (edit !== undefined) {
    rows = rows.flatMap((row) => {
      const change = edit[row.id]
      return change === undefined ? [row] : change === null ? [] : [{ ...row, ...change }]
    })
  }
  if (add !== undefined) rows = [...add.map((item, i) => shop(item.id, 3000 - i, item)), ...rows]
  return { ...before, ...patch, rows }
}

/** 地図の値を台本から読めるようにする。 */
function MapProbe() {
  const map = useMap('memo-map')
  useEffect(() => {
    window.memoMap = map
  }, [map])
  return null
}

const SAFE = { '--memo-sa': '50px', '--memo-sb': '20px' } as CSSProperties

export function MemoMapFixture({ rows, off }: { rows: string; off: boolean }) {
  const [state, setState] = useState<TestState>(() => ({
    rows: SETS[rows in SETS ? (rows as SetName) : 'A'],
    lists: LISTS,
    listId: null,
    genres: [],
    freshId: null,
    open: true,
    active: !off,
    front: true,
    openedAt: 0,
  }))
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
    if (window.memoMapTest !== undefined) window.memoMapTest.state = state
  }, [state])
  useEffect(() => {
    window.memoMapTest = {
      state: stateRef.current,
      calls: [],
      consents: [],
      set: (patch) => setState((before) => applyPatch(before, patch)),
      look: setLook,
    }
  }, [])
  const log = (name: string, value: unknown) => window.memoMapTest?.calls.push([name, value])
  const [handlers] = useState(() => ({
    onListChange: (listId: string | null) => {
      log('list', listId)
      setState((before) => ({ ...before, listId }))
    },
    onGenresChange: (genres: readonly string[]) => {
      log('genres', genres)
      setState((before) => ({ ...before, genres }))
    },
    onOpenShop: (row: MemoRow) => log('open', row.id),
    onPoiPress: (id: string) => log('poi', id),
  }))
  const { open, active, front } = state
  const app = useMemo(
    () => ({
      open,
      listsOpen: true,
      note: () => {},
      refresh: () => {},
      ensureConsent: () => {
        log('consent', null)
        return new Promise<boolean>((resolve, reject) => window.memoMapTest?.consents.push({ resolve, reject }))
      },
      shopKeep: createMemoShopKeep(),
      editList: () => {},
    }),
    [open],
  )
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language="ja" region="JP">
      <MapProbe />
      <ShopNamesProvider>
        <MemoAppContext.Provider value={app}>
          <FullViewportShell>
            <main className={`memo ${memoFontClass}`} style={SAFE}>
              <div className="memo-view outline-none" tabIndex={-1} data-off={front ? undefined : ''} inert={!active}>
                <MemoMapView
                  rows={state.rows}
                  lists={state.lists}
                  listId={state.listId}
                  onListChange={handlers.onListChange}
                  genres={state.genres}
                  onGenresChange={handlers.onGenresChange}
                  onOpenShop={handlers.onOpenShop}
                  onPoiPress={handlers.onPoiPress}
                  freshId={state.freshId}
                  openedAt={state.openedAt}
                  active={active}
                  front={front}
                  pick={null}
                  onLongPress={undefined}
                />
              </div>
              <MemoBar view="map" onView={() => {}} onSettings={() => {}} onWrite={() => {}} hidden={false} covered={false} onTemp={undefined} pick={null} />
            </main>
          </FullViewportShell>
        </MemoAppContext.Provider>
      </ShopNamesProvider>
    </APIProvider>
  )
}
