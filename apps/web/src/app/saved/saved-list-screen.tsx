'use client'

import {
  APILoadingStatus,
  APIProvider,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  SAVED_PLACE_STATUSES,
  SHARED_LIST_DAYS_DEFAULT,
  SHARED_LIST_MAX_PER_USER,
  SHARED_LIST_PLACES_MAX,
  type SavedPlaceStatus,
} from '@harema/shared/constants'
import { filterByList, pinMarkFor, type PinMark } from '@harema/shared/lists'
import type { CreateDraftItem } from '@harema/shared/validations'
import { FullViewportShell } from '@/app/full-viewport-shell'
import { clientEnv } from '@/env/client'
import { HOME_PATH } from '@/lib/home-path'
import {
  LIST_PARAM,
  parseListParam,
  pathWithList,
  searchWithList,
} from '@/lib/lists/list-filter-url'
import {
  bulkBarRows,
  countsForTabs,
  listsForBulkAdd,
  resolveSelectedList,
  selectEntryEnabled,
  selectionLimitHit,
  toggleSelection,
} from '@/lib/lists/list-selection'
import { getPlaceDetails } from '@/lib/places/details-cache'
import { discardCreateDraft, putCreateDraft } from '@/lib/shared-lists/create-draft'
import {
  PICK_PARAM,
  detailHref,
  initialCheckedIds,
  itemsAfterPick,
  itemsOverLimit,
  memosForItems,
  newCreateDraft,
  sheetReturnHref,
  withUnsavedPlace,
  type PickMode,
} from '@/lib/shared-lists/draft-flow'
import { useCreateDraft } from '@/lib/shared-lists/use-create-draft'
import { BulkBar, PickBar } from '../lists/bulk-bar'
import { BulkDeleteDialog } from '../lists/bulk-delete-dialog'
import { changeListPlaces } from '../lists/list-actions'
import { usePinSettings } from '@/lib/pin-settings/context'
import { ListChips } from '../lists/list-chips'
import { ColorDot } from '../lists/list-mark'
import { ListEditorSheet } from '../lists/list-editor-sheet'
import { ListSheet, useListSheetCover } from '../lists/list-sheet'
import { CreateSharedSheet, type CreateSheetFields, type CreateSheetOutcome } from '../lists/shared/create-sheet'
import { SearchPlaceSheet } from '../lists/shared/search-place-sheet'
import type { SharedListSummary, SharedListsState } from '@/lib/shared-lists/summary'
import { StatusPickSheet } from '../lists/status-pick-sheet'
import type { ListItem } from '../lists/types'
import type { ConsentNoticeContent } from '../map/consent-notice-dialog'
import { MapToast } from '../map/map-toast'
import type { BulkErrorToastVariant, BulkLimitToastVariant, ListToastVariant } from '../map/types'
import { addSharedListPlaces } from '../shared-list/actions'
import { SharedToast, isSharedToastVariant, type SharedToastVariant } from '../shared-list/shared-toast'
import { bulkChangeStatus, bulkDeleteSavedPlaces } from './bulk-actions'
import { GoogleAttribution } from './google-attribution'
import {
  ADDRESS_GAP,
  ADDRESS_SLOT_HEIGHT,
  LIST_VISIBLE_ROWS,
  NAME_SLOT_HEIGHT,
  ROW_BORDER,
  ROW_PADDING_Y,
  listRegionHeight,
} from './list-map-layout'
import { SavedListMap } from './saved-list-map'
import { claimDisplayFetch, namedDisplays } from './saved-rows'
import type { PlaceDisplay, SavedListCounts, SavedListRow } from './types'
import { useMemoBack } from '../memo/memo-keep'
import { BODY, META, NUM, heading } from '../text-styles'
import { leaveToLogin } from '@/lib/session-ended'
import { markSharedAddedNotice } from '@/lib/shared-lists/added-notice'

type SavedListScreenProps = {
  rows: SavedListRow[]
  counts: SavedListCounts
  initialStatus: SavedPlaceStatus
  /** 自分のリストの全行(札の列・行の絵・一括)。 */
  lists: ListItem[]
  /** リストを開いてよいか(ポリシー 4 回目の改定に同意した人だけ真)。偽の間、リストの部品(「選ぶ」・札の段・行のアイコンの枠・リストのシート)を描かない。 */
  listsOpen: boolean
  /**
   * 一時リストの入口の状態(`shared_lists_open()` が真の人にだけ `open`・今ある自分の一時リスト)。偽・読みの失敗の間は、
   * 帯の「一時リストを作成する」と「リストに入れる」のシートの一時リストの段を描かない(門が閉じた人には出ない)。
   */
  sharedLists: SharedListsState
  /** 検証済みの本人(`getVerifiedUser()` の `sub`)。一時リストの下書きが本人の物かを照らすためだけに使う。 */
  userId: string
  /** 改定のお知らせの中身(お知らせが要る人だけ)。保存していない店を含めて作る時に、作成するシートが先に出す。 */
  consentNotice: ConsentNoticeContent | null
  /**
   * 選ぶ形の印(`?pick=create|add`。「リスト」の画面・詳細の「+ 保存した店から選ぶ」が付ける。入口の門 `searchOpen` が偽の人には null)。
   * 印があり、下書きが本人の物で在る時だけ、一時リストの下書きの選ぶ形(帯のボタンは 1 つ・チェックはタブと札を替えても残る)で開く。
   */
  initialPick: PickMode | null
  /** 「Google マップから取り込む」の入口を出すか(保存が 1 件も無く、取り込みの門が開いている人だけ真。判定は page.tsx)。 */
  importOpen: boolean
}

/** トースト退場アニメの尺。globals.css の `--dur-slow: 240ms` と一致させる。 */
const TOAST_EXIT_MS = 240
const TOAST_VISIBLE_MS = 4000

