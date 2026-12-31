'use client'

import { APILoadingStatus, useApiLoadingStatus } from '@vis.gl/react-google-maps'
import { useTranslations } from 'next-intl'
import { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { sortMemoLists, type MemoList, type MemoRow } from '@harema/shared/memo'
import { mapGenres, mapShops, type MapCamera, type MapFilter } from '@harema/shared/memo-map'
import { LocationPermissionBanner } from '../../map/location-permission-banner'
import { MapsLoadFailCard } from '../../map/maps-load-fail-card'
import { OfflineOverlay } from '../../map/offline-overlay'
import { useMapsAuthFailure } from '../../map/use-maps-auth-failure'
import { GenreChip, GenrePicker } from '../list/genre-filter'
import { usePager } from '../list/use-pager'
import { MemoKeepContext } from '../memo-keep'
import type { TempPick } from '../temp/temp-pick'
import { MemoTabs, type MemoTabsHandle } from '../ui/memo-tabs'
import { useMemoWide } from '../use-memo-wide'
import { MapCanvas } from './map-canvas'
import { MapRows } from './map-rows'
import { useMapState } from './use-map-state'
import '../list/memo-list.css'
import './memo-map.css'

export type MemoMapViewProps = {
  rows: readonly MemoRow[]
  lists: readonly MemoList[]
  listId: string | null
  onListChange: (listId: string | null) => void
  /** 絞り込んでいるジャンル(空 = 絞らない)。一覧と地図で同じ物を使う。書くのをやめて戻っても変わらない。 */
  genres: readonly string[]
  onGenresChange: (genres: readonly string[]) => void
  onOpenShop: (row: MemoRow) => void
  /** 地図の店の字を直に押した時。 */
  onPoiPress: (googlePlaceId: string) => void
  /** 書いたばかりの店(地図のペンから書いて戻った時に、そのピンを選ぶ)。 */
  freshId: string | null
  /**
   * 下の帯の「地図」で一覧から移るたびに 1 増える。変わったら、選びを消し・下の一覧を先頭へ戻し・範囲を合わせ直す(見本の `setMap`)。
   * 店の画面・メニュー・書く所から戻った時は変わらない(押す前の表示のまま)。
   */
  openedAt: number
  /** 今、一番前に出ているか(もう一方の画面・店の画面・保存の前の詳細・メニューが前の時は偽)。偽の間も外さない。 */
  active: boolean
  /**
   * 一覧と地図のうち、今選んでいる方か。上に店・詳細・設定・リストの画面が重なっていても真(書いている間は一覧が真)。
   * 開いている「選ぶ一覧」は、これが偽になった時だけ閉じる。
   */
  front: boolean
  /** 「店を選択」の間だけ。 */
  pick: TempPick | null
  /** 店の長押し。「店を選択」に入れない時は渡さない。 */
  onLongPress: ((row: MemoRow) => void) | undefined
}

/**
 * 地図の画面。上から、タブ・地図・行「徒歩圏内だけ」・一覧。動きは `mapStep` が決める。
 * 替わりの動きは外枠が行う(`memo-enter-rows`・`memo-enter-map`・`memo-enter-controls` を付けた物が動く)。
 */
export function MemoMapView({
  rows,
  lists,
  listId: givenListId,
  onListChange,
  genres,
  onGenresChange,
  onOpenShop,
  onPoiPress,
  freshId,
  openedAt,
  active,
  front,
  pick,
  onLongPress,
}: MemoMapViewProps) {
  const t = useTranslations('memo')

  const listIds = useMemo(() => [null, ...sortMemoLists(lists).map((list) => list.id)], [lists])
  // 消したばかりのリストの id が残っている間は「すべて」。
  const index = Math.max(0, listIds.indexOf(givenListId))
  const listId = listIds[index] ?? null

  const { view, dispatch, fix, banner, keep } = useMapState({
    rows,
    listId,
    genres,
    freshId,
    openedAt,
    active,
    front,
    onListChange,
    onGenresChange,
    onOpenShop,
  })
  const { walkOnly, picker, orderAt } = view.state
  const { form, shopId, side } = useMemoWide()
  const wide = form !== 'phone'
  // 広い画面では、横に開いている店を選びとして見せる(絞りが替わって選びが消えても、店の画面は残る)。
  const selectedId = shopId ?? view.state.selectedId

  // navigator は画面にしか無いので、描いた後に読む。
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  // 鍵の拒否は `useApiLoadingStatus` に出ない(maps-auth-failure.ts)。
  const refused = useMapsAuthFailure()
  const failed = useApiLoadingStatus() === APILoadingStatus.FAILED || refused

  // ── 頁 ──
  const tabsRef = useRef<MemoTabsHandle>(null)
  const { pagerRef, current, settled, goTo } = usePager({
    count: listIds.length,
    index,
    active,
    onIndexChange: (next) => {
      // 広い画面では見えない頁なので、幅が替わった時の横のずれを、タブの替わりと読まない。
      if (!wide) dispatch({ type: 'page', listId: listIds[next] ?? null })
    },
    tabsRef,
  })
  // 最初の描画は今の頁の行だけ。ほかの頁の行は、その後に入れる(店の多い人の最初の表示を待たせない)。
  const allPages = useDeferredValue(true, false)
  /** 下の一覧が 1 度でも見えたか。広い画面だけの人には、行を描かない。 */
  const [listSeen, setListSeen] = useState(!wide)
  if (!wide && !listSeen) setListSeen(true)
  const pages = useMemo(
    () => listIds.map((id) => mapShops(rows, { listId: id, genres, walkOnly, from: orderAt })),
    [listIds, rows, genres, walkOnly, orderAt],
  )
  const filter = useMemo<MapFilter>(
    () => ({ listId, genres, walkOnly, from: orderAt }),
    [listId, genres, walkOnly, orderAt],
  )
  const options = useMemo(() => (picker ? mapGenres(rows, listId) : []), [picker, rows, listId])

  // ── 「設定」からほかの画面へ進む時の控え ──
  const { map: kept, registerMap } = useContext(MemoKeepContext)
  const cameraRef = useRef<MapCamera | null>(kept?.camera ?? null)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    registerMap(() => ({
      ...keep,
      camera: cameraRef.current,
      tops: new Map(
        [...(listRef.current?.querySelectorAll<HTMLElement>('[data-page]') ?? [])].map((page) => [
          page.dataset.page ?? '',
          page.scrollTop,
        ]),
      ),
    }))
    return () => registerMap(null)
  }, [registerMap, keep])

  // ── 操作 ──
  const selectTab = (id: string | null) => {
    if (id === listId) dispatch({ type: 'sameTab' })
    else goTo(Math.max(0, listIds.indexOf(id)))
  }
  const onRow = useCallback((row: MemoRow) => dispatch({ type: 'row', id: row.id }), [dispatch])
  const onRowGenre = useCallback((genre: string) => dispatch({ type: 'rowGenre', genre }), [dispatch])
  const onShowAll = useCallback(() => dispatch({ type: 'showAll' }), [dispatch])
  const onPin = useCallback(
    (id: string) => {
      const row = wide ? rows.find((item) => item.id === id) : undefined
      if (row === undefined) dispatch({ type: 'pin', id })
      // 広い画面には下の一覧が無いので、「店を選択」の間はピンで印を付け外しする。
      else if (pick !== null) {
        if (pick.stateOf(row) !== null) pick.onToggle(row)
      } else onOpenShop(row)
    },
    [wide, rows, dispatch, onOpenShop, pick],
  )
  const onGesture = useCallback(() => dispatch({ type: 'gesture' }), [dispatch])
  const onCamera = useCallback((camera: MapCamera) => {
    cameraRef.current = camera
  }, [])

  return (
    <div className="mm">
      <div ref={listRef} className="mm-list memo-enter-rows">
        <div ref={pagerRef} className="ml-pager">
          {listIds.map((id, i) => {
            const isCurrent = i === current
            return (
              <MapRows
                key={id ?? 'all'}
                pageKey={id ?? 'all'}
                label={id === null ? t('common.all') : (lists.find((list) => list.id === id)?.name ?? '')}
                shops={listSeen && (isCurrent || allPages) ? (pages[i] ?? null) : null}
                lists={lists}
                from={orderAt}
                selectedId={selectedId}
                current={isCurrent}
                counting={!wide && active && isCurrent && settled && !picker}
                startTop={kept?.tops.get(id ?? 'all') ?? 0}
                tops={view.tops}
                scroll={view.scroll}
                filtered={walkOnly || genres.length > 0}
                onRow={onRow}
                onGenre={onRowGenre}
                onShowAll={onShowAll}
                onLongPress={onLongPress}
                pick={pick}
              />
            )
          })}
        </div>
      </div>
      <div className="mm-map memo-enter-map">
        <MapCanvas
          shops={pages[index] ?? []}
          lists={lists}
          filter={filter}
          fix={fix}
          selectedId={selectedId}
          shopId={shopId}
          side={side}
          // 広い画面では、押せない間も見えているので、命令を止めない。
          active={wide || active}
          order={view.camera}
          start={kept?.camera ?? null}
          failed={failed}
          onPinPress={onPin}
          onPoiPress={onPoiPress}
          onGesture={onGesture}
          onCamera={onCamera}
        />
      </div>
      <div className="mm-ct memo-enter-controls">
        <GenreChip
          genres={genres}
          open={picker}
          onToggle={() => dispatch({ type: 'chip' })}
          onClear={() => dispatch({ type: 'genresClear' })}
        />
        <button
          type="button"
          className="mm-walk memo-press"
          aria-pressed={walkOnly}
          onClick={() => dispatch({ type: 'walk' })}
        >
          {t('map.walkOnly')}
        </button>
      </div>
      {picker && (
        <GenrePicker
          options={options}
          genres={genres}
          onChange={(next) => dispatch({ type: 'genres', genres: next })}
          onDone={() => dispatch({ type: 'pickerDone' })}
          onClose={() => dispatch({ type: 'pickerClose' })}
        />
      )}
      <MemoTabs ref={tabsRef} lists={lists} listId={listId} onSelect={selectTab} tight />
      <div className="mm-notice">
        {offline ? (
          <OfflineOverlay onRetry={() => setOffline(!navigator.onLine)} />
        ) : failed ? (
          <MapsLoadFailCard />
        ) : banner === null ? null : (
          <div className="mm-banner">
            <LocationPermissionBanner {...banner} />
          </div>
        )}
      </div>
    </div>
  )
}
