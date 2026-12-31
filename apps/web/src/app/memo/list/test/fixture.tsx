'use client'

/**
 * 画面の検査(screen.sh)だけが描く、架空の行の頁。外枠(memo-app.tsx)と同じ入れ子で `MemoListView` を直に置き、
 * 台本から `window.memoTest.set(...)` で状態を替える。本番の頁には入らない(頁のファイルは screen.sh が作って消す)。
 */
import { APIProvider } from '@vis.gl/react-google-maps'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import type { SavedPlaceStatus } from '@harema/shared/constants'
import type { MemoList, MemoRow, MemoWriteAt } from '@harema/shared/memo'
import { createMemoShopKeep } from '@harema/shared/memo-shop'
import { clientEnv } from '@/env/client'
import { FullViewportShell } from '../../../full-viewport-shell'
import { memoFontClass } from '../../fonts'
import { MemoAppContext } from '../../memo-context'
import { MemoBar } from '../../ui/memo-bar'
import { ShopNamesProvider } from '../../ui/shop-names'
import { MemoListView } from '../memo-list'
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

function shop(
  id: string,
  order: number,
  shopName: string | null,
  genre: string | null,
  area: string,
  listIds: string[],
  status: SavedPlaceStatus,
  position: [number, number] | null,
): MemoRow {
  return {
    id,
    status,
    createdAt: made(order),
    googlePlaceId: shopName === null ? `g-${id}` : null,
    shopDataId: null,
    position: position === null ? null : { lat: position[0], lng: position[1] },
    listIds,
    shopName,
    genre,
    area,
  }
}

/** A: 架空の 9 店。名前・場所・位置の組は作り物で、実在の店を指さない。寸法の検査が、1 店目と 2 店目の字の数を使う。 */
const ROWS_A: MemoRow[] = [
  shop('a1', 1009, 'みほん食堂', null, '東京', ['l1'], 'want_to_go', [35.686, 139.7665]),
  shop('a2', 1008, '架空のお茶の店', 'お茶', '横浜市', ['l2'], 'want_to_go', [35.47, 139.62]),
  shop('a3', 1007, 'Sample Three', 'イタリアン', '池袋', [], 'want_to_go', [35.73, 139.71]),
  shop('a4', 1006, 'Sample Four', 'イタリアン', '新宿', ['l1'], 'want_to_go', [35.69, 139.7]),
  shop('a5', 1005, '見本SAMPLE', '韓国料理', '品川', [], 'want_to_go', null),
  shop('a6', 1004, 'SAMPLE SIX', null, '静岡県賀茂郡', ['l3'], 'want_to_go', [34.75, 138.95]),
  shop('a7', 1003, 'abc', null, '港区芝公園', ['l1', 'l2'], 'visit_again', [35.655, 139.75]),
  shop('a8', 1002, '見本', '和食蕎麦', '有楽町', ['l1'], 'visit_again', [35.675, 139.763]),
  shop('a9', 1001, 'Sample Nine', 'ビストロ', '目白', ['l1'], 'no_thanks', [35.72, 139.706]),
]

/** B: 店名の無い店(各頁に、画面に入りきらない数)・長い名前・2 色の線の店を足した物。 */
const ROWS_B: MemoRow[] = [
  shop('long', 1011, 'とても長い名前の店なので末尾が消えるはずの小さな洋食屋', 'インドネシア料理', '東京都港区南麻布四丁目の坂の途中', ['l1'], 'want_to_go', null),
  shop('two', 1010, '二つのリストの店', '鮨', '銀座', ['l2', 'l3'], 'want_to_go', null),
  ...ROWS_A,
  ...['l1', 'l2', 'l3'].flatMap((id, i) =>
    Array.from({ length: 12 }, (_, n) => shop(`n${i + 1}-${n + 1}`, 900 - i * 100 - n, null, null, '上野', [id], 'want_to_go', null)),
  ),
  shop('late', 1, null, 'ビストロ', '浅草', [], 'no_thanks', null),
]

/** C: 1,000 店(重さを測る)。 */
const GENRES = ['和食', '酒場', 'カフェ', '中華', '鮨', 'イタリアン', null]
const ROWS_C: MemoRow[] = Array.from({ length: 1000 }, (_, n) =>
  shop(
    `c${n}`,
    1000 - n,
    `架空の店 ${n}`,
    GENRES[n % GENRES.length] ?? null,
    '上野',
    n % 3 === 0 ? ['l1'] : n % 3 === 1 ? ['l2'] : [],
    n % 5 === 0 ? 'visit_again' : n % 11 === 0 ? 'no_thanks' : 'want_to_go',
    [35.6 + (n % 100) / 1000, 139.6 + (n % 70) / 1000],
  ),
)
const SETS = { A: ROWS_A, B: ROWS_B, C: ROWS_C, none: [] } satisfies Record<string, MemoRow[]>
type SetName = keyof typeof SETS

