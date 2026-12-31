'use client'

import { APIProvider } from '@vis.gl/react-google-maps'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import {
  Component,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import {
  MEMO_SWITCH,
  consentResult,
  countOpened,
  dropGone,
  escapeCloses,
  findSavedRow,
  frontView,
  goneFrom,
  isCovered,
  isPicked,
  isTempCountFull,
  canPickRow,
  keepAfterDelete,
  keepAfterSave,
  keepAfterSend,
  keepBelow,
  layersOverViews,
  newTempDraft,
  selectionAfterDelete,
  showsSaved,
  switchStart,
  syncTempDraft,
  tabChange,
  tempPickButton,
  togglePick,
  addTempItem,
  topLayer,
  viewAfterClose,
  viewState,
  type MemoDraft,
  type MemoHistory,
  type MemoLayer,
  type MemoLayerInput,
  type MemoList,
  type MemoPosition,
  type MemoRow,
  type MemoSwitchPlace,
  type MemoView,
  type MemoWriteAt,
  type TempDraftItem,
} from '@harema/shared/memo'
import { createMemoShopKeep } from '@harema/shared/memo-shop'
import { clientEnv } from '@/env/client'
import { asLines } from '@/i18n/lines'
import { subscribeActionsDone } from '@/lib/action-hold'
import { HOME_PATH } from '@/lib/home-path'
import { takeHomeResume } from '@/lib/home-resume'
import { installModalTiming } from '@/lib/install-prompt'
import { LIST_PARAM, parseListParam } from '@/lib/lists/list-filter-url'
import { resolveSelectedList } from '@/lib/lists/list-selection'
import { TEMP_SEND } from '@/lib/shared-lists/draft-flow'
import { hasPendingSharedListReturn } from '@/lib/shared-lists/pending-return'
import type { TempListsState } from '@/lib/shared-lists/share-deps'
import type { TempListSummary } from '@/lib/shared-lists/summary'
import { DisplaySettingsDialog } from '../account/display-settings-dialog'
import type { AccountSnapshot } from '../account/drawer'
import { UsernameDialog } from '../account/username-dialog'
import { WithdrawDialog } from '../account/withdraw-dialog'
import { FullViewportShell } from '../full-viewport-shell'
import { ConsentNoticeDialog, type ConsentNoticeContent } from '../map/consent-notice-dialog'
import { HomeScreenDialog } from '../map/home-screen-dialog'
import { useInstallPrompt } from '../map/use-install-prompt'
import { useReducedMotion } from '../map/use-reduced-motion'
import { memoFontClass } from './fonts'
import { MemoListView } from './list/memo-list'
import { MemoMapView } from './map/memo-map'
import { MemoAppContext, type MemoNoteInput } from './memo-context'
import {
  HOURS_PARAM,
  fromHistoryState,
  fromSearch,
  hasUnsent,
  isAtHours,
  isLeavingMemo,
  leaveHours,
  resetHistory,
  restoreHours,
  setRereading,
  startLeaving,
  stepsBack,
  subscribePop,
  toHistoryState,
  toSearch,
  writeHistory,
} from './memo-history'
import { MemoKeepContext, dropKeep, putKeep, readKeep, type MemoListKeep, type MemoMapKeep } from './memo-keep'
import { MemoListEditor } from './settings/memo-list-editor'
import { MemoSettings, type SettingsDialog } from './settings/memo-settings'
import { MemoShopView } from './shop/memo-shop'
import { sendLink, type SendLinkResult } from './temp/send-link'
import { TempLists } from './temp/temp-lists'
import { TempOpen } from './temp/temp-open'
import { sentNote, useTempNotes } from './temp/temp-parts'
import { TempPickHead, type TempPick } from './temp/temp-pick'
import { TempSend } from './temp/temp-send'
import { TempWrite } from './temp/temp-write'
import { TempContext, addToTemp, createTempStore, placesOf, useTempState, type TempState } from './temp/use-temp-draft'
import { MemoBar } from './ui/memo-bar'
import { MemoNote } from './ui/memo-note'
import { ShopNamesProvider } from './ui/shop-names'
import { MemoWideContext, useMemoForm, type MemoWide, type WideMap } from './use-memo-wide'
import { wideState } from './wide-model'
import { MemoDraftView } from './write/memo-draft'
import { MemoWrite } from './write/memo-write'
import './memo.css'

export type MemoAppProps = {
  /** 保存した店(新しい順)。 */
  rows: readonly MemoRow[]
  lists: readonly MemoList[]
  /** リストを開いてよい人か(閉じている人の `lists` は空)。 */
  listsOpen: boolean
  /** 「設定」のユーザー名変更と退会の窓に渡す。 */
  account: AccountSnapshot
  /** 本人の `sub`。履歴に残す下書きと、「設定」から進む時の控えの、持ち主を照らすためだけに使う。 */
  userId: string
  /** 店の名前の保存・店のデータの検索・現在地の並べ替えを動かしてよい人か(今度の改定に同意した人)。 */
  open: boolean
  /** 改定のお知らせの中身(お知らせが要る人だけ)。 */
  consentNotice: ConsentNoticeContent | null
  /** 「設定」に言語の行を出すか(cookie を書ける日時の後)。 */
  languageSwitch: boolean
  /** 「設定」に取り込みの行を出すか。 */
  importOpen: boolean
  /** 一時リストの要約と門。`open` が偽の人には、入口(下の帯・長押し・設定の行)を出さない。 */
  temp: TempListsState
}

/** 捨てられた読み直しを始め直す数の上限。 */
const REREAD_RETRIES = 3

/**
 * メモのアプリの外枠。一覧・地図・店の画面・書く所を 1 つの頁の中で重ね、戻った時に、押す前の表示(送った所・タブ・絞り込み・地図の位置)が残るようにする。
 * 持つ物は、どの画面を出すか(履歴と URL)・下の帯・知らせ・同意のお知らせ・読み直し・替わる動き。画面の中身は各フォルダが持つ。
 * 重なりと前後の決まりは `@harema/shared/memo` の `layers.ts`(iPhone と同じ物)。
 */
export function MemoApp(props: MemoAppProps) {
  // 地図の SDK の言語は表示言語に合わせる。region は国の書式と順位の指定なので JP のまま(今の地図と同じ)。
  const locale = useLocale()
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language={locale} region="JP">
      <ShopNamesProvider>
        {/* 頁を開いたまま本人が替わったら、前の人の重なり・書いた字・絞りを残さないよう、中身を作り直す。 */}
        <MemoScreens key={props.userId} {...props} />
      </ShopNamesProvider>
    </APIProvider>
  )
}

/** 一時リストの重なりを残すかを決める物。 */
const goneState = ({ summaries, draft }: TempState) => ({ lists: summaries.lists, draft })

/**
 * URL の `shop`・`temp` から始める重なり。自分の行に無い店(前の人の店・消した店)・無い一時リスト・下書きの無い「送る前の確かめ」は重ねない。
 * 空の時も毎回新しい物を返す(同じ物だと、履歴を書き直す effect が走らず、`?shop=` と前の人の `history.state` が残る)。
 */
function searchHistory({ shopId, temp }: Omit<ReturnType<typeof fromSearch>, 'view'>, rows: readonly MemoRow[], state: TempState): MemoHistory {
  if (shopId !== null && rows.some((row) => row.id === shopId)) {
    return { layers: [{ kind: 'shop', key: 0, id: shopId }], depth: 0 }
  }
  if (temp === TEMP_SEND && state.draft?.into === null) {
    // 共有から来た時も、「戻る」で「店を選択」へ移る(印と書いた物は残る)。
    return { layers: [{ kind: 'tempPick', key: 0, into: null, from: 'list' }, { kind: 'tempSend', key: 1 }], depth: 0 }
  }
  if (temp !== null && state.summaries.lists.some(({ id }) => id === temp)) {
    return { layers: [{ kind: 'temp', key: 0, id: temp }], depth: 0 }
  }
  return { layers: [], depth: 0 }
}