/** 一覧の知らせ。リストの 3 種に、一括の状態の変更の後の「更新しました。」(保存のシートの文)と、一括の状態の変更・削除の失敗を足す。 */
type ScreenToastVariant =
  | ListToastVariant
  | BulkErrorToastVariant
  | BulkLimitToastVariant
  | 'save-updated'
  | SharedToastVariant

/**
 * 一覧の外殻。`useMapsLibrary('places')` は `<APIProvider>` の内側でしか解決しないので、
 * 中身を分けてここで包む。地図は `saved-list-map.tsx` に 1 つ。一覧を開くたび(詳細から
 * 戻るたびを含む)に Map loads が 1 回(タブを替えても作り直さない)。
 */
export function SavedListScreen({
  rows,
  counts,
  initialStatus,
  lists,
  listsOpen,
  sharedLists,
  userId,
  consentNotice,
  initialPick,
  importOpen,
}: SavedListScreenProps) {
  // 地図の SDK の言語は表示言語に合わせる。region は国の書式と順位の指定なので JP のまま。
  const locale = useLocale()
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language={locale} region="JP">
      <SavedListView
        rows={rows}
        counts={counts}
        initialStatus={initialStatus}
        lists={lists}
        listsOpen={listsOpen}
        sharedLists={sharedLists}
        userId={userId}
        consentNotice={consentNotice}
        initialPick={initialPick}
        importOpen={importOpen}
      />
    </APIProvider>
  )
}