type TestState = {
  rows: readonly MemoRow[]
  listId: string | null
  genres: readonly string[]
  write: MemoWriteAt | null
  freshId: string | null
  open: boolean
  active: boolean
  front: boolean
  openedAt: number
  agree: boolean
}
type Patch = Partial<Omit<TestState, 'rows'>> & { rows?: SetName; add?: Parameters<typeof shop>[] }

declare global {
  interface Window {
    memoTest?: { set: (patch: Patch) => void; calls: [string, unknown][] }
  }
}

/** 仮の書く行。書く所の部品と同じく、上へ動かし、外れる時に縦の位置を戻す。 */
function FakeWrite({ onCancel }: { onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const beforeRef = useRef<number | null>(null)
  const [text, setText] = useState('')
  useLayoutEffect(() => {
    const line = ref.current
    const page = line?.closest<HTMLElement>('[data-page]')
    if (!line || !page) return
    // 開発の時だけ effect が 2 回走る。初めの位置を覚え、本当に外れた時だけ戻す。
    const before = (beforeRef.current ??= page.scrollTop)
    page.scrollTop += line.getBoundingClientRect().top - 96
    line.querySelector('input')?.focus({ preventScroll: true })
    return () => {
      window.requestAnimationFrame(() => {
        if (!line.isConnected) page.scrollTop = before
      })
    }
  }, [])
  return (
    <div ref={ref} data-memo-write={text === '' ? 'empty' : 'typed'} style={{ paddingLeft: 126 }}>
      <input
        aria-label="店の名前"
        value={text}
        onChange={(event) => setText(event.target.value)}
        style={{ width: '100%', height: 48, fontSize: 22 }}
      />
      <button type="button" onClick={onCancel} style={{ height: 44 }}>
        戻る
      </button>
    </div>
  )
}

const SAFE = { '--memo-sa': '50px', '--memo-sb': '20px' } as CSSProperties

export function MemoListFixture({ rows }: { rows: string }) {
  const [state, setState] = useState<TestState>(() => ({
    rows: SETS[rows in SETS ? (rows as SetName) : 'A'],
    listId: null,
    genres: [],
    write: null,
    freshId: null,
    open: true,
    active: true,
    front: true,
    openedAt: 0,
    agree: true,
  }))
  const agreeRef = useRef(true)
  useEffect(() => {
    const calls: [string, unknown][] = []
    window.memoTest = {
      calls,
      set: ({ rows: name, add, ...patch }) => {
        if (patch.agree !== undefined) agreeRef.current = patch.agree
        setState((before) => ({
          ...before,
          ...patch,
          rows: [...(add ?? []).map((args) => shop(...args)), ...(name === undefined ? before.rows : SETS[name])],
        }))
      },
    }
  }, [])
  const log = (name: string, value: unknown) => window.memoTest?.calls.push([name, value])
  const [handlers] = useState(() => ({
    onListChange: (listId: string | null) => {
      log('list', listId)
      // 外枠と同じく、タブの替わりと同じ描画で書く行を閉じる。
      setState((before) => ({ ...before, listId, write: null }))
    },
    onGenresChange: (genres: readonly string[]) => {
      log('genres', genres)
      setState((before) => ({ ...before, genres }))
    },
    onOpenShop: (row: MemoRow) => log('open', row.id),
    onWrite: (write: MemoWriteAt) => {
      log('write', write)
      flushSync(() => setState((before) => ({ ...before, write, freshId: null })))
    },
    onCancel: () => setState((before) => ({ ...before, write: null })),
  }))
  const { open } = state
  const app = useMemo(
    () => ({
      open,
      listsOpen: true,
      note: () => {},
      refresh: () => {},
      ensureConsent: async () => {
        log('consent', null)
        if (agreeRef.current) setState((before) => ({ ...before, open: true }))
        return agreeRef.current
      },
      shopKeep: createMemoShopKeep(),
      editList: () => {},
    }),
    [open],
  )
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language="ja" region="JP">
      <ShopNamesProvider>
        <MemoAppContext.Provider value={app}>
          <FullViewportShell>
            <main className={`memo ${memoFontClass}`} style={SAFE}>
              <div className="memo-view">
                <MemoListView
                  rows={state.rows}
                  lists={LISTS}
                  listId={state.listId}
                  onListChange={handlers.onListChange}
                  genres={state.genres}
                  onGenresChange={handlers.onGenresChange}
                  onOpenShop={handlers.onOpenShop}
                  write={state.write}
                  onWrite={handlers.onWrite}
                  writeSlot={state.write === null ? null : <FakeWrite onCancel={handlers.onCancel} />}
                  freshId={state.freshId}
                  active={state.active}
                  front={state.front}
                  openedAt={state.openedAt}
                  pick={null}
                  onLongPress={undefined}
                />
              </div>
              <MemoBar
                view="list"
                onView={() => {}}
                onSettings={() => {}}
                onWrite={() => handlers.onWrite({ afterId: null, status: 'want_to_go' })}
                hidden={state.write !== null}
                covered={false}
                onTemp={undefined}
                pick={null}
              />
            </main>
          </FullViewportShell>
        </MemoAppContext.Provider>
      </ShopNamesProvider>
    </APIProvider>
  )
}
