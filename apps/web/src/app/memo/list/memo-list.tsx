'use client'

import { useTranslations } from 'next-intl'
import {
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import {
  applyPlacements,
  filterGenres,
  genresOf,
  groupMemo,
  sortMemo,
  sortMemoLists,
  type MemoGroups,
  type MemoList,
  type MemoPlacement,
  type MemoRow,
  type MemoWriteAt,
} from '@harema/shared/memo'
import { LocationPermissionBanner } from '../../map/location-permission-banner'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { useMemoApp } from '../memo-context'
import { MemoKeepContext, keepSort } from '../memo-keep'
import type { TempPick } from '../temp/temp-pick'
import { MemoTabs, type MemoTabsHandle } from '../ui/memo-tabs'
import { useMemoWide } from '../use-memo-wide'
import { walkRows } from '../wide-model'
import { GenrePicker } from './genre-filter'
import { ListControls, SortPicker, type ListMenu } from './list-controls'
import {
  onlyGenre,
  pageKeyOf,
  placementAfterWrite,
  revealOf,
  type Reveal,
  type WriteTrack,
} from './list-model'
import { ListPage } from './list-page'
import { useNear } from './use-near'
import { usePager } from './use-pager'
import { useTops } from './use-tops'
import './memo-list.css'

export type MemoListViewProps = {
  rows: readonly MemoRow[]
  lists: readonly MemoList[]
  /** null = 「すべて」 */
  listId: string | null
  onListChange: (listId: string | null) => void
  /** 絞り込んでいるジャンル(空 = 絞らない)。一覧と地図で同じ物を使う。書くのをやめて戻っても変わらない。 */
  genres: readonly string[]
  onGenresChange: (genres: readonly string[]) => void
  onOpenShop: (row: MemoRow) => void
  /** 書いている所(null = 書いていない)。`writeSlot` を、その行のすぐ下に置く。 */
  write: MemoWriteAt | null
  onWrite: (at: MemoWriteAt) => void
  writeSlot: ReactNode
  /** 書いたばかりの店。 */
  freshId: string | null
  /**
   * 地図から一覧が前に出るたび(下の帯の「一覧」・地図のペン)に 1 増える。変わったら、全部の頁を動きなしで先頭へ送る。
   * `write` と同じ描画で変わった時は、先頭へ送ってから書く行を動かす。店・詳細・設定から戻った時は変わらない(送った所のまま)。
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

/** 書いた店の縦棒を消すまで(0.4 秒おいて 2.2 秒で薄くする。`ml-mark` と同じ長さ)。 */
const MARK_MS = 2600
/** 書いた店を置く高さ(一覧の高さに対して)。 */
const REVEAL_AT = 0.4

/** 「もういい」を開いた時に、下へ送る長さ。 */
const OPEN_SCROLL = 150

const NO_ROWS: MemoGroups = { want: [], again: [], noThanks: [] }

/**
 * `when` が替わった描画で `onReset` を呼ぶ。横の箱より前に置く: layout effect は前の兄弟から走るので、
 * 同じ描画で入った書く行が元の縦の位置を覚える前に、一番上へ送れる。
 */
function ResetTops({ when, onReset }: { when: string; onReset: () => void }) {
  const doneRef = useRef(when)
  useLayoutEffect(() => {
    if (doneRef.current === when) return
    doneRef.current = when
    onReset()
  }, [when, onReset])
  return null
}

/** 一覧(最初に開く画面)。タブ・絞り込みと並べ替え・行・書く所の置き場。 */
export function MemoListView({
  rows: allRows,
  lists,
  listId,
  onListChange,
  genres,
  onGenresChange,
  onOpenShop,
  write,
  onWrite,
  writeSlot,
  freshId,
  active,
  front,
  openedAt,
  pick,
  onLongPress,
}: MemoListViewProps) {
  const t = useTranslations('memo.common')
  const { open, ensureConsent } = useMemoApp()
  const reducedMotion = useReducedMotion()
  const { list: kept, registerList } = useContext(MemoKeepContext)
  const { form, shopId, pressed, walkFrom, mapRef } = useMemoWide()
  const near = useNear({ open, ensureConsent, held: write !== null, initial: kept?.sort })
  const { sort, here, epoch, denied } = near
  const [controlsOpen, setControlsOpen] = useState(kept?.controlsOpen ?? false)
  const [menu, setMenu] = useState<ListMenu | null>(kept?.menu ?? null)
  const [noThanksOpen, setNoThanksOpen] = useState<ReadonlySet<string>>(() => kept?.noThanksOpen ?? new Set())
  const [placed, setPlaced] = useState<{ epoch: number; items: readonly MemoPlacement[] }>(
    kept?.placed ?? { epoch: 0, items: [] },
  )
  /** 「徒歩圏内だけ」は、広い画面の時だけ、横の地図と一緒に絞る。 */
  const rows = useMemo(() => (walkFrom === null ? allRows : walkRows(allRows, walkFrom)), [allRows, walkFrom])
  const [track, setTrack] = useState<WriteTrack>({ write, freshId, startRows: allRows })
  /** 見せ終えたか、見せないと決めた店。同じ店をもう一度書いた時は、外枠が間に null を挟む。 */
  const [handledId, setHandledId] = useState<string | null>(null)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [shownOpenedAt, setShownOpenedAt] = useState(openedAt)

  // ── 前の描画との違いに合わせる所(effect で state を変えない) ──
  if (menu !== null && (write !== null || !front || pick !== null)) setMenu(null)
  if (track.write !== write || track.freshId !== freshId) {
    const placement = placementAfterWrite(track, write, freshId)
    // 並びが替わる前に覚えた物は、番号が古いので落ちる。
    if (placement !== null) setPlaced({ epoch, items: [...(placed.epoch === epoch ? placed.items : []), placement] })
    setTrack({ write, freshId, startRows: track.write === null ? allRows : track.startRows })
  }
  if (shownOpenedAt !== openedAt) {
    // 地図から戻った時は一番上から見せるので、まだ見せていない店も、見せている途中の店も、見せない。
    setShownOpenedAt(openedAt)
    setHandledId(freshId)
    setReveal(null)
  } else if (freshId !== handledId) {
    const row = freshId === null ? undefined : allRows.find((candidate) => candidate.id === freshId)
    // 行がまだ来ていない時は、読み直しを待つ。
    if (freshId === null || row !== undefined) {
      setHandledId(freshId)
      const next = row === undefined ? null : revealOf(row, { write, active, listId, genres })
      if (next !== null) {
        setReveal(next)
        if (next.openNoThanks) {
          setNoThanksOpen(new Set(noThanksOpen).add(pageKeyOf(next.leaveList ? null : listId)))
        }
      }
    }
  }

  // ── 頁 ──
  const listIds = useMemo(() => [null, ...sortMemoLists(lists).map((list) => list.id)], [lists])
  const index = Math.max(0, listIds.indexOf(listId))
  const pageKey = pageKeyOf(listIds[index] ?? null)
  const boxRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<MemoTabsHandle>(null)
  const changeIndex = (next: number) => {
    setMenu(null)
    onListChange(listIds[next] ?? null)
  }
  const { pagerRef, current, settled, goTo } = usePager({
    count: listIds.length,
    index,
    active,
    onIndexChange: changeIndex,
    tabsRef,
  })
  const { tight, onPageScroll, resetAll, readTops } = useTops(boxRef, pageKey, active, kept?.tops)
  useEffect(() => {
    registerList(() => ({
      sort: keepSort({ sort, here, epoch, denied }),
      placed,
      noThanksOpen,
      controlsOpen,
      menu,
      tops: readTops(),
    }))
    return () => registerList(null)
  }, [registerList, sort, here, epoch, denied, placed, noThanksOpen, controlsOpen, menu, readTops])
  const pageOf = (key: string) => boxRef.current?.querySelector<HTMLElement>(`[data-page="${CSS.escape(key)}"]`)

  // 最初の描画は今の頁の行だけ。ほかの頁の行は、その後に入れる(店の多い人の最初の表示を待たせない)。
  const allPages = useDeferredValue(true, false)
  const items = placed.epoch === epoch ? placed.items : undefined
  const groups = useMemo(() => {
    const sorted = sortMemo(filterGenres(rows, genres), sort, here)
    // 近い順で位置を待つ間は、新しい順で見せている。
    const shownSort = sort === 'near' && here === null ? 'newest' : sort
    return listIds.map((id) =>
      applyPlacements(
        groupMemo(id === null ? sorted : sorted.filter((row) => row.listIds.includes(id))),
        items ?? [],
        shownSort,
      ),
    )
  }, [rows, genres, sort, here, listIds, items])
  const genreOptions = useMemo(
    () => (menu === 'genre' ? genresOf(listId === null ? allRows : allRows.filter((row) => row.listIds.includes(listId))) : []),
    [menu, allRows, listId],
  )

  // 書いた店を見せる。タブと絞り込みを合わせ、それが描かれてから、行を画面の高さの 40% の所へ動かす。
  const shownRef = useRef<Reveal | null>(null)
  const walkHides = reveal !== null && rows !== allRows && !rows.some((row) => row.id === reveal.id)
  useEffect(() => {
    if (reveal === null || shownRef.current === reveal) return
    if (walkHides) mapRef.current?.walkOff()
    if (reveal.leaveList && listId !== null) onListChange(null)
    if (reveal.clearGenres && genres.length > 0) onGenresChange([])
    if (walkHides || (reveal.leaveList && listId !== null) || (reveal.clearGenres && genres.length > 0)) return
    // 書く所の片付けも、次の描画の前に縦の位置を戻す。その後に走るよう、ここで登録する。
    const frame = window.requestAnimationFrame(() => {
      shownRef.current = reveal
      const page = boxRef.current?.querySelector<HTMLElement>('[data-page]:not([inert])')
      const row = page?.querySelector<HTMLElement>(`[data-row="${CSS.escape(reveal.id)}"]`)
      if (page && row) page.scrollTop = Math.max(0, row.offsetTop - page.clientHeight * REVEAL_AT)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [reveal, walkHides, listId, genres, onListChange, onGenresChange, mapRef])
  // 横に店が開いたら、その行が見えていない時だけ、見える所へ送る(3 つ並ぶ時だけ。2 つの時は、店の画面が一覧を隠す)。
  const showOpened = useEffectEvent(() => {
    const box = boxRef.current
    if (form !== 'three' || shopId === null || box === null) return
    const page = box.querySelector<HTMLElement>('[data-page]:not([inert])')
    const row = page?.querySelector<HTMLElement>(`[data-row="${CSS.escape(shopId)}"]`)
    if (!page || !row) return
    const { top, bottom } = row.getBoundingClientRect()
    const above = box.querySelector('.memo-tabs')?.getBoundingClientRect().bottom ?? 0
    const below = box.closest('.memo')?.querySelector('.memo-bar')?.getBoundingClientRect().top ?? window.innerHeight
    if (top < above || bottom > below) page.scrollTop = Math.max(0, row.offsetTop - page.clientHeight * REVEAL_AT)
  })
  useEffect(() => showOpened(), [shopId, pressed])
  // 位置の帯は、広い画面では地図の側の 1 つだけにする。答えが出たら、地図にも求め直させる。
  const answeredRef = useRef({ here, denied })
  const onNearAnswer = useEffectEvent(() => {
    const before = answeredRef.current
    answeredRef.current = { here, denied }
    const answered = (here !== null && here !== before.here) || (denied && !before.denied)
    if (form === 'phone' || !answered) return
    mapRef.current?.askHere()
    if (denied) near.dismiss()
  })
  useEffect(() => onNearAnswer(), [here, denied])
  // 縦棒を消し終えたら外す(戻った時に、もう一度出さない)。
  useEffect(() => {
    if (reveal === null) return
    const timer = window.setTimeout(() => setReveal(null), MARK_MS)
    return () => window.clearTimeout(timer)
  }, [reveal])

  // ── 操作 ──
  const selectTab = (id: string | null) => {
    if (id !== listId) {
      goTo(Math.max(0, listIds.indexOf(id)))
      return
    }
    pageOf(pageKey)?.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }
  const pickGenre = useCallback(
    (genre: string) => {
      setMenu(null)
      onGenresChange(onlyGenre(genres, genre))
    },
    [genres, onGenresChange],
  )
  /** 選ぶ一覧を開いている間に余白を押したら、閉じるだけ。頁が書き始める前に止める。 */
  const onPagerClick = (event: MouseEvent<HTMLElement>) => {
    if (menu === null || (event.target instanceof Element && event.target.closest('button') !== null)) return
    event.stopPropagation()
    setMenu(null)
  }
  const clearGenres = useCallback(() => onGenresChange([]), [onGenresChange])
  const walking = walkFrom !== null
  /** 「合う店が無い」の「すべて見る」。 */
  const showAll = useCallback(() => {
    if (walking) mapRef.current?.showAll()
    else clearGenres()
  }, [walking, mapRef, clearGenres])
  const toggleNoThanks = useCallback(
    (key: string, page: HTMLElement | null) => {
      const opens = !noThanksOpen.has(key)
      const next = new Set(noThanksOpen)
      if (opens) next.add(key)
      else next.delete(key)
      setNoThanksOpen(next)
      // 開いた行が下の帯に隠れないよう、描いた後に少し下へ送る。
      if (opens) {
        window.requestAnimationFrame(() =>
          page?.scrollBy({ top: OPEN_SCROLL, behavior: reducedMotion ? 'instant' : 'smooth' }),
        )
      }
    },
    [noThanksOpen, reducedMotion],
  )

  // 「店を選択」の間は、タブだけにする。絞ったまま入った時は、外せるように今の印を残す。
  const controlsShown = pick === null ? controlsOpen || genres.length > 0 || menu !== null : genres.length > 0
  const tabsTight = tight || pick !== null
  const labelFrom = open && sort === 'near' ? here : null
  return (
    <div
      ref={boxRef}
      className="ml"
      data-open={controlsShown ? '' : undefined}
      data-tight={tabsTight ? '' : undefined}
      data-writing={write === null ? undefined : ''}
    >
      <div className="ml-head" inert={write !== null}>
        <MemoTabs ref={tabsRef} lists={lists} listId={listId} onSelect={selectTab} tight={tabsTight} fade />
        {(pick === null || controlsShown) && (
          <ListControls
            open={controlsOpen}
            onToggle={() => {
              setControlsOpen(!controlsOpen)
              setMenu(null)
            }}
            menu={menu}
            onMenu={(next) => setMenu(menu === next ? null : next)}
            genres={genres}
            onClearGenres={() => {
              setMenu(null)
              clearGenres()
            }}
            sort={sort}
            hidden={tabsTight && !controlsShown}
          />
        )}
        {denied && form === 'phone' && (
          <div className="ml-banner">
            <LocationPermissionBanner onDismiss={near.dismiss} onRetry={near.retry} retrying={near.retrying} />
          </div>
        )}
        {menu === 'genre' && (
          <GenrePicker
            options={genreOptions}
            genres={genres}
            onChange={(next) => {
              resetAll()
              onGenresChange(next)
            }}
            onClose={() => setMenu(null)}
            onDone={() => {
              setMenu(null)
              resetAll()
            }}
          />
        )}
        {menu === 'sort' && (
          <SortPicker
            sort={sort}
            onPick={(next) => {
              setMenu(null)
              resetAll()
              near.choose(next)
            }}
            onClose={() => setMenu(null)}
          />
        )}
      </div>
      {/* 絞り込みか並べ替えが替わった時(地図で替わった時も)と、地図から戻った時 */}
      <ResetTops when={JSON.stringify([openedAt, sort, epoch, walking, ...genres])} onReset={resetAll} />
      <div ref={pagerRef} className="ml-pager memo-enter-rows" onClickCapture={onPagerClick}>
        {listIds.map((id, i) => {
          const key = pageKeyOf(id)
          const isCurrent = i === current
          return (
            <ListPage
              key={key}
              pageKey={key}
              label={id === null ? t('all') : (lists.find((list) => list.id === id)?.name ?? '')}
              groups={isCurrent || allPages ? (groups[i] ?? NO_ROWS) : NO_ROWS}
              lists={lists}
              current={isCurrent}
              watching={active && isCurrent && settled && menu === null && write === null}
              filtered={genres.length > 0 || walking}
              noThanksOpen={noThanksOpen.has(key)}
              here={labelFrom}
              markId={reveal?.id ?? null}
              openedId={shopId}
              write={isCurrent ? write : null}
              writeSlot={isCurrent && write !== null ? writeSlot : null}
              onScroll={onPageScroll}
              onOpenShop={onOpenShop}
              onGenre={pickGenre}
              onShowAll={showAll}
              onToggleNoThanks={toggleNoThanks}
              onWrite={onWrite}
              onLongPress={onLongPress}
              pick={pick}
            />
          )
        })}
      </div>
    </div>
  )
}