function SavedListView({
  rows,
  counts,
  initialStatus,
  lists,
  listsOpen,
  sharedLists,
  userId,
  consentNotice,
  initialPick,
  importOpen,
}: SavedListScreenProps) {
  const t = useTranslations('web.savedList')
  const router = useRouter()
  const memoBack = useMemoBack(router)
  const lt = useTranslations('web.lists')
  const importT = useTranslations('web.placeImport')
  const detail = useTranslations('web.placeDetail')
  // 色のモードの時、行の札はリストの色の丸(アイコンのモード・閉じている間は今のアイコン)。
  const { listMode } = usePinSettings()
  const common = useTranslations('web.common')
  const statusNames = useTranslations('savedPlaceStatus')
  const places = useMapsLibrary('places')
  const apiStatus = useApiLoadingStatus()
  const [status, setStatus] = useState<SavedPlaceStatus>(initialStatus)
  // ピンを押して選んだ行。タブを替える・地図の何も無い所を押すと外れる。
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // リストの絞り(null = すべて)。初期値は URL の `list`(uuid の形の時だけ)で、地図から引き継ぐ。
  // 自分のリストに無い id・消えたリストの id は「すべて」に戻す。解決済みの値は下の effect が URL に写す。
  const searchParams = useSearchParams()
  const [selectedListId, setSelectedListId] = useState<string | null>(() =>
    parseListParam(searchParams.get(LIST_PARAM)),
  )
  const activeListId = resolveSelectedList(selectedListId, lists)
  // 解決済みの絞りを URL の `list` に写す(ほかの query は残す)。履歴は積まない(replaceState)。
  // 書きを 0ms 遅らせる: 最初の読み込みでは、画面の effect が Next の replaceState の包み(AppRouter の effect)より先に走り、
  // 包まれる前に書くと Next の履歴の印を消して、後でその項目へブラウザの戻るで戻れなくなる。
  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = searchWithList(window.location.search, activeListId)
      if (next === window.location.search) return
      window.history.replaceState(null, '', window.location.pathname + next)
    }, 0)
    return () => window.clearTimeout(id)
  }, [activeListId])
  // 「選ぶ」の状態(頭の入口から入る別の状態)。選んだ行は `saved_places.id`(100 件まで)。
  const [selecting, setSelecting] = useState(false)
  // 一時リストの下書きの選ぶ形(単位 temp-list-unsaved・A3)。pickMode = 作る途中・足す途中(印があれば最初から)。
  // 下書き(sessionStorage)は最初の描画の後に読めるので、チェックは「触った後の値(checkedOverride)」と「下書きの保存した店(draftChecked)」から導く
  // (描画がサーバと食い違わない・effect 内の setState を避ける)。inPlacePick = 保存した店の一覧の中のシートから入った選ぶ形(帯は同じ画面のシートへ戻る)。
  const draft = useCreateDraft(userId)
  const [pickMode, setPickMode] = useState<PickMode | null>(initialPick)
  const [inPlacePick, setInPlacePick] = useState(false)
  const [checkedOverride, setCheckedOverride] = useState<string[] | null>(null)
  const rowIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows])
  const draftChecked = useMemo(() => initialCheckedIds(draft, rowIds), [draft, rowIds])
  const pickActive = pickMode !== null && draft !== null && draft.mode === pickMode
  const checkedIds = useMemo(
    () => checkedOverride ?? (pickActive ? draftChecked : []),
    [checkedOverride, pickActive, draftChecked],
  )
  const setCheckedIds = useCallback(
    (next: string[] | ((current: string[]) => string[])) => {
      const base = pickActive ? draftChecked : []
      setCheckedOverride((previous) => (typeof next === 'function' ? next(previous ?? base) : next))
    },
    [pickActive, draftChecked],
  )
  const selectingNow = selecting || pickActive
  // シート。bulk = 一括の入れるリストを選ぶ。statusSheetOpen = 一括の状態を選ぶ。
  // newListOpen = 名前とアイコン(「入れるリストを選ぶ」の「新しいリスト」から開く。作ったら選んだ店をそのまま入れる)。
  // deleteConfirmOpen = 一括の削除の確認。busy = 一括の送信中(帯のボタンを押せなくする)。
  const [bulkSheet, setBulkSheet] = useState<'add' | null>(null)
  const [statusSheetOpen, setStatusSheetOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [newListOpen, setNewListOpen] = useState(false)
  // 一時リストを作るシート(帯の「一時リストを作成する」・選ぶ形の帯から)。items = シートの店(保存した店と、検索で足した保存していない店)・
  // fields = 下書きから戻った時の入力。null = 閉じている。searching = 「店を検索して入れる」のシート。
  const [sharedSheet, setSharedSheet] = useState<{
    key: number
    items: CreateDraftItem[]
    fields: CreateSheetFields
  } | null>(null)
  const [searching, setSearching] = useState(false)
  const sharedCreateOpen = sharedSheet !== null
  const sheetOpen = bulkSheet !== null || statusSheetOpen || newListOpen || sharedCreateOpen
  // シートが開いている間、地図の器の下端をシートの上端で終える(Google の帰属表示を隠さない)。
  const mapOuterRef = useRef<HTMLDivElement>(null)
  const mapBoxRef = useRef<HTMLDivElement>(null)
  const sheetWrapperRef = useRef<HTMLDivElement>(null)
  useListSheetCover(sheetOpen, mapBoxRef, mapOuterRef, sheetWrapperRef)

  const [toast, setToast] = useState<{ nonce: number; variant: ScreenToastVariant } | null>(null)
  const [toastVisible, setToastVisible] = useState(false)
  const toastExitTimerRef = useRef<number | null>(null)
  const showToast = useCallback((variant: ScreenToastVariant) => {
    if (toastExitTimerRef.current !== null) {
      window.clearTimeout(toastExitTimerRef.current)
      toastExitTimerRef.current = null
    }
    setToast((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, variant }))
  }, [])
  const dismissToast = useCallback(() => {
    setToastVisible(false)
    if (toastExitTimerRef.current !== null) window.clearTimeout(toastExitTimerRef.current)
    toastExitTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastExitTimerRef.current = null
    }, TOAST_EXIT_MS)
  }, [])
  useEffect(() => {
    if (!toast) return
    const enterId = window.requestAnimationFrame(() => setToastVisible(true))
    const dismissId = window.setTimeout(dismissToast, TOAST_VISIBLE_MS)
    return () => {
      window.cancelAnimationFrame(enterId)
      window.clearTimeout(dismissId)
    }
  }, [toast, dismissToast])
  useEffect(
    () => () => {
      if (toastExitTimerRef.current !== null) window.clearTimeout(toastExitTimerRef.current)
    },
    [],
  )
  // 解決済みの表示値はタブをまたいで画面が持つ。行ローカルに置くと、タブを戻すたびに行が
  // 再マウントして空へ戻り、キャッシュヒットでも一度ちらつく。
  const [displays, setDisplays] = useState<ReadonlyMap<string, PlaceDisplay>>(
    () => new Map(),
  )
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  // 発火済みの place_id。**1 行 1 回の発火と StrictMode の二重実行ガードを兼ねる** ——
  // details-cache は解決後にしかキャッシュへ書かないので、並走した 2 本はどちらもキャッシュを
  // 外して 2 回課金される(/map の placeFetchInFlightRef と同じ層で塞ぐ)。
  // 失敗しても消さない = 自動リトライしない(ネットワーク断では可視行が全部失敗するので、
  // リトライは日次 cap を二重に焼く)。
  const startedRef = useRef<Set<string>>(new Set())

  // 店名を自分で持つ行の表示(取得しない)。Google から取れた表示と合わせて、行と、一時リストを作るシートに渡す。
  const named = useMemo(() => namedDisplays(rows), [rows])
  const shownDisplays = useMemo(() => new Map([...displays, ...named]), [displays, named])

  const markFailed = useCallback((googlePlaceId: string) => {
    setFailed((previous) => new Set(previous).add(googlePlaceId))
  }, [])

  const loadDisplay = useCallback(
    async (placesLibrary: google.maps.PlacesLibrary, googlePlaceId: string) => {
      try {
        // 一覧のマスクは店舗詳細(即時)と同じ(Pro 帯・spec §4.2)。取得口は details-cache に閉じる
        // (spec §4.3)—— 画面から Places SDK のフィールド取得を直接呼ばない。
        // 2026-11-25 に、国を見分けるため `addressComponents`(Essentials・帯は変わらない)を足した。一覧には札を置かず、
        // 店舗詳細が一覧と同じキャッシュの項目を使うために揃える(足さないと、一覧から詳細を開くたびに取り直す)。
        // 所有者の決定 2026-11-25・harema#219。
        const place = await getPlaceDetails(placesLibrary, googlePlaceId, [
          'displayName',
          'formattedAddress',
          'addressComponents',
        ])
        const displayName = place.displayName
        const formattedAddress = place.formattedAddress
        // 片方でも欠けた行は 2 行構造を組めない。空のまま残すと「取得中」と見分けが
        // つかなくなるので、失敗として扱う(確定文言を出す)。
        if (typeof displayName !== 'string' || typeof formattedAddress !== 'string') {
          markFailed(googlePlaceId)
          return
        }
        setDisplays((previous) =>
          new Map(previous).set(googlePlaceId, { displayName, formattedAddress }),
        )
      } catch {
        // 握り潰しではない —— 失敗はその行の確定文言として画面に出る。Places の応答も
        // 失敗も log に残さない(spec §4.1 の趣旨)。
        markFailed(googlePlaceId)
      }
    },
    [markFailed],
  )

  // Maps JS 本体が読み込めなかった(面 10・WP-10 S10)。可視判定待ちの行は交差観測が二度と
  // 発火しないのでスケルトンに固まる —— 描画時に導出する値として全行を既存の失敗行表示
  // (承認済みの面。新しい面を作らない)へ収束させる(effect 内 setState を避ける
  // = react-hooks/set-state-in-effect)。
  const mapsFailed = apiStatus === APILoadingStatus.FAILED

  /**
   * ライブラリが未ロードのあいだは null を返し、行に監視を始めさせない。解決した時点で
   * 参照が変わり、行の effect が張り直されて交差判定がやり直される —— 取りこぼしも
   * 発火待ちキューも要らなくなる(observe した瞬間に、既に交差している要素へ 1 回届く)。
   * 店名を自分で持つ店は取らない(一時リストを作るシートの `ensureName` も同じ口を通る)。
   */
  const handleRowVisible = useMemo(() => {
    if (places === null) return null
    return (googlePlaceId: string) => {
      if (!claimDisplayFetch(googlePlaceId, named, startedRef.current)) return
      void loadDisplay(places, googlePlaceId)
    }
  }, [places, loadDisplay, named])

  const selectStatus = useCallback(
    (next: SavedPlaceStatus) => {
    setStatus(next)
    setSelectedId(null)
    // 一時リストの下書きの選ぶ形では、タブを替えてもチェックは外れない(A3)。
    if (!pickActive) setCheckedIds([])
    // 新しいタブは先頭から見せる(前のタブで動かした位置のままだと 1 番からの札とピンが食い違い、
    // 先頭の行も取得されない)。即時に戻す(滑らかだと途中の行が交差して取得が増える)。
    listRef.current?.scrollTo({ top: 0, behavior: 'instant' })
    // URL だけを追随させる(サーバを再実行しない = 解決済みの表示値が生き残る)。
    // pushState にしないのは、タブを触るたびに履歴が積まれて戻るが効きにくくなるため。
    // 絞り(`list`)は落とさない。
    // 選ぶ形の印(`pick`)は残す(読み直しても選ぶ形で開く)。
    const pickParam = new URLSearchParams(window.location.search).get(PICK_PARAM)
    const nextSearch = searchWithList(`?status=${next}`, activeListId)
    window.history.replaceState(
      null,
      '',
      pickParam === null ? nextSearch : `${nextSearch}&${PICK_PARAM}=${encodeURIComponent(pickParam)}`,
    )
  },
    [activeListId, pickActive, setCheckedIds],
  )

  const clearSelection = useCallback(() => setSelectedId(null), [])

  // 札を替えたら、タブを替えた時と同じ扱い(選びを外す・一覧を先頭へ即時に戻す)。地図の範囲は markers の変化で合わせ直る。
  // 一時リストの下書きの選ぶ形では、札を替えてもチェックは外れない(A3)。
  const selectList = useCallback(
    (next: string | null) => {
      setSelectedListId(next)
      setSelectedId(null)
      if (!pickActive) setCheckedIds([])
      listRef.current?.scrollTo({ top: 0, behavior: 'instant' })
    },
    [pickActive, setCheckedIds],
  )

  const endSelecting = useCallback(() => {
    setSelecting(false)
    setPickMode(null)
    setInPlacePick(false)
    setCheckedOverride([])
  }, [])

  // 一括でリストへ入れる・外す。結果は知らせで伝える。成功したら選びが終わる(失敗では選びを残す)。
  const applyBulk = useCallback(
    async (op: 'add' | 'remove', listId: string, savedPlaceIds: string[]) => {
      setBusy(true)
      try {
        const result = await changeListPlaces({ listId, savedPlaceIds, op })
        if (result.ok) {
          showToast(op === 'add' ? 'list-added' : 'list-removed')
          endSelecting()
          return
        }
        // ログインが切れていたら、保存のシート・リストの編集と同じくログインへ送る(待っても直らない)。
        if (result.reason === 'unauthenticated') {
          leaveToLogin()
          return
        }
      } catch {
        // 握り潰しではない。失敗の知らせを出す。
      } finally {
        setBusy(false)
      }
      showToast('list-error')
    },
    [showToast, endSelecting],
  )

  // チェックを付けた行(付けた順)。一覧の全ての行から引く(選ぶ形ではタブをまたいでチェックが残る)。
  const checkedRows = useMemo(() => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    return checkedIds.flatMap((id) => {
      const row = byId.get(id)
      return row === undefined ? [] : [{ savedPlaceId: row.id, googlePlaceId: row.googlePlaceId }]
    })
  }, [rows, checkedIds])

  // 帯の「一時リストを作成する」。既に 2 個ある時・21 件以上を選んでいる時は、シートを開かず失敗の知らせを出す
  // (今の「一度に選べるのは {count} 件までです。」と同じ器。所有者 2026-12-11 22:42・harema#152 のコメント 7622380423)。
  // 新しく始める時は前の下書きを捨てて、選んだ店だけのシートを開く(店の後の 2 行は入口の門が真の時だけ)。
  const startSharedCreate = useCallback(() => {
    if (!sharedLists.open) return
    if (sharedLists.lists.length >= SHARED_LIST_MAX_PER_USER) {
      showToast('shared-count-limit')
      return
    }
    if (checkedIds.length > SHARED_LIST_PLACES_MAX) {
      showToast('shared-places-limit')
      return
    }
    const items = itemsAfterPick([], checkedRows)
    discardCreateDraft()
    putCreateDraft(userId, newCreateDraft(items))
    setSharedSheet({
      key: Date.now(),
      items,
      fields: { name: '', days: SHARED_LIST_DAYS_DEFAULT, memos: {} },
    })
  }, [sharedLists, checkedIds.length, checkedRows, showToast, userId])

  // 作るシートが閉じた後: 下書きは役目を終える(作った・閉じて取り消した)。作った時は選びを終え、シートが決めた知らせ(コピーした・できなかった・上限)を出す。
  // 作らずに閉じた時は選びを残す。
  const finishSharedCreate = useCallback(
    (outcome: CreateSheetOutcome) => {
      discardCreateDraft()
      setSharedSheet(null)
      setSearching(false)
      if (outcome.created) endSelecting()
      if (outcome.toast !== undefined) showToast(outcome.toast)
    },
    [endSelecting, showToast],
  )

  // 作るシートの「+ 保存した店から選ぶ」。入力と店を下書きに置き、この画面の選ぶ形(作る途中の帯)へ入る。下書きの保存した店にチェックを付けておく。
  const pickSavedFromSheet = useCallback(
    (fields: CreateSheetFields) => {
      if (sharedSheet === null) return
      const next = { ...newCreateDraft(sharedSheet.items), name: fields.name, days: fields.days, memos: { ...fields.memos } }
      putCreateDraft(userId, next)
      setSharedSheet(null)
      setSearching(false)
      // 一括の選びから来た時も、選ぶ形に入ったら一括の選びは終える(帯は選ぶ形の帯だけ)。
      setSelecting(false)
      setPickMode('create')
      setInPlacePick(true)
      setCheckedOverride(initialCheckedIds(next, rowIds))
    },
    [sharedSheet, userId, rowIds],
  )

  // 検索で選んだ店を、保存していない店としてシートの店に足す(同じ店が在れば足さない・20 店まで)。
  const addSearchedPlace = useCallback(
    (googlePlaceId: string) => {
      if (sharedSheet === null) return
      const next = withUnsavedPlace(sharedSheet.items, googlePlaceId)
      if (!next.added) return
      if (itemsOverLimit(next.items)) {
        showToast('shared-places-limit')
        return
      }
      putCreateDraft(userId, { ...newCreateDraft(next.items), name: '', memos: {} })
      setSharedSheet({ ...sharedSheet, items: next.items })
    },
    [sharedSheet, showToast, userId],
  )

  // 作った後の一時リストへ、選んだ店を入れる(「リストに入れる」のシートの一時リストの段・選ぶ形の帯の「一時リストに入れる」)。20 件を超える時は何も入れず上限の知らせ。
  // 成功した時は true。失敗の知らせはここで出す。
  const addCheckedToSharedList = useCallback(
    async (sharedListId: string): Promise<boolean> => {
      if (checkedIds.length > SHARED_LIST_PLACES_MAX) {
        showToast('shared-places-limit')
        return false
      }
      setBusy(true)
      try {
        const result = await addSharedListPlaces({
          sharedListId,
          items: checkedIds.map((savedPlaceId) => ({ kind: 'saved' as const, savedPlaceId })),
        })
        if (result.ok) return true
        if (result.reason === 'unauthenticated') {
          leaveToLogin()
          return false
        }
        showToast(
          result.reason === 'limit' || result.reason === 'invalid_input'
            ? 'shared-places-limit'
            : result.reason === 'gone'
              ? 'shared-change-gone'
              : 'shared-error',
        )
        return false
      } catch {
        // 握り潰しではない。失敗の知らせを出す。
      } finally {
        setBusy(false)
      }
      showToast('shared-error')
      return false
    },
    [checkedIds, showToast],
  )

  const applySharedAdd = useCallback(
    async (list: SharedListSummary) => {
      if (await addCheckedToSharedList(list.id)) {
        showToast('shared-added')
        endSelecting()
      }
    },
    [addCheckedToSharedList, showToast, endSelecting],
  )

  // 選ぶ形の帯のボタン(1 つだけ)。作る途中は、チェックの店 + 下書きの保存していない店を下書きに置き、作成するシートへ戻る
  // (「リスト」の画面から来た時は /lists の上のシート・この画面の中から入った時はこの画面のシート)。足す途中は、チェックの店を入れて詳細へ戻る。
  const pressPickBar = useCallback(async () => {
    if (!pickActive || draft === null) return
    if (draft.mode === 'create') {
      const items = itemsAfterPick(draft.items, checkedRows)
      if (itemsOverLimit(items)) {
        showToast('shared-places-limit')
        return
      }
      const next = { ...draft, items, memos: memosForItems(items, draft.memos) }
      putCreateDraft(userId, next)
      if (inPlacePick) {
        setPickMode(null)
        setInPlacePick(false)
        setCheckedOverride([])
        setSharedSheet({
          key: Date.now(),
          items,
          fields: { name: next.name, days: next.days, memos: next.memos },
        })
        return
      }
      router.push(sheetReturnHref())
      return
    }
    if (draft.sharedListId === undefined) return
    if (await addCheckedToSharedList(draft.sharedListId)) {
      discardCreateDraft()
      // 詳細へ戻ったら「一時リストに入れました。」を出す(一覧から入れた時の `applySharedAdd` と同じ知らせ。iPhone は詳細へ戻って出す)。
      markSharedAddedNotice(draft.sharedListId)
      router.push(detailHref(draft.sharedListId))
    }
  }, [pickActive, draft, checkedRows, inPlacePick, userId, router, showToast, addCheckedToSharedList])

  // 選ぶ形の「キャンセル」。下書きを捨てる。「リスト」の画面・詳細から来た時はそこへ戻り、この画面の中から入った時は選びを終える。
  const cancelPick = useCallback(() => {
    const sharedListId = draft?.sharedListId
    discardCreateDraft()
    if (inPlacePick) {
      endSelecting()
      return
    }
    router.push(pickMode === 'add' && sharedListId !== undefined ? detailHref(sharedListId) : '/lists')
  }, [draft, inPlacePick, pickMode, endSelecting, router])

  // 一括の状態の変更。今のタブの状態(`status`)を `from` として送る。結果は知らせで伝える。成功したら選びが終わる(失敗では選びを残す)。
  const changeStatus = useCallback(
    async (to: SavedPlaceStatus) => {
      setBusy(true)
      try {
        const result = await bulkChangeStatus({ savedPlaceIds: checkedIds, from: status, to })
        if (result.ok) {
          showToast('save-updated')
          endSelecting()
          return
        }
        if (result.reason === 'unauthenticated') {
          leaveToLogin()
          return
        }
      } catch {
        // 握り潰しではない。失敗の知らせを出す。
      } finally {
        setBusy(false)
      }
      showToast('bulk-error')
    },
    [checkedIds, status, showToast, endSelecting],
  )

  // 一括の削除。確認(BulkDeleteDialog)の「削除する」から。成功しても知らせは出さない(店が一覧から消える)。確認は結果の後に必ず閉じる。
  const deleteChecked = useCallback(async () => {
    setBusy(true)
    try {
      const result = await bulkDeleteSavedPlaces({ savedPlaceIds: checkedIds })
      if (result.ok) {
        endSelecting()
        return
      }
      if (result.reason === 'unauthenticated') {
        leaveToLogin()
        return
      }
    } catch {
      // 握り潰しではない。失敗の知らせを出す。
    } finally {
      setBusy(false)
      setDeleteConfirmOpen(false)
    }
    showToast('bulk-error')
  }, [checkedIds, showToast, endSelecting])

  // ピンを押したら、一覧の器をその行まで即時に動かす。滑らかに動かすと途中のフレームで間の行が
  // 領域を通り、通った行がすべて取得される(課金が増える)。Places は呼ばない。
  const selectRow = useCallback((id: string) => {
    setSelectedId(id)
    const list = listRef.current
    const rowElement = list?.querySelector<HTMLElement>(`[data-saved-row-id="${CSS.escape(id)}"]`)
    if (!list || !rowElement) return
    // +1px: offsetTop ちょうどだと、1 つ上の行の下端が領域の上端に接し、IntersectionObserver は
    // 接しているだけ(交わりの面積 0)でも交差と数えるので、見えていない上の行まで取得される
    // (Mac の確かめ B4 で 7 行目が 1 件多く取れた)。1px ずらして接しないようにする。
    list.scrollTo({ top: rowElement.offsetTop + 1, behavior: 'instant' })
  }, [])

  // 絞った後の行。行・ピンとも同じ絞りを通る(番号は絞った後の並びの 1 始まり)。
  const filteredRows = useMemo(() => filterByList(rows, activeListId), [rows, activeListId])
  // 一覧の地図の番号のピンに渡す行。色のモードで色のリストの店は、行の札と同じ決まり(pinMarkFor)の mono の色を listColor に付ける。
  const mapRows = useMemo(
    () =>
      filteredRows.map((row) => {
        const mark = pinMarkFor(row.listIds, lists, activeListId, listMode)
        return { ...row, listColor: mark.kind === 'mono' ? mark.color : null }
      }),
    [filteredRows, lists, activeListId, listMode],
  )
  const statusRows = rows.filter((row) => row.status === status)
  const visibleRows = filteredRows.filter((row) => row.status === status)
  // タブの札の数。すべてならサーバの数、絞っている時は行・ピンと同じ絞りを通した数。
  const tabCounts = countsForTabs(counts, rows, activeListId)
  // 「選ぶ」を押せるのは、選んでいる間か、見えている行がある時だけ(0 件の絞り・空のタブでは押せない)。
  // 選ぶ形(一時リストの下書き)の間は、行が 0 件でも「キャンセル」を押せる。
  const canSelect = selectEntryEnabled(visibleRows.length, selecting) || pickActive

  return (
    <FullViewportShell>
      <header
        style={{
          flex: 'none',
          height: 52,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
        }}
      >
        <Link
          href={pathWithList(HOME_PATH, activeListId)}
          aria-label={memoBack.label ?? detail('backLabel')}
          onClick={memoBack.onClick}
          style={{
            flex: 'none',
            width: 36,
            height: 36,
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--surface)',
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--fg-1)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </Link>
        <span
          style={{
            ...heading(18),
            color: 'var(--fg-1)',
          }}
        >
          {selectingNow ? lt('selectedCount', { count: checkedIds.length }) : t('title')}
        </span>
        {listsOpen && (
          <button
            type="button"
            data-testid="list-select"
            disabled={!canSelect}
            onClick={() => (pickActive ? cancelPick() : selecting ? endSelecting() : setSelecting(true))}
            style={{
              ...META,
              marginLeft: 'auto',
              flex: 'none',
              height: 36,
              boxSizing: 'border-box',
              padding: '0 12px',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-control)',
              background: 'var(--surface)',
              color: 'var(--fg-1)',
              cursor: 'pointer',
              // 押せない時の値は、同じ画面の一括の帯のボタン(bulk-bar.tsx)と同じ。
              ...(canSelect ? {} : { opacity: 0.5, cursor: 'default' }),
            }}
          >
            {selectingNow ? common('cancel') : lt('select')}
          </button>
        )}
      </header>

      <div
        role="tablist"
        style={{
          flex: 'none',
          display: 'flex',
          borderBottom: '1px solid var(--border)',
        }}
      >
        {SAVED_PLACE_STATUSES.map((tabStatus) => {
          const active = tabStatus === status
          return (
            <button
              key={tabStatus}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectStatus(tabStatus)}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '13px 2px',
                marginBottom: -1,
                background: 'transparent',
                border: 0,
                borderBottom: `2px solid ${active ? 'var(--accent)' : 'transparent'}`,
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  ...META,
                  fontWeight: active ? 700 : undefined,
                  color: active ? 'var(--fg-1)' : 'var(--fg-2)',
                }}
              >
                {statusNames(tabStatus)}
              </span>
              <span
                style={{
                  ...NUM,
                  fontSize: 11,
                  lineHeight: '16px',
                  color: 'var(--fg-2)',
                  background: 'var(--bg-sunken)',
                  borderRadius: 'var(--radius-chip)',
                  padding: '1px 6px',
                }}
              >
                {tabCounts[tabStatus]}
              </span>
            </button>
          )
        })}
      </div>

      {/* リストの札の段(高さ 44)。絞るだけ(作る・変える・消すは「リスト」の画面)。リストが 0 個でも出す。トーストはこの段の下端 + 9px。 */}
      {listsOpen && (
        <div style={{ position: 'relative', flex: 'none' }}>
          <ListChips
            variant="saved"
            lists={lists}
            selectedId={activeListId}
            onSelect={selectList}
          />
          {toast && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                marginTop: 9,
                zIndex: 16,
                display: 'flex',
                justifyContent: 'center',
                pointerEvents: 'none',
              }}
            >
              <div style={{ pointerEvents: 'auto' }}>
                {isSharedToastVariant(toast.variant) ? (
                  <SharedToast variant={toast.variant} visible={toastVisible} onDismiss={dismissToast} />
                ) : (
                  <MapToast variant={toast.variant} visible={toastVisible} onDismiss={dismissToast} />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 地図は一覧と一緒にスクロールしない。残りの高さは地図が取り、一覧の領域は固定する。
          中の絶対配置の箱(mapBoxRef)の下端を、シートが開いている間だけ縮める。 */}
      <div
        ref={mapOuterRef}
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div ref={mapBoxRef} style={{ position: 'absolute', inset: 0 }}>
          <SavedListMap
            rows={mapRows}
            status={status}
            selectedId={selectedId}
            onSelect={selectRow}
            onClear={clearSelection}
          />
        </div>
      </div>

      <div
        ref={listRef}
        style={{
          flex: 'none',
          position: 'relative',
          height: listRegionHeight(LIST_VISIBLE_ROWS),
          overflowY: 'auto',
          padding: '0 20px',
          ...(visibleRows.length === 0
            ? { display: 'flex', alignItems: 'center', justifyContent: 'center' }
            : null),
        }}
      >
        {visibleRows.length === 0 ? (
          <span
            style={{
              ...BODY,
              color: 'var(--fg-2)',
            }}
          >
            {statusRows.length === 0 ? t('empty') : lt('empty')}
            {/* 値は位置情報の知らせの再試行の文字のボタン(map/location-permission-banner.tsx)と同じ。 */}
            {importOpen && (
              <Link
                href="/import"
                prefetch={false}
                data-testid="saved-import-entry"
                style={{
                  ...META,
                  display: 'block',
                  width: 'fit-content',
                  margin: '8px auto 0',
                  color: 'var(--accent)',
                  textDecoration: 'underline',
                  textUnderlineOffset: 3,
                }}
              >
                {importT('title')}
              </Link>
            )}
          </span>
        ) : (
          <>
            {visibleRows.map((row, index) => (
              <SavedRow
                key={row.id}
                id={row.id}
                number={index + 1}
                selected={row.id === selectedId}
                googlePlaceId={row.googlePlaceId}
                display={shownDisplays.get(row.googlePlaceId)}
                failed={mapsFailed || failed.has(row.googlePlaceId)}
                onVisible={handleRowVisible}
                mark={pinMarkFor(row.listIds, lists, activeListId, listMode)}
                showIconSlot={listsOpen && lists.length > 0}
                selecting={selectingNow}
                checked={checkedIds.includes(row.id)}
                onToggle={() => {
                  // 上限(100 件)まで選んだ後に、まだ選んでいない行を押した時は、選びを変えず知らせを出す。
                  if (selectionLimitHit(checkedIds, row.id)) {
                    showToast('bulk-limit')
                    return
                  }
                  setCheckedIds((current) => toggleSelection(current, row.id))
                }}
              />
            ))}
            <GoogleAttribution />
          </>
        )}
      </div>

      {listsOpen && pickActive && pickMode !== null && (
        <PickBar mode={pickMode} checkedCount={checkedIds.length} busy={busy} onPress={() => void pressPickBar()} />
      )}
      {listsOpen && selecting && (
        <BulkBar
          rows={bulkBarRows(activeListId)}
          selectedCount={checkedIds.length}
          busy={busy}
          onAdd={() => setBulkSheet('add')}
          onRemove={() => {
            if (activeListId !== null) void applyBulk('remove', activeListId, checkedIds)
          }}
          onStatus={() => setStatusSheetOpen(true)}
          onDelete={() => setDeleteConfirmOpen(true)}
          onShare={sharedLists.open ? startSharedCreate : undefined}
        />
      )}

      {/* リストのシート(一括)・状態を選ぶ段と、名前とアイコンのシート・一括の削除の確認。スクリム 20 / シート 21、名前とアイコン・削除の確認は 30 / 31(上に重なる)。 */}
      <div ref={sheetWrapperRef} style={{ display: 'contents' }}>
        {listsOpen && bulkSheet !== null && (
          <ListSheet
            zBase={20}
            mode="apply"
            title={lt('pickAddTitle')}
            lists={listsForBulkAdd(lists, activeListId)}
            onApply={(list) => void applyBulk('add', list.id, checkedIds)}
            onNew={() => setNewListOpen(true)}
            sharedLists={sharedLists.open ? sharedLists.lists : []}
            onApplyShared={(list) => void applySharedAdd(list)}
            onClosed={() => setBulkSheet(null)}
          />
        )}
        {listsOpen && statusSheetOpen && (
          <StatusPickSheet
            zBase={20}
            current={status}
            onPick={(to) => void changeStatus(to)}
            onClosed={() => setStatusSheetOpen(false)}
          />
        )}
        {listsOpen && newListOpen && (
          <ListEditorSheet
            zBase={30}
            onCreated={(created) => {
              // 作ったリストに、選んだ店をそのまま入れる。入れるリストの段も閉じる。
              setBulkSheet(null)
              void applyBulk('add', created.id, checkedIds)
            }}
            onClosed={() => setNewListOpen(false)}
          />
        )}
        {listsOpen && sharedLists.open && sharedSheet !== null && (
          <CreateSharedSheet
            key={sharedSheet.key}
            zBase={20}
            items={sharedSheet.items}
            initial={sharedSheet.fields}
            displays={shownDisplays}
            failedIds={failed}
            ensureName={handleRowVisible}
            consentNotice={consentNotice}
            addRows={
              sharedLists.searchOpen
                ? { onPickSaved: pickSavedFromSheet, onSearch: () => setSearching(true) }
                : undefined
            }
            onClosed={finishSharedCreate}
          />
        )}
        {listsOpen && sharedLists.open && sharedSheet !== null && searching && (
          <SearchPlaceSheet
            zBase={30}
            onSelect={addSearchedPlace}
            onError={() => showToast('shared-error')}
            onClosed={() => setSearching(false)}
          />
        )}
        {listsOpen && deleteConfirmOpen && (
          <BulkDeleteDialog
            zBase={30}
            count={checkedIds.length}
            pending={busy}
            onCancel={() => setDeleteConfirmOpen(false)}
            onConfirm={() => void deleteChecked()}
          />
        )}
      </div>
    </FullViewportShell>
  )
}