/**
 * 履歴から戻した重なり。もう無い物を落とす。一時リストを送れた後、画面を替える前に読み直されていた時は(下書きに `sentId` が在る)、送る前の画面を開いた所に替える
 * (同じ物をもう 1 個作らせない)。
 */
function restoredHistory(saved: MemoHistory, rows: readonly MemoRow[], lists: readonly MemoList[], state: TempState): MemoHistory {
  const sending = topLayer(saved.layers, 'tempSend')
  const sentId = state.draft?.sentId ?? null
  const keep = sending === undefined || sentId === null ? null : keepAfterSend(saved.layers, sending.key)
  const layers =
    keep === null || sending === undefined || sentId === null
      ? saved.layers
      : [...saved.layers.slice(0, keep), { kind: 'temp' as const, key: sending.key, id: sentId }]
  return dropGone({ layers, depth: saved.depth }, rows, lists, goneState(state))
}

/** 替わる直前に、去る方の画面から読む値。 */
type SwitchFrom = {
  readonly place: MemoSwitchPlace
  readonly tabsOpacity: number
  readonly mark: number
  /** タブの列を横に送った所。 */
  readonly scrollLeft: number
}

/** `root` の中での濃さ(書いている間のように、包む箱ごと消してあることもある)。 */
function shownOpacity(element: Element, root: Element): number {
  let opacity = 1
  for (let at: Element | null = element; at !== null && at !== root; at = at.parentElement) {
    opacity *= Number(getComputedStyle(at).opacity)
  }
  return opacity
}

function readSwitch(view: HTMLElement): SwitchFrom | null {
  const tabs = view.querySelector('.memo-tabs')
  if (tabs === null) return null
  const controls = view.querySelector('.memo-enter-controls')
  const mark = view.querySelector('.memo-tabs-mark')
  return {
    place: {
      tabs: Number.parseFloat(getComputedStyle(tabs).paddingTop),
      controls: controls === null ? null : controls.getBoundingClientRect().top,
      controlsOpacity: controls === null ? 1 : shownOpacity(controls, view),
    },
    tabsOpacity: shownOpacity(tabs, view),
    mark: mark === null ? 0 : Number(getComputedStyle(mark).opacity),
    scrollLeft: view.querySelector('.memo-tabs-row')?.scrollLeft ?? 0,
  }
}

type MemoSwitchProps = {
  front: MemoView
  views: Readonly<Record<MemoView, RefObject<HTMLDivElement | null>>>
  /** 「動きを減らす」。 */
  still: boolean
  /** 一覧と地図が並ぶ広い画面か。並んでいる間は替わらないので、動かさない。 */
  wide: boolean
  children: ReactNode
}

/**
 * 一覧と地図が替わる動きの始めを決める(動かすのは memo.css)。タブと見出しの行は、去る画面での位置と濃さから動く。
 * DOM が替わる前の値が要るので、class の `getSnapshotBeforeUpdate` で読む(hook には無い)。
 */
class MemoSwitch extends Component<MemoSwitchProps> {
  private timer: number | undefined

  override getSnapshotBeforeUpdate(prev: MemoSwitchProps): SwitchFrom | null {
    if (prev.front === this.props.front || prev.wide || this.props.wide) return null
    const leaving = this.props.views[prev.front].current
    return leaving === null ? null : readSwitch(leaving)
  }

  override componentDidUpdate(prev: MemoSwitchProps, _state: unknown, from: SwitchFrom | null) {
    const { front, views, still, wide } = this.props
    if (prev.front === front || prev.wide || wide) return
    // 途中で替わったら、前の動きを捨てる。
    this.stop()
    const entering = views[front].current
    if (from === null || entering === null) return
    const row = entering.querySelector('.memo-tabs-row')
    if (row !== null) row.scrollLeft = from.scrollLeft
    if (still) return
    // 外した印を描き直させてから、置く先の位置を読む(同じ印を付け直しただけでは、動きが初めから流れない)。
    void entering.offsetWidth
    const to = readSwitch(entering)
    if (to === null) return
    const start = switchStart(from.place, to.place)
    const values = {
      '--memo-from-rows': `${front === 'map' ? -MEMO_SWITCH.rowsY : MEMO_SWITCH.rowsY}px`,
      '--memo-from-tabs': `${to.place.tabs + start.tabsY}px`,
      '--memo-from-tabs-opacity': String(from.tabsOpacity),
      '--memo-from-mark': String(from.mark),
      '--memo-from-controls': `${start.controlsY}px`,
      '--memo-from-controls-opacity': String(start.controlsOpacity),
    }
    for (const [name, value] of Object.entries(values)) entering.style.setProperty(name, value)
    entering.setAttribute('data-enter', '')
    if (prev.front === 'map') views.map.current?.setAttribute('data-leave', '')
    this.timer = window.setTimeout(() => this.stop(), MEMO_SWITCH.rowsMs + 50)
  }

  override componentWillUnmount() {
    window.clearTimeout(this.timer)
  }

  private stop() {
    window.clearTimeout(this.timer)
    for (const view of Object.values(this.props.views)) {
      view.current?.removeAttribute('data-enter')
      view.current?.removeAttribute('data-leave')
    }
  }

  override render() {
    return this.props.children
  }
}

/** 焦点を返せる物なら移す(消えた物・押せない所に在る物なら偽)。 */
function focusOn(element: Element | null | undefined): boolean {
  if (!(element instanceof HTMLElement) || !element.isConnected || element.closest('[inert]') !== null) return false
  element.focus({ preventScroll: true })
  return document.activeElement === element
}

/** 重なる画面の包み。焦点を受け、一番上でない間と、`held`(上に窓が出ている間か、往復の間)は押せない。`layer` は、焦点を移す時に探す番号。 */
function MemoOver({
  layer,
  top,
  held = false,
  children,
}: {
  layer: MemoLayer
  top: boolean
  held?: boolean
  children: ReactNode
}) {
  return (
    <div data-layer={layer.key} tabIndex={-1} inert={!top || held} className="outline-none">
      {children}
    </div>
  )
}