type SavedRowProps = {
  id: string
  /** そのタブの並び(保存日の新しい順)の 1 始まりの番号。 */
  number: number
  selected: boolean
  googlePlaceId: string
  display: PlaceDisplay | undefined
  failed: boolean
  onVisible: ((googlePlaceId: string) => void) | null
  /** 行の左の絵(リストのアイコン・色のモードでは色の丸)。絞っている時はそのリストの絵。 */
  mark: PinMark
  /** リストを 1 つでも持つ人だけ、絵の枠(幅 16)を取る。持たない人の行は今のまま。 */
  showIconSlot: boolean
  /** 「選ぶ」の間。行を押すとチェックが付く(店舗詳細へは行かない)。 */
  selecting: boolean
  checked: boolean
  onToggle: () => void
}

/**
 * 1 行(design D-3)。**タップで詳細(④)へ直接遷移する**(WP-10・spec §6.3)。
 * `prefetch={false}` —— 一覧の可視行は既に個別に課金取得しており、先読みで RSC prefetch を
 * 足すと、見ていない行まで詳細ルートの取得を誘発しうる(F6)。
 *
 * 行高 70px は**取得中・解決・失敗のどの状態でも一致する**既定を崩さない —— `display:block` の
 * リンクで包むだけで、内側の padding / border / 行構造は変えない(`white-space:nowrap` も
 * `text-overflow:ellipsis` も足さない)。
 *
 * 画面に見えた行だけを取りに行く(ユーザー裁定 2026-08-12。店名を自分で持つ行は取らない)。**先読みしない** ——
 * `rootMargin` を足すと、見ていない行まで課金する。
 */
function SavedRow({
  id,
  number,
  selected,
  googlePlaceId,
  display,
  failed,
  onVisible,
  mark,
  showIconSlot,
  selecting,
  checked,
  onToggle,
}: SavedRowProps) {
  const t = useTranslations('web.savedList')
  const elementRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const element = elementRef.current
    if (element === null || onVisible === null) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      // 初回交差で監視を外す(1 行 1 回)。スクロールで往復しても再発火しない。
      observer.disconnect()
      onVisible(googlePlaceId)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [googlePlaceId, onVisible])

  return (
    <Link
      ref={elementRef}
      href={`/places/${id}`}
      prefetch={false}
      data-saved-row-id={id}
      role={selecting ? 'checkbox' : undefined}
      aria-checked={selecting ? checked : undefined}
      onClick={
        selecting
          ? (event) => {
              event.preventDefault()
              onToggle()
            }
          : undefined
      }
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        // 選んだ行は --bg-sunken の地(行の高さは 70px のまま・字の位置も動かさない)。
        ...(selected
          ? { background: 'var(--bg-sunken)', margin: '0 -20px', padding: `${ROW_PADDING_Y}px 20px` }
          : { padding: `${ROW_PADDING_Y}px 0` }),
        borderBottom: `${ROW_BORDER}px solid var(--border-subtle)`,
        color: 'inherit',
        textDecoration: 'none',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          ...NUM,
          flex: 'none',
          width: 24,
          height: 24,
          borderRadius: 'var(--radius-chip)',
          // 選んだ行は地が --bg-sunken になるので、札は地の色(--bg)にして円を見せる。
          background: selected ? 'var(--bg)' : 'var(--bg-sunken)',
          fontSize: 12,
          lineHeight: '24px',
          textAlign: 'center',
          color: 'var(--fg-1)',
        }}
      >
        {number}
      </span>
      {showIconSlot && (
        <span
          aria-hidden="true"
          style={{
            flex: 'none',
            width: 16,
            fontSize: 16,
            lineHeight: '24px',
            textAlign: 'center',
            ...(mark.kind === 'mono' ? { display: 'flex', alignItems: 'center', justifyContent: 'center', height: 24 } : null),
          }}
        >
          {mark.kind === 'icon' && mark.icon}
          {mark.kind === 'mono' && <ColorDot color={mark.color} size={10} />}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        {display === undefined && !failed ? (
          <>
            <div
              style={{
                height: NAME_SLOT_HEIGHT,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <div className="saved-skeleton-bar" style={{ width: '58%', height: '10px' }} />
            </div>
            <div
              style={{
                height: ADDRESS_SLOT_HEIGHT,
                marginTop: ADDRESS_GAP,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <div className="saved-skeleton-bar" style={{ width: '42%', height: '8px' }} />
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                minHeight: NAME_SLOT_HEIGHT,
                ...BODY,
                lineHeight: `${NAME_SLOT_HEIGHT}px`,
                color: 'var(--fg-1)',
              }}
            >
              {display === undefined ? t('detailsUnavailable') : display.displayName}
            </div>
            <div
              style={{
                minHeight: ADDRESS_SLOT_HEIGHT,
                marginTop: ADDRESS_GAP,
                ...META,
                lineHeight: `${ADDRESS_SLOT_HEIGHT}px`,
                color: 'var(--fg-2)',
              }}
            >
              {display?.formattedAddress}
            </div>
          </>
        )}
      </div>
      {selecting && (
        <input
          type="checkbox"
          checked={checked}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          style={{ flex: 'none', width: 20, height: 20, accentColor: 'var(--fg-1)', pointerEvents: 'none' }}
        />
      )}
    </Link>
  )
}