function MemoScreens({
  rows,
  lists,
  listsOpen,
  account,
  userId,
  open,
  consentNotice,
  languageSwitch,
  importOpen,
  temp,
}: MemoAppProps) {
  const common = useTranslations('web.common')
  const [failedBody = '', failedTail = ''] = asLines(common.raw('errorTryLater'))
  const router = useRouter()
  const searchParams = useSearchParams()
  const [initial] = useState(() => fromSearch(new URLSearchParams(searchParams.toString())))
  /** 「設定」から進んだ画面から戻った時の控え。サーバの描画には無い。 */
  const [returned] = useState(() =>
    typeof window === 'undefined' ? null : readKeep(userId, fromHistoryState(window.history.state, userId)),
  )
  useEffect(() => dropKeep(), [])
  const [view, setView] = useState<MemoView>(initial.view)
  // 地図は 1 度前に出してから作る(一覧だけを見る人の分の、地図の読み込みの料金をかけない)。作った後は外さない。
  const [mapSeen, setMapSeen] = useState(initial.view === 'map')
  const form = useMemoForm()
  const wide = form !== 'phone'
  if (wide && !mapSeen) setMapSeen(true)
  const [opened, setOpened] = useState({ list: 0, map: 0 })
  const [selectedListId, setSelectedListId] = useState<string | null>(() => parseListParam(searchParams.get(LIST_PARAM)))
  const listId = resolveSelectedList(selectedListId, lists)
  const [genres, setGenres] = useState<readonly string[]>(returned?.keep.genres ?? [])
  const [freshId, setFreshId] = useState<string | null>(null)

  // ── 一時リスト ──
  const [tempStore] = useState(() => createTempStore(userId, temp.lists))
  const tempState = useTempState(tempStore)

  // ── 重なりと履歴 ──
  const [stack, setStack] = useState<MemoHistory>(() =>
    returned === null
      ? searchHistory(initial, rows, tempStore.getServer())
      : restoredHistory(returned.history, rows, lists, tempStore.get()),
  )
  const stackRef = useRef(stack)
  const rowsRef = useRef(rows)
  const listsRef = useRef(lists)
  /** 履歴を戻し終えた後にする事(読み直しは、戻る前に走らせると別の履歴の項目を書き換える)。 */
  const afterPopRef = useRef<(() => void) | null>(null)
  /** 戻している途中に外から押された、次に開く物(後の物だけを残す)と、その時に焦点の在った物。広い画面だけ。 */
  const nextRef = useRef<{ readonly layer: MemoLayerInput; readonly opener: Element | null } | null>(null)
  const restoredRef = useRef(false)
  const [refreshing, startRefresh] = useTransition()
  /** Server Action が全部終わるたびに増える。 */
  const [actionsDone, countDone] = useReducer((count: number) => count + 1, 0)
  useEffect(() => subscribeActionsDone(countDone), [])
  const apply = useCallback((next: MemoHistory) => {
    // 「店を選択」が閉じたら、入る前に前に出ていた方へ戻す(ブラウザの「戻る」でも)。
    const before = stackRef.current.layers
    const keep = before.findIndex((layer) => layer.kind === 'tempPick' && !next.layers.some(({ key }) => key === layer.key))
    if (keep !== -1) setView((now) => viewAfterClose(before, keep, now))
    stackRef.current = next
    setStack(next)
  }, [])

  // ログイン・登録を挟んだ続き(一時リストの見る画面・共有の保存)へ移る。開いた時に 1 回だけ読む(StrictMode の 2 回目で読み直さない)。
  // 改定のお知らせが要る人を一時リストの見る画面へ戻すのは、同意した後にする(同意しないまま戻ると、まとめて保存できない)。
  const resumeRef = useRef<'unread' | 'stay' | 'leaving'>('unread')
  const [resumeAgreed, setResumeAgreed] = useState(false)
  const resumeWaits = consentNotice !== null && !resumeAgreed
  useEffect(() => {
    if (resumeRef.current !== 'unread') return
    if (resumeWaits && hasPendingSharedListReturn()) return
    const path = takeHomeResume()
    resumeRef.current = path === null ? 'stay' : 'leaving'
    if (path === null) return
    startLeaving()
    router.replace(path)
  }, [router, resumeWaits])

  // 今の状態を URL と履歴の項目に写す(履歴は積まない)。最初の 1 回は、読み直しで残っていた重なりを先に戻す。
  // 0ms 遅らせる理由は map-screen.tsx の絞りの写しと同じ(Next.js が replaceState を包むのを待つ)。
  useEffect(() => {
    const id = window.setTimeout(() => {
      // 続きへ移る途中に履歴を書くと、Next.js はその移動を捨てる。
      if (resumeRef.current === 'leaving') return
      if (!restoredRef.current) {
        restoredRef.current = true
        const saved = fromHistoryState(window.history.state, userId)
        if (saved !== null && saved.layers.length > 0) {
          apply(restoredHistory(saved, rowsRef.current, listsRef.current, tempStore.get()))
          return
        }
        // 下書きはサーバに無いので、描いた後に重ねる。
        if (initial.temp === TEMP_SEND && stackRef.current.layers.length === 0) {
          const next = searchHistory(initial, rowsRef.current, tempStore.get())
          if (next.layers.length > 0) {
            apply(next)
            return
          }
        }
        // 進んだ先の画面の「戻る」で来た。下の画面の項目も作り、ブラウザの「戻る」1 回で「設定」だけが閉じるようにする。
        const { layers } = stackRef.current
        if (returned !== null && layers.length > 0) {
          const next: MemoHistory = { layers, depth: layers.length }
          const url = HOME_PATH + toSearch({ view, listId, layers })
          writeHistory('replace', toHistoryState({ layers: [], depth: 0 }, userId), url)
          writeHistory('push', toHistoryState(next, userId), url)
          apply(next)
          return
        }
      }
      // 設定からほかの頁へ進む途中も同じ。
      if (isLeavingMemo()) return
      // 戻している途中は、まだ前の項目に居る。戻し終えた後の popstate に任せる。
      if (afterPopRef.current !== null) return
      // 営業時間を開いている項目は、中身と URL を覚えてある物で書き直す(下の書き込みで、店の URL に替えない)。
      if (restoreHours()) return
      const hoursOpen = new URLSearchParams(window.location.search).has(HOURS_PARAM)
      const top = stack.layers.at(-1)?.kind
      // 開いていないのに営業時間の項目に居る時は、店の画面と保存の前の詳細が自分で離れる。
      if (hoursOpen && (top === 'shop' || top === 'draft')) return
      const url = HOME_PATH + toSearch({ view, listId, layers: stack.layers })
      const state = toHistoryState(stack, userId)
      // もう書いてあれば書かない。Next.js は replaceState を移動と見て、送っている途中の保存を捨てる。
      const same = JSON.stringify(fromHistoryState(window.history.state, userId)) === JSON.stringify(fromHistoryState(state, userId))
      // 読み直しと Server Action の間に Next.js へ渡さなかった動きが在れば、同じでも 1 回書いて渡す。
      if (same && window.location.pathname + window.location.search === url && !hasUnsent()) return
      writeHistory('replace', state, url)
    }, 0)
    return () => window.clearTimeout(id)
    // `rows`: 読み直し(router.refresh)は、Next.js が履歴の項目を自分の物だけに書き換えて `memo` を消すので、終わるたびに書き直す。
    // `refreshing`・`actionsDone`: 行が替わらずに終わった時も、渡さなかった動きを渡す。
  }, [view, listId, stack, rows, refreshing, actionsDone, apply, userId, returned, initial, tempStore])

  /** 重なりを開く前に焦点の在った物(`key` ごと。閉じた時に返す)。 */
  const openersRef = useRef(new Map<number, Element | null>())
  /** 新しい重なりの番号を決め、閉じた時に焦点を返す物を覚える。 */
  const newLayer = useCallback((layer: MemoLayerInput, opener: Element | null): MemoLayer => {
    // 同じ 1 ミリ秒に 2 つ開いても、番号が重ならないようにする。
    const key = Math.max(Date.now(), ...stackRef.current.layers.map((item) => item.key + 1))
    openersRef.current.set(key, opener)
    return { ...layer, key }
  }, [])
  const push = useCallback(
    (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {
      const current = stackRef.current
      const added = newLayer(layer, opener)
      const next: MemoHistory = { layers: [...current.layers, added], depth: current.depth + 1 }
      writeHistory('push', toHistoryState(next, userId), HOME_PATH + toSearch({ view, listId, layers: next.layers }))
      apply(next)
      return added.key
    },
    [apply, newLayer, view, listId, userId],
  )
  /** 重なりを `keep` 枚まで閉じる。積んだ履歴を戻し、戻し終えてから `after` を呼ぶ。 */
  const closeTo = useCallback(
    (keep: number, after: () => void = () => {}) => {
      const current = stackRef.current
      if (current.layers.length <= keep) {
        after()
        return
      }
      const kept = current.layers.slice(0, keep)
      const steps = stepsBack(current, keep)
      if (steps !== null) {
        afterPopRef.current = after
        apply({ layers: kept, depth: current.depth - steps })
        window.history.go(-steps)
        return
      }
      // URL で直に開いた店の画面。戻る先が無いので、今の項目を一覧に書き換える。
      apply({ layers: kept, depth: 0 })
      after()
    },
    [apply],
  )
  /** 開いている店を、もう一度押した回数(横の画面はそのままで、地図だけをその店へ戻す)。 */
  const [pressed, setPressed] = useState(0)
  /**
   * 一覧・地図・下の帯から開く。広い画面では横の画面の隣も押せるので、履歴を積まずに入れ替え、「戻る」1 回で横の画面の無い形に戻す。
   * 重なる画面の中から開く時は `push`。
   */
  const openFrom = useCallback(
    (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {
      if (form === 'phone') {
        push(layer, opener)
        return
      }
      if (afterPopRef.current !== null) {
        nextRef.current = { layer, opener }
        return
      }
      const current = stackRef.current
      const side = current.layers.at(-1)
      if (side === undefined || side.kind === 'write') {
        push(layer, opener)
        return
      }
      if (side.kind === 'settings' && layer.kind === 'settings') return
      if (side.kind === 'shop' && layer.kind === 'shop' && side.id === layer.id) {
        setPressed((count) => count + 1)
        return
      }
      if (isAtHours()) {
        // 営業時間の項目を書き換えると、下に前の店の項目が残る。1 つ戻し終えてから入れ替える。
        nextRef.current = { layer, opener }
        afterPopRef.current = () => {}
        leaveHours()
        return
      }
      if (current.layers.length > 1) {
        // 設定の中の一時リストのように、横の画面が重なっている時は、全部閉じてから開く。
        const goesBack = stepsBack(current, 0) !== null
        if (goesBack) nextRef.current = { layer, opener }
        closeTo(0)
        if (!goesBack) push(layer, opener)
        return
      }
      const next: MemoHistory = { layers: [...current.layers.slice(0, -1), newLayer(layer, opener)], depth: current.depth }
      writeHistory('replace', toHistoryState(next, userId), HOME_PATH + toSearch({ view, listId, layers: next.layers }))
      apply(next)
    },
    [form, push, newLayer, apply, closeTo, view, listId, userId],
  )
  const openLater = useEffectEvent(openFrom)

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      if (window.location.pathname !== HOME_PATH) {
        // 共有から来た確かめを、ブラウザの「戻る」でやめた(`depth` が 0 で、「店を選択」を通らない)。
        const { layers, depth } = stackRef.current
        if (depth === 0 && topLayer(layers, 'tempSend') !== undefined) tempStore.setDraft(null)
        return
      }
      const search = fromSearch(new URLSearchParams(window.location.search))
      const saved = fromHistoryState(event.state, userId)
      const state = tempStore.get()
      apply(
        saved === null
          ? searchHistory(search, rowsRef.current, state)
          : dropGone(saved, rowsRef.current, listsRef.current, goneState(state)),
      )
      const after = afterPopRef.current
      const next = nextRef.current
      afterPopRef.current = null
      nextRef.current = null
      if (after === null) return
      // Next.js の受け手はこの後に走る。先に読み直すと、戻る前の URL に書き換わる。
      window.setTimeout(() => {
        // 読み直し(`after`)より先に開く。後に開くと、Next.js に渡るのが、読み直しの終わった後になる。
        // すぐに描かせるのは、上の写す effect が、開く前の重なりで項目を書き直さないようにするため。
        if (next !== null) flushSync(() => openLater(next.layer, next.opener))
        after()
      }, 0)
    }
    return subscribePop(onPop)
  }, [apply, userId, tempStore])

  /** 消したリストの画面(`key`)。読み直すまで行が残るので、焦点を返すと、行と一緒に焦点が消える。 */
  const deletedListsRef = useRef(new Set<number>())
  const back = useCallback(() => closeTo(stackRef.current.layers.length - 1), [closeTo])

  // 読み直しで消えた店・リスト・一時リストの画面は、そこから上を閉じる。
  useEffect(() => {
    listsRef.current = lists
    const id = window.setTimeout(() => {
      // 戻している途中なら、戻し終えた後の popstate が落とす。
      if (afterPopRef.current !== null) return
      const keep = goneFrom(stackRef.current.layers, rows, lists, goneState(tempStore.get()))
      if (keep !== null) closeTo(keep)
    }, 0)
    return () => window.clearTimeout(id)
  }, [rows, lists, tempState, tempStore, closeTo])

  // 印は、保存から消えた店の分を落とす。
  useEffect(() => {
    const { draft } = tempStore.get()
    if (draft !== null) tempStore.setDraft(syncTempDraft(draft, rows))
  }, [rows, tempStore])
  // 「店を選択」から戻ったら(ブラウザの「戻る」でも)、下書きを捨てる。送る前の確かめから「店を選択」へ戻った時は残る。
  const makingRef = useRef(false)
  useEffect(() => {
    const making = stack.layers.some(
      ({ kind }) => kind === 'tempPick' || kind === 'tempSend' || kind === 'tempWrite',
    )
    const ended = makingRef.current && !making
    makingRef.current = making
    if (ended) tempStore.setDraft(null)
  }, [stack.layers, tempStore])

  const top = stack.layers.at(-1)
  // 「店を選択」の下に在る重なりは出さない。
  const over = layersOverViews(stack.layers)
  const writing = topLayer(over, 'write')
  const draft = topLayer(over, 'draft')
  const shopLayer = topLayer(over, 'shop')
  const shopRow = shopLayer === undefined ? undefined : rows.find((row) => row.id === shopLayer.id)
  const settings = topLayer(over, 'settings')
  const listLayer = topLayer(over, 'list')
  const temps = topLayer(over, 'temps')
  const tempLayer = topLayer(over, 'temp')
  const tempList = tempLayer === undefined ? undefined : tempState.summaries.lists.find(({ id }) => id === tempLayer.id)
  const tempSend = topLayer(over, 'tempSend')
  const tempWrite = topLayer(over, 'tempWrite')
  const tempPick = topLayer(stack.layers, 'tempPick')
  const editedList = listLayer === undefined || listLayer.id === null ? null : lists.find((list) => list.id === listLayer.id)
  // 広い画面では、一覧がいつも見えている。
  const front = wide ? 'list' : frontView(view, stack.layers)
  // 上に別の画面が重なっている間は、裏に残した画面を押せなくする(Tab で裏へ回らない)。
  const covered = isCovered(stack.layers)
  const listState = viewState('list', view, stack.layers)
  const mapState = viewState('map', view, stack.layers)
  const listViewRef = useRef<HTMLDivElement>(null)
  const mapViewRef = useRef<HTMLDivElement>(null)
  const views = useMemo(() => ({ list: listViewRef, map: mapViewRef }), [])

  // ── 広い画面 ──
  const wideMapRef = useRef<WideMap | null>(null)
  const registerWideMap = useCallback((map: WideMap | null) => {
    wideMapRef.current = map
  }, [])
  /** 「徒歩圏内だけ」の中心。今いる所なので、React の状態だけに置く(URL・履歴・保存・送信に入れない)。 */
  const [walkFrom, setWalkFrom] = useState<MemoPosition | null>(null)
  const [locating, setLocating] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const wideShopId = wide ? (shopRow?.id ?? null) : null
  const wideValue = useMemo<MemoWide>(
    () => ({
      form,
      shopId: wideShopId,
      side: wide && covered,
      pressed,
      walkFrom: wide ? walkFrom : null,
      mapRef: wideMapRef,
      registerMap: registerWideMap,
      onWalk: setWalkFrom,
      onLocating: setLocating,
      onConfirming: setConfirming,
    }),
    [form, wide, wideShopId, covered, pressed, walkFrom, registerWideMap],
  )

  // ── 知らせ ──
  const [note, setNote] = useState<MemoNoteInput | null>(null)
  const showNote = useCallback((input: MemoNoteInput) => setNote({ ...input }), [])
  const endNote = useCallback(() => setNote(null), [])

  // この外枠が外れた後(本人が替わって作り直された・ほかの頁へ移った)に、保存・削除の答えが遅れて届くことがある。
  // その時に履歴を戻すと、新しい人や移った先の頁の履歴を戻してしまうので、外れた印を持つ。
  const goneRef = useRef(false)
  useLayoutEffect(() => {
    goneRef.current = false
    return () => {
      goneRef.current = true
      resetHistory()
    }
  }, [])

  // ── 読み直しと同意 ──
  /** 終わりを待っている読み直し(始めた時の行と、始め直した数)。 */
  const rereadRef = useRef<{ readonly rows: readonly MemoRow[]; readonly retries: number } | null>(null)
  /** 読み直しの途中に、もう一度頼まれたか。重ねて始めると、Next.js は答えが合わないと見て頁ごと読み込み直す(書きかけと知らせが消える)。 */
  const rereadAgainRef = useRef(false)
  /** 頁を読み直す。届いた一時リストの要約が、始めた後に変えた物より古くないかを、始めた数で照らす。 */
  const reread = useCallback(() => {
    tempStore.startRead()
    startRefresh(() => router.refresh())
  }, [router, tempStore])
  const refresh = useCallback(() => {
    // 外れた後は、終わりを待つ所が無い(印を立てると、下ろす人が居ない)。
    if (goneRef.current) {
      router.refresh()
      return
    }
    if (rereadRef.current !== null) {
      rereadAgainRef.current = true
      return
    }
    rereadRef.current = { rows: rowsRef.current, retries: 0 }
    setRereading(true)
    reread()
  }, [router, reread])
  // 読み直しが返る前に履歴が動くと、Next.js はそれを捨てることがある(店を直してすぐ戻ると、直す前の行が残る)。
  // 終わったのに行が替わっていなければ始め直す。通信が無い時に続けないよう、数を限る。
  useEffect(() => {
    rowsRef.current = rows
    const now = rereadRef.current
    if (refreshing || now === null) return
    if (rereadAgainRef.current) {
      rereadAgainRef.current = false
      rereadRef.current = { rows, retries: 0 }
      reread()
      return
    }
    if (now.rows !== rows || now.retries >= REREAD_RETRIES) {
      rereadRef.current = null
      setRereading(false)
      return
    }
    rereadRef.current = { rows, retries: now.retries + 1 }
    reread()
  }, [refreshing, rows, reread])
  // 頁が読んだ一時リストを受ける。読めなかった時(`open` が偽)は、手元の物を消さない。
  const readTempRef = useRef(temp)
  useEffect(() => {
    if (readTempRef.current === temp) return
    readTempRef.current = temp
    if (temp.open) tempStore.receive(temp.lists)
  }, [temp, tempStore])
  const [consentOpen, setConsentOpen] = useState(consentNotice !== null)
  // 読み直しでお知らせが null → 有に変わった時だけ開き直す(map-screen.tsx と同じ形)。
  const hasConsentNotice = consentNotice !== null
  const [prevHasConsentNotice, setPrevHasConsentNotice] = useState(hasConsentNotice)
  if (hasConsentNotice !== prevHasConsentNotice) {
    setPrevHasConsentNotice(hasConsentNotice)
    if (hasConsentNotice) setConsentOpen(true)
  }
  const consentWaitersRef = useRef<((agreed: boolean) => void)[]>([])
  const settleConsent = useCallback((agreed: boolean) => {
    const waiters = consentWaitersRef.current
    consentWaitersRef.current = []
    for (const resolve of waiters) resolve(agreed)
  }, [])
  const [consentAsked, setConsentAsked] = useState(false)
  /** 同意した後、読み直した行が届くまで真(同意すると必ず読み直す)。その間に別の店から聞かれても、お知らせをもう一度出さない。 */
  const agreedRef = useRef(false)
  useEffect(() => {
    agreedRef.current = false
  }, [rows])
  const ensureConsent = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        if (agreedRef.current) {
          resolve(true)
          return
        }
        consentWaitersRef.current.push(resolve)
        setConsentAsked(true)
        if (consentNotice === null) refresh()
        else setConsentOpen(true)
      }),
    [consentNotice, refresh],
  )
  // 読み直しても出すお知らせが無い時は、待たせずに返す(別のタブで同意を済ませていたら、読み直した `open` が真になっている)。
  useEffect(() => {
    if (!consentAsked || refreshing || rereadRef.current !== null || consentNotice !== null) return
    const id = window.setTimeout(() => {
      setConsentAsked(false)
      const { agreed, failed } = consentResult('not_due', open)
      settleConsent(agreed)
      if (failed) showNote({ tone: 'error', body: failedBody, tail: failedTail })
    }, 0)
    return () => window.clearTimeout(id)
  }, [consentAsked, refreshing, consentNotice, open, settleConsent, showNote, failedBody, failedTail])
  const onAgreed = useCallback(() => {
    agreedRef.current = true
    setConsentOpen(false)
    setConsentAsked(false)
    settleConsent(true)
    setResumeAgreed(true)
    refresh()
  }, [settleConsent, refresh])

  // ── リストの画面 ──
  /** 作れた時に 1 回呼ぶ物(`key` ごと)。頁を読み直すと消え、その時は作るだけになる。 */
  const createdRef = useRef(new Map<number, (list: MemoList) => void>())
  const editList = useCallback(
    (list: MemoList | null, onCreated?: (list: MemoList) => void) => {
      const key = push({ kind: 'list', id: list?.id ?? null })
      if (onCreated !== undefined) createdRef.current.set(key, onCreated)
    },
    [push],
  )

  /** 店の画面の、直しかけの値の預かり(店ごと)。頁を読み直すと消える。 */
  const [shopKeep] = useState(() => createMemoShopKeep())
  const appValue = useMemo(
    () => ({ open, listsOpen, note: showNote, ensureConsent, refresh, shopKeep, editList }),
    [open, listsOpen, showNote, ensureConsent, refresh, shopKeep, editList],
  )

  // ── 操作 ──
  const changeView = useCallback(
    (next: MemoView) => {
      setOpened((current) => countOpened(current, view, next))
      setView(next)
      if (next === 'map') setMapSeen(true)
    },
    [view],
  )
  /** タブが替わった。隠れた方の画面からは受けない。書いている間の払いは、書く行を閉じて一覧に残る。 */
  const changeList = useCallback(
    (from: MemoView, next: string | null) => {
      // 広い画面では両方が見えているので、どちらからも受ける。
      const change = tabChange(from, wide ? from : view, stack.layers)
      if (change === null) return
      setSelectedListId(next)
      if (change.keep === null) return
      if (!wide) setView(change.view)
      closeTo(change.keep)
    },
    [wide, view, stack.layers, closeTo],
  )
  const changeListOnList = useCallback((next: string | null) => changeList('list', next), [changeList])
  const changeListOnMap = useCallback((next: string | null) => changeList('map', next), [changeList])
  /** ジャンルの絞りも、隠れた方の画面からは受けない。 */
  const changeGenresOnList = useCallback(
    (next: readonly string[]) => {
      if (front === 'list') setGenres(next)
    },
    [front],
  )
  const changeGenresOnMap = useCallback(
    (next: readonly string[]) => {
      if (wide || front === 'map') setGenres(next)
    },
    [wide, front],
  )
  const openShop = useCallback((row: MemoRow) => openFrom({ kind: 'shop', id: row.id }), [openFrom])
  // 押した手の中で書く行を描き終える(iPhone の Safari は、押した手の外で入力に入るとキーボードを出さない)。
  const startWrite = useCallback(
    (at: MemoWriteAt) =>
      flushSync(() => {
        setFreshId(null)
        setOpened((current) => countOpened(current, front, 'list'))
        openFrom({ kind: 'write', at })
      }),
    [openFrom, front],
  )
  /** 「店を選択」の間の下書き。 */
  const picking = tempPick === undefined ? null : tempState.draft
  /** 保存の前の詳細。もう保存した店なら、その店の画面を開く(書いた字を、保存できない所に書かせない)。 */
  const openDraft = useCallback(
    (next: MemoDraft, open: (layer: MemoLayerInput) => void) => {
      const saved = findSavedRow(rows, next)
      open(saved === undefined ? { kind: 'draft', draft: next } : { kind: 'shop', id: saved.id })
    },
    [rows],
  )
  /**
   * 保存・削除が済んだ時に、重なりを閉じて読み直す。`keepOf` は残す枚数(null は、もう閉じた画面から遅れて届いた答えで、読み直しだけ行う)。
   * この外枠ごと外れた後は、履歴には触らず読み直しだけを頼む(頼まないと、`/memo` に戻った時に、書く前の行が出る)。
   */
  const finish = useCallback(
    (keepOf: (layers: readonly MemoLayer[]) => number | null, onClosed?: () => void) => {
      if (goneRef.current) {
        router.refresh()
        return
      }
      const keep = keepOf(stackRef.current.layers)
      if (keep === null) refresh()
      else {
        closeTo(keep, () => {
          onClosed?.()
          refresh()
        })
      }
    },
    [closeTo, refresh, router],
  )
  const finishSave = useCallback(
    (key: number, savedId: string) => {
      if (showsSaved(stackRef.current.layers, key)) setFreshId(savedId)
      finish((layers) => keepAfterSave(layers, key))
    },
    [finish],
  )
  const finishDelete = useCallback(
    (shopId: string) => finish((layers) => keepAfterDelete(layers, shopId)),
    [finish],
  )
  /**
   * リストを作れた・直した。作った時は、開いた画面へ戻し終えてから渡す(もう閉じていたら渡さない)。
   * 渡された側はすぐ保存を始める。履歴の戻りと重なると、Next.js はその保存を捨てて、頁ごと読み込み直すことがある。
   */
  const finishList = useCallback(
    (key: number, created: MemoList | null) => {
      const onCreated = createdRef.current.get(key)
      createdRef.current.delete(key)
      finish((layers) => keepBelow(layers, key), created === null ? undefined : () => onCreated?.(created))
    },
    [finish],
  )
  const finishListDelete = useCallback(
    (key: number, deletedId: string) => {
      setSelectedListId((selected) => selectionAfterDelete(listsRef.current, deletedId, selected))
      deletedListsRef.current.add(key)
      finish((layers) => keepBelow(layers, key))
    },
    [finish],
  )
  const onPoiPress = useCallback(
    (googlePlaceId: string) => {
      // 「店を選択」の間は、保存していない地図の店を開かない(書きかけの印を残したまま、別の画面へ移らせない)。
      if (picking !== null) return
      openDraft(
        {
          shopName: '',
          genre: null,
          area: null,
          position: null,
          shopDataId: null,
          googlePlaceId,
          listIds: listId === null ? [] : [listId],
          status: 'want_to_go',
        },
        openFrom,
      )
    },
    [listId, openDraft, openFrom, picking],
  )

  // ── 一時リスト ──
  const shared = useTranslations('web.sharedList')
  const tempNotes = useTempNotes()
  /** 番号の無い店と、店の名前などを入れてよいか。 */
  const shopsOpen = temp.shopsOpen && open && consentNotice === null
  /** 「店を選択」に入る。`into` は足す先(作る時は null)、`first` は長押しした店。入れない時は、入る前に知らせる。 */
  const startTemp = async (into: string | null, first?: MemoRow) => {
    if (!temp.open) return
    const full = () => into === null && isTempCountFull(tempStore.get().summaries.lists.length)
    if (full()) {
      showNote(tempNotes.countLimit)
      return
    }
    if (consentNotice !== null) {
      if (!(await ensureConsent()) || goneRef.current) return
      // 待つ間に、別の画面で作っていた。
      if (full()) {
        showNote(tempNotes.countLimit)
        return
      }
    }
    const empty = newTempDraft(into)
    // ここで同意した人の `open` は、読み直しの後に真になる。
    const canPick = first !== undefined && canPickRow(first, shopsOpen || (consentNotice !== null && temp.shopsOpen))
    tempStore.setDraft(canPick ? togglePick(empty, first).draft : empty)
    push({ kind: 'tempPick', into, from: view }, null)
  }
  // 行は描き直しを避けて同じ関数を持つので、呼ぶ時に今の `startTemp` を引く。
  const startTempRef = useRef(startTemp)
  useLayoutEffect(() => {
    startTempRef.current = startTemp
  })
  const onLongPress = useCallback((row: MemoRow) => void startTempRef.current(null, row), [])
  const longPress = temp.open && tempPick === undefined && writing === undefined ? onLongPress : undefined
  const toggleRow = useCallback(
    (row: MemoRow) => {
      const state = tempStore.get()
      if (state.draft === null) return
      const { draft: next, result } = togglePick(state.draft, row, placesOf(state, state.draft.into))
      if (result === 'limit') showNote(tempNotes.placesLimit)
      else tempStore.setDraft(next)
    },
    [tempStore, showNote, tempNotes],
  )
  const pick = useMemo<TempPick | null>(
    () =>
      picking === null
        ? null
        : { stateOf: (row) => (canPickRow(row, shopsOpen) ? isPicked(picking, row.id) : null), onToggle: toggleRow },
    [picking, shopsOpen, toggleRow],
  )
  /** 送っている・足している間。画面の「戻る」と Escape を止め、2 つ目を受けない。 */
  const [tempBusy, setTempBusy] = useState(false)
  const tempBusyRef = useRef(false)
  const onTempBusy = useCallback((busy: boolean) => {
    tempBusyRef.current = busy
    setTempBusy(busy)
  }, [])
  /** 作った一時リストに足す。足せたら真。 */
  const addTo = async (into: string, items: readonly TempDraftItem[]) => {
    if (tempBusyRef.current) return false
    onTempBusy(true)
    try {
      return await addToTemp(into, items, {
        store: tempStore,
        shopsOpen,
        shopsGate: temp.shopsOpen,
        notes: tempNotes,
        note: showNote,
        ensureConsent,
        refresh,
      })
    } finally {
      onTempBusy(false)
    }
  }
  /** まだ開いていれば、その重なりから上を閉じる。 */
  const closeLayer = (key: number) => {
    const keep = goneRef.current ? null : keepBelow(stackRef.current.layers, key)
    if (keep !== null) closeTo(keep)
  }
  /** 「店を選択」の右下。作る時は送る前の確かめへ、足す時はその場で足して開いた所へ戻る。 */
  const pressPick = async () => {
    const { draft: current } = tempStore.get()
    if (tempPick === undefined || current === null) return
    if (current.into === null) {
      push({ kind: 'tempSend' })
      return
    }
    if (await addTo(current.into, current.items)) closeLayer(tempPick.key)
  }
  /** ペンで選んだ店。 */
  const writeTemp = async (key: number, into: string | null, item: TempDraftItem) => {
    if (into === null) {
      const { draft: current } = tempStore.get()
      if (current === null) return
      const { draft: next, result } = addTempItem(current, item)
      if (result === 'limit') {
        showNote(tempNotes.placesLimit)
        return
      }
      tempStore.setDraft(next)
      closeLayer(key)
      return
    }
    if (addTempItem(newTempDraft(into), item, placesOf(tempStore.get(), into)).result === 'limit') showNote(tempNotes.placesLimit)
    else if (await addTo(into, [item])) closeLayer(key)
  }
  // 押した手の中で書く所を描き終える(iPhone の Safari のキーボード)。
  const startTempWrite = async (into: string | null) => {
    if (consentNotice !== null && !(await ensureConsent())) return
    if (!goneRef.current) flushSync(() => push({ kind: 'tempWrite', into }))
  }
  const tellSent = (result: SendLinkResult) => {
    const told = sentNote(result, tempNotes)
    if (told !== null) showNote(told)
  }
  /**
   * 送る前の確かめ(`key`)から、一時リストができた。送る前の画面を畳んで開いた所に替え、送り先の一覧を開く(`token` が null の時は開くだけ)。
   * 画面を替える前に読み直されても、もう 1 個作らないよう、先に下書きへ記す。
   */
  const finishSend = (key: number, list: TempListSummary, token: string | null) => {
    const current = tempStore.get().draft
    if (current !== null) tempStore.setDraft({ ...current, sentId: list.id })
    tempStore.putList(list)
    const keep = goneRef.current ? null : keepAfterSend(stackRef.current.layers, key)
    if (keep === null) {
      tempStore.setDraft(null)
      refresh()
      return
    }
    closeTo(keep, () => {
      flushSync(() => push({ kind: 'temp', id: list.id }, null))
      tempStore.setDraft(null)
      refresh()
      if (token !== null) void sendLink({ name: list.name, token }).then(tellSent)
    })
  }
  const tempValue = useMemo(
    () => ({ store: tempStore, rows, lists, searchOpen: temp.searchOpen, shopsOpen, shopsGate: temp.shopsOpen }),
    [tempStore, rows, lists, temp.searchOpen, temp.shopsOpen, shopsOpen],
  )
  const pickButton = picking === null ? null : tempPickButton(picking)

  const installPrompt = useInstallPrompt()
  const showHomeDialog =
    !consentOpen &&
    installPrompt.modalDue &&
    installModalTiming({
      // 電話の形では、一覧から始まるので待たない。
      locationPending: wide && locating,
      searchOpen: writing !== undefined,
      sheetOpen: covered || tempPick !== undefined,
      drawerOpen: false,
    })
  const showConsent = consentOpen && consentNotice !== null

  // ── 「設定」 ──
  const [dialog, setDialog] = useState<SettingsDialog | null>(null)
  const [settingsBusy, setSettingsBusy] = useState(false)
  // 窓を開いたままや往復の間に、ブラウザの「戻る」「進む」で設定が一番上でなくなったら、窓も往復の印も残さない。
  const onSettings = settings !== undefined && settings === top
  if (!onSettings && dialog !== null) setDialog(null)
  if (!onSettings && settingsBusy) setSettingsBusy(false)
  const settingsDialog = onSettings ? dialog : null
  // 改定のお知らせは `<main>` の外に出るので、後ろの行へ Tab で届かないようにする。
  const settingsHeld = onSettings && (showConsent || dialog !== null || settingsBusy)
  const press = wideState(form, stack.layers, settingsHeld || tempBusy || (covered && confirming))
  const listActive = press.list && (wide || listState.front)
  const mapActive = press.map && (wide || mapState.front)
  const closeDialog = useCallback(() => setDialog(null), [setDialog])
  const readListRef = useRef<(() => MemoListKeep) | null>(null)
  const registerList = useCallback((read: (() => MemoListKeep) | null) => {
    readListRef.current = read
  }, [])
  const readMapRef = useRef<(() => MemoMapKeep) | null>(null)
  const registerMap = useCallback((read: (() => MemoMapKeep) | null) => {
    readMapRef.current = read
  }, [])
  const keepValue = useMemo(
    () => ({ list: returned?.keep.list ?? null, map: returned?.keep.map ?? null, registerList, registerMap }),
    [returned, registerList, registerMap],
  )
  const settingsTopRef = useRef(returned?.keep.settingsTop ?? 0)
  const takeSettingsTop = useCallback(() => {
    const at = settingsTopRef.current
    settingsTopRef.current = 0
    return at
  }, [])
  const dialogOpen = showConsent || showHomeDialog || settingsHeld

  // ── 焦点 ──
  // 開いた画面へ移し、閉じたら開く前に押した物へ返す(裏は押せなくなるので、何もしないと頁の先頭へ戻る)。書く行は自分で入力へ入れる。
  const mainRef = useRef<HTMLElement>(null)
  const lastFocusRef = useRef<Element | null>(null)
  /** 一番上の画面の包みへ移す。 */
  const focusTop = useCallback(() => {
    const layer = stackRef.current.layers.at(-1)
    if (layer === undefined || layer.kind === 'write' || layer.kind === 'tempPick') focusOn(views[front].current)
    else focusOn(mainRef.current?.querySelector(`[data-layer="${layer.key}"]`))
  }, [views, front])
  /** 前に見た重なり。始めは空(URL で直に開いた店の画面にも焦点を移す)。 */
  const prevLayersRef = useRef<readonly MemoLayer[]>([])
  useEffect(() => {
    const prev = prevLayersRef.current
    prevLayersRef.current = stack.layers
    const last = stack.layers.at(-1)
    if (last !== undefined && !prev.some((layer) => layer.key === last.key)) {
      // 書く所は、自分で入力へ入れる。
      if (last.kind !== 'write' && last.kind !== 'tempWrite') focusTop()
      return
    }
    // 閉じた物のうち、一番下。
    const bottom = prev.find((layer) => !stack.layers.some((item) => item.key === layer.key))
    if (bottom === undefined) return
    const opener = openersRef.current.get(bottom.key)
    // 詳細から書く行へ戻る時は動かさない(書く行が、押した「詳細」へ自分で返す)。
    if (bottom.kind === 'draft' && last?.kind === 'write') return
    // 「設定」は、リストの画面が上に在る間は描かないので、開いた行は作り直されている。同じリストの行を探して返す。
    if (bottom.kind === 'list' && last?.kind === 'settings') {
      const row = mainRef.current?.querySelector(`[data-layer="${last.key}"] [data-list="${bottom.id ?? ''}"]`)
      if (deletedListsRef.current.delete(bottom.key) || !focusOn(row)) focusTop()
      return
    }
    // 「一時リスト」も、上に画面が在る間は描かない。
    const row =
      bottom.kind === 'temps' && last?.kind === 'settings'
        ? '[data-temps]'
        : bottom.kind === 'temp' && last?.kind === 'temps'
          ? `[data-temp="${bottom.id}"]`
          : null
    const remade = row === null || last === undefined ? null : mainRef.current?.querySelector(`[data-layer="${last.key}"] ${row}`)
    if (!focusOn(opener) && !focusOn(remade)) focusTop()
  }, [stack.layers, focusTop])
  // 窓(改定のお知らせ・ホーム画面の案内)が閉じて焦点が落ちたら、窓を開く前に在った所へ返す。
  const dialogWasOpenRef = useRef(dialogOpen)
  useEffect(() => {
    const wasOpen = dialogWasOpenRef.current
    dialogWasOpenRef.current = dialogOpen
    if (!wasOpen || dialogOpen) return
    const active = document.activeElement
    if (active !== null && active !== document.body) return
    if (lastFocusRef.current !== null && !focusOn(lastFocusRef.current)) focusTop()
  }, [dialogOpen, focusTop])

  // Escape。設定とリストだけを閉じる(ほかの画面は自分で受ける)。閉じたら止めて、下から前に出た画面が同じ 1 回で閉じないようにする。
  useEffect(() => {
    if (dialogOpen) return
    const onKey = (event: KeyboardEvent) => {
      // Safari は変換を取り消す Escape を keyCode 229 で送る。
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
      if (tempBusyRef.current || !escapeCloses(stackRef.current.layers)) return
      event.preventDefault()
      back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen, back])

  const reducedMotion = useReducedMotion()
  return (
    <MemoAppContext.Provider value={appValue}>
      <FullViewportShell>
        <main
          ref={mainRef}
          className={`memo ${memoFontClass}`}
          data-pick={pick === null ? undefined : ''}
          onFocus={(event) => {
            lastFocusRef.current = event.target
          }}
        >
          <TempContext.Provider value={tempValue}>
          <MemoWideContext.Provider value={wideValue}>
            <MemoKeepContext.Provider value={keepValue}>
              <MemoSwitch front={front} views={views} still={reducedMotion} wide={wide}>
                <div
                  ref={listViewRef}
                  data-view="list"
                  tabIndex={-1}
                  className="memo-view outline-none"
                  data-off={listState.front ? undefined : ''}
                  inert={!listActive}
                >
                  <MemoListView
                    rows={rows}
                    lists={lists}
                    listId={listId}
                    onListChange={changeListOnList}
                    genres={genres}
                    onGenresChange={changeGenresOnList}
                    onOpenShop={openShop}
                    write={writing?.at ?? null}
                    onWrite={startWrite}
                    writeSlot={
                      writing === undefined ? null : (
                        <MemoWrite
                          key={writing.key}
                          lists={lists}
                          listId={listId}
                          status={writing.at.status}
                          onCancel={back}
                          onSaved={(id) => finishSave(writing.key, id)}
                          onDetail={(next) => openDraft(next, push)}
                          active={!covered}
                        />
                      )
                    }
                    freshId={freshId}
                    openedAt={opened.list}
                    active={listActive}
                    front={wide || listState.front}
                    pick={pick}
                    onLongPress={longPress}
                  />
                </div>
                {mapSeen && (
                  <div
                    ref={mapViewRef}
                    data-view="map"
                    tabIndex={-1}
                    className="memo-view outline-none"
                    data-off={mapState.front ? undefined : ''}
                    inert={!mapActive}
                  >
                    <MemoMapView
                      rows={rows}
                      lists={lists}
                      listId={listId}
                      onListChange={changeListOnMap}
                      genres={genres}
                      onGenresChange={changeGenresOnMap}
                      onOpenShop={openShop}
                      onPoiPress={onPoiPress}
                      freshId={freshId}
                      openedAt={opened.map}
                      active={mapActive}
                      front={wide ? writing === undefined : mapState.front}
                      pick={pick}
                      onLongPress={longPress}
                    />
                  </div>
                )}
              </MemoSwitch>
            </MemoKeepContext.Provider>
            <MemoBar
              // 地図から書き始めた時は、帯が消える間に縦棒を「一覧」へ移す。
              view={front}
              onView={changeView}
              onSettings={() => openFrom({ kind: 'settings' })}
              onWrite={() => startWrite({ afterId: null, status: 'want_to_go' })}
              onTemp={temp.open ? () => void startTemp(null) : undefined}
              pick={
                pickButton === null
                  ? null
                  : {
                      label:
                        pickButton.key === 'addToList'
                          ? shared('pick.addToList')
                          : pickButton.key === 'sendNone'
                            ? shared('temp.sendNone')
                            : shared('temp.sendCount', { n: pickButton.n }),
                      enabled: pickButton.enabled,
                      busy: tempBusy,
                      onPress: () => void pressPick(),
                    }
              }
              hidden={writing !== undefined}
              covered={!press.bar}
            />
            {pick !== null && (
              <div inert={covered || tempBusy}>
                <TempPickHead onBack={back} held={tempBusy} />
              </div>
            )}
            {draft !== undefined && (
              <MemoOver key={draft.key} layer={draft} top={draft === top}>
                <MemoDraftView
                  draft={draft.draft}
                  lists={lists}
                  onBack={back}
                  onSaved={(id) => finishSave(draft.key, id)}
                  active={draft === top}
                />
              </MemoOver>
            )}
            {shopLayer !== undefined && shopRow !== undefined && (
              // 履歴から戻した時に番号が替わっても作り直さないよう、店の id を key にする。
              <MemoOver key={shopRow.id} layer={shopLayer} top={shopLayer === top}>
                <MemoShopView
                  row={shopRow}
                  lists={lists}
                  onBack={back}
                  onChanged={refresh}
                  onDeleted={() => finishDelete(shopRow.id)}
                  active={shopLayer === top}
                />
              </MemoOver>
            )}
            {/* 上にリストの画面が在る間は描かない(閉じると現れ直す)。 */}
            {settings !== undefined && settings === top && (
              <MemoOver key={settings.key} layer={settings} top held={settingsHeld}>
                <MemoSettings
                  lists={lists}
                  onTemps={temp.open ? () => push({ kind: 'temps' }) : undefined}
                  gate={{ language: languageSwitch, addHome: installPrompt.canAdd, import: importOpen }}
                  onBack={back}
                  onAddHome={() => installPrompt.add(false)}
                  onDialog={setDialog}
                  onBusyChange={setSettingsBusy}
                  onLeave={(settingsTop) => {
                    startLeaving()
                    putKeep({
                      sub: userId,
                      settingsKey: settings.key,
                      search: window.location.search,
                      genres,
                      settingsTop,
                      list: readListRef.current?.() ?? null,
                      map: readMapRef.current?.() ?? returned?.keep.map ?? null,
                    })
                  }}
                  takeTop={takeSettingsTop}
                />
              </MemoOver>
            )}
            {listLayer !== undefined && editedList !== undefined && (
              <MemoOver key={listLayer.key} layer={listLayer} top={listLayer === top}>
                <MemoListEditor
                  list={editedList}
                  lists={lists}
                  onBack={back}
                  onSaved={(created) => finishList(listLayer.key, created)}
                  onDeleted={(id) => finishListDelete(listLayer.key, id)}
                />
              </MemoOver>
            )}
            {temps !== undefined && temps === top && (
              <MemoOver key={temps.key} layer={temps} top>
                <TempLists
                  onBack={back}
                  onOpen={(id) => push({ kind: 'temp', id })}
                  onCreate={() => void startTemp(null)}
                />
              </MemoOver>
            )}
            {tempLayer !== undefined && tempList !== undefined && (
              <MemoOver key={tempList.id} layer={tempLayer} top={tempLayer === top} held={tempBusy}>
                <TempOpen
                  list={tempList}
                  active={tempLayer === top}
                  onBack={back}
                  onPickSaved={() => void startTemp(tempList.id)}
                  onWrite={() => void startTempWrite(tempList.id)}
                />
              </MemoOver>
            )}
            {tempSend !== undefined && tempState.draft !== null && (
              <MemoOver key={tempSend.key} layer={tempSend} top={tempSend === top}>
                <TempSend
                  draft={tempState.draft}
                  active={tempSend === top}
                  onBack={back}
                  onWrite={() => void startTempWrite(null)}
                  onSent={(list, token) => finishSend(tempSend.key, list, token)}
                  onBusy={onTempBusy}
                />
              </MemoOver>
            )}
            {tempWrite !== undefined && (
              <MemoOver key={tempWrite.key} layer={tempWrite} top={tempWrite === top}>
                <TempWrite
                  active={tempWrite === top && !showConsent}
                  onBack={back}
                  onPick={(item) => writeTemp(tempWrite.key, tempWrite.into, item)}
                />
              </MemoOver>
            )}
          </MemoWideContext.Provider>
          </TempContext.Provider>
          {note !== null && <MemoNote note={note} onEnd={endNote} />}
        </main>

        {settingsDialog === 'username' && <UsernameDialog currentUsername={account.username} onClose={closeDialog} refresh={refresh} />}
        {settingsDialog === 'display' && <DisplaySettingsDialog onClose={closeDialog} refresh={refresh} />}
        {settingsDialog === 'withdraw' && <WithdrawDialog provider={account.provider} onCancel={closeDialog} />}

        {showHomeDialog && <HomeScreenDialog onAdd={installPrompt.add} onCancel={installPrompt.cancel} />}

        {showConsent && <ConsentNoticeDialog notice={consentNotice} onAgreed={onAgreed} />}
      </FullViewportShell>
    </MemoAppContext.Provider>
  )
}
