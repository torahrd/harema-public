/**
 * 地図の画面の状態の移り方。出来事を 1 つ受けて、次の状態・地図と一覧への命令・親への知らせを返す。
 * 動きの正本は harema#454 で決まった見本(触れるモック)。命令の中心とズームは、描いた後の値から画面の側が計算する。
 */
import { distanceMeters, type MemoPosition, type MemoRow } from '../memo'
import { mapShops, type MapFilter } from './shops'
import { MEMO_MAP_MOVED_M } from './values'

export type MapInput = {
  readonly rows: readonly MemoRow[]
  readonly listId: string | null
  readonly genres: readonly string[]
  /** 改定に同意した人か(外枠の `useMemoApp().open`)。 */
  readonly open: boolean
  readonly here: MemoPosition | null
  /** 今、一番前に出ているか。 */
  readonly active: boolean
}

export type MapState = {
  readonly walkOnly: boolean
  readonly selectedId: string | null
  /** ジャンルを選ぶ一覧が開いているか。 */
  readonly picker: boolean
  /** 並び・徒歩の字・輪に使う位置。見ている間に行が入れ替わらないよう、今いる所と別に持つ。 */
  readonly orderAt: MemoPosition | null
  /** 離れた所の位置が届いた時に、あと 1 回だけ `orderAt` を替えてよいか。 */
  readonly armed: boolean
  /** 最後に合わせた後、指で動かしたか。 */
  readonly moved: boolean
  /** 「徒歩圏内だけ」を押して、同意の答え / 位置を待っている。 */
  readonly wantsWalk: null | 'consent' | 'place'
  /** ここで同意を受けたか。`open` の読み直しが遅れても落ちても、同意は済んでいる。 */
  readonly agreed: boolean
  /** 書いたばかりの店。`rowsCame` = 保存の後の行が届いたか(古い行で「隠れている」と読まないため)。 */
  readonly fresh: { readonly id: string; readonly rowsCame: boolean } | null
}

export type MapEvent =
  /** `opened` = 一覧から移った・`left` = 一覧へ移った・`activated` = 前に出た・`foreground` = ほかのアプリから戻った。 */
  | { readonly type: 'opened' | 'left' | 'activated' | 'foreground' }
  /** `here` = 位置か `open` が替わった・`hereLost` = 許可が外れた・`filterOutside` = リストかジャンルが外から替わった。 */
  | { readonly type: 'here' | 'hereLost' | 'filterOutside' }
  /** `before` は替わる前の行。同じ描画で `fresh` も起きた時は、`fresh` を先に渡す。 */
  | { readonly type: 'rows'; readonly before: readonly MemoRow[] }
  | { readonly type: 'fresh' | 'row' | 'pin'; readonly id: string }
  | { readonly type: 'gesture' | 'sameTab' | 'chip' | 'pickerClose' | 'pickerDone' | 'genresClear' | 'showAll' }
  | { readonly type: 'page'; readonly listId: string | null }
  | { readonly type: 'rowGenre'; readonly genre: string }
  | { readonly type: 'genres'; readonly genres: readonly string[] }
  | { readonly type: 'walk' | 'walkAgreed' | 'walkFailed' }
  /**
   * 一覧と地図を並べる広い画面(web)だけの物。`shopOpened` = 横に店が開いた・`shopClosed` = 閉じた(`back` = 横に何も残っていない)・
   * `filterBeside` = 見えている地図の外で絞りが替わった・`walkOff` = 書いた店を見せるために「徒歩圏内だけ」を外す。
   */
  | { readonly type: 'shopOpened'; readonly id: string }
  | { readonly type: 'shopClosed'; readonly back: boolean }
  | { readonly type: 'filterBeside' | 'walkOff' }

/** `before` = 店を開く前の所(web の広い画面だけ)。 */
export type CameraOrder = { readonly to: 'range' | 'selected' | 'before'; readonly animated: boolean }

export type ScrollOrder =
  /** 全部の頁を先頭へ(動きなし)。 */
  | { readonly to: 'allTop' }
  | { readonly to: 'pageTop'; readonly animated: true }
  | { readonly to: 'row'; readonly id: string; readonly animated: true }

export type MapTell =
  | { readonly type: 'list'; readonly listId: string | null }
  | { readonly type: 'genres'; readonly genres: readonly string[] }
  | { readonly type: 'openShop'; readonly id: string }
  | { readonly type: 'askConsent' }
  | { readonly type: 'askLocation' }

export type MapStep = {
  readonly state: MapState
  readonly camera: CameraOrder | null
  readonly scroll: ScrollOrder | null
  readonly tell: readonly MapTell[]
}

export const MAP_START: MapState = {
  walkOnly: false,
  selectedId: null,
  picker: false,
  orderAt: null,
  armed: true,
  moved: false,
  wantsWalk: null,
  agreed: false,
  fresh: null,
}

const RANGE: CameraOrder = { to: 'range', animated: true }

/** 隠れている間も受ける出来事。ほかは捨てる(隠れた地図が、リストのタブとジャンルを変えないため)。 */
const WHILE_HIDDEN: ReadonlySet<MapEvent['type']> = new Set([
  'rows',
  'fresh',
  'left',
  'foreground',
  'filterOutside',
  'walkAgreed',
  'walkFailed',
  'shopOpened',
  'shopClosed',
  'filterBeside',
])

function step(state: MapState, orders: Partial<Omit<MapStep, 'state'>> = {}): MapStep {
  const camera = orders.camera ?? null
  return {
    state: camera !== null && state.moved ? { ...state, moved: false } : state,
    camera,
    scroll: orders.scroll ?? null,
    tell: orders.tell ?? [],
  }
}

/** 絞りが替わった時の形: 選びを消し、全部の頁を先頭へ戻し、範囲を合わせ直す。 */
function refilter(state: MapState, tell: readonly MapTell[] = [], camera: CameraOrder = RANGE): MapStep {
  return step({ ...state, selectedId: null }, { camera, scroll: { to: 'allTop' }, tell })
}

function filterOf(state: MapState, input: MapInput): MapFilter {
  return { listId: input.listId, genres: input.genres, walkOnly: state.walkOnly, from: state.orderAt }
}

function consented(state: MapState, input: MapInput): boolean {
  return input.open || state.agreed
}

/** 並びの位置を今いる所にする。同意していない人と、位置が分からない時は替えない。 */
function reorder(state: MapState, input: MapInput): MapState {
  if (input.here === null || !consented(state, input)) return state
  return { ...state, orderAt: input.here, armed: state.orderAt === null || state.armed }
}

export function sameGenres(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((genre) => b.includes(genre))
}

/** ジャンルを替える。並びの位置は、替わった時だけ取り直す。 */
function setGenres(state: MapState, input: MapInput, genres: readonly string[]): MapStep {
  const next = sameGenres(genres, input.genres) ? state : reorder(state, input)
  return refilter({ ...next, fresh: null }, [{ type: 'genres', genres }])
}

function startWalk(state: MapState, input: MapInput): MapStep {
  return refilter({ ...reorder(state, input), walkOnly: true, wantsWalk: null, picker: false, fresh: null })
}

/** 前に出ていて、「徒歩圏内だけ」が位置を待っていて、位置が在る。 */
function walkReady(state: MapState, input: MapInput): boolean {
  return input.active && state.wantsWalk === 'place' && input.here !== null
}

function clearHidden(state: MapState, input: MapInput): MapState {
  if (state.selectedId === null) return state
  const shown = mapShops(input.rows, filterOf(state, input)).some((row) => row.id === state.selectedId)
  return shown ? state : { ...state, selectedId: null }
}

/** 位置が替わって範囲も替わるのは、輪と、場所の在る店が無い時の地図だけ。 */
function followHere(state: MapState, input: MapInput): MapStep {
  const still = !state.moved && state.selectedId === null
  const follows =
    still &&
    (state.walkOnly || mapShops(input.rows, filterOf(state, input)).every((row) => row.position === null))
  return step(state, { camera: follows ? RANGE : null })
}

function onHere(state: MapState, input: MapInput): MapStep {
  if (walkReady(state, input)) return startWalk(state, input)
  const { here } = input
  if (here === null || !consented(state, input)) return step(state)
  if (state.orderAt === null) return followHere(reorder(state, input), input)
  if (!state.armed || distanceMeters(state.orderAt, here) < MEMO_MAP_MOVED_M) return step(state)
  return followHere(clearHidden({ ...state, orderAt: here, armed: false }, input), input)
}

/** 座標が後から届いた(29 日で消えて取り直された)店が、地図の外に残らないようにする。 */
function placesArrived(state: MapState, input: MapInput, before: readonly MemoRow[]): boolean {
  if (state.moved || state.selectedId !== null || state.fresh !== null || state.walkOnly) return false
  const filter = filterOf(state, input)
  const placed = mapShops(input.rows, filter).filter((row) => row.position !== null)
  if (placed.length === 0) return false
  if (mapShops(before, filter).every((row) => row.position === null)) return true
  const unplaced = new Set(before.flatMap((row) => (row.position === null ? [row.id] : [])))
  return placed.some((row) => unplaced.has(row.id))
}

function onRows(state: MapState, input: MapInput, before: readonly MemoRow[]): MapStep {
  const next = clearHidden(state, input)
  if (next.fresh !== null) return settleFresh({ ...next, fresh: { ...next.fresh, rowsCame: true } }, input)
  return step(next, { camera: placesArrived(state, input, before) ? RANGE : null })
}

/** 書いた店を選ぶ。隠している絞りだけを外す。 */
function settleFresh(state: MapState, input: MapInput): MapStep {
  if (!input.active || state.fresh === null || !state.fresh.rowsCame) return step(state)
  const { id } = state.fresh
  const row = input.rows.find((item) => item.id === id)
  if (row === undefined) return step(state)
  const done: MapState = { ...state, fresh: null }
  if (row.status === 'no_thanks') return step(done)

  const tell: MapTell[] = []
  if (input.listId !== null && !row.listIds.includes(input.listId)) tell.push({ type: 'list', listId: null })
  if (input.genres.length > 0 && (row.genre === null || !input.genres.includes(row.genre))) {
    tell.push({ type: 'genres', genres: [] })
  }
  const inWalk =
    mapShops([row], { listId: null, genres: [], walkOnly: state.walkOnly, from: state.orderAt }).length > 0
  const next: MapState = inWalk ? done : { ...done, walkOnly: false }
  const scroll: ScrollOrder = { to: 'row', id, animated: true }
  if (row.position !== null) {
    return step({ ...next, selectedId: id }, { camera: { to: 'selected', animated: true }, scroll, tell })
  }
  if (inWalk && tell.length === 0) return step(next, { scroll })
  return step({ ...next, selectedId: null }, { camera: RANGE, scroll, tell })
}

function select(state: MapState, input: MapInput, id: string): MapStep {
  const placed = input.rows.some((row) => row.id === id && row.position !== null)
  return step(
    { ...state, selectedId: id, fresh: null, wantsWalk: null },
    { camera: placed ? { to: 'selected', animated: true } : null },
  )
}

/** 横に開いた店を選ぶ。地図に出ていない店では動かさず、手で動かした印も残す(閉じた時に、動かした地図を戻さないため)。 */
function openBeside(state: MapState, input: MapInput, id: string): MapStep {
  const placed = mapShops(input.rows, filterOf(state, input)).some((row) => row.id === id && row.position !== null)
  return step(
    { ...state, selectedId: id, fresh: null, wantsWalk: null },
    { camera: placed ? { to: 'selected', animated: true } : null },
  )
}

function onWalk(state: MapState, input: MapInput): MapStep {
  const kept: MapState = { ...state, fresh: null }
  if (state.walkOnly) return refilter({ ...kept, walkOnly: false, picker: false })
  if (state.wantsWalk !== null) return step({ ...kept, wantsWalk: null })
  if (!consented(state, input)) return step({ ...kept, wantsWalk: 'consent' }, { tell: [{ type: 'askConsent' }] })
  if (input.here === null) return step({ ...kept, wantsWalk: 'place' }, { tell: [{ type: 'askLocation' }] })
  return startWalk(kept, input)
}

function onAgreed(state: MapState, input: MapInput): MapStep {
  const agreed: MapState = { ...state, agreed: true }
  // 隠れている間に答えが届いた時は選ばない。戻った後の、次の 1 回の押しで選ばれる。
  if (!input.active) return step({ ...agreed, wantsWalk: null })
  if (state.wantsWalk !== 'consent') return step(agreed)
  if (input.here === null) return step({ ...agreed, wantsWalk: 'place' }, { tell: [{ type: 'askLocation' }] })
  return startWalk(agreed, input)
}

function onHereLost(state: MapState): MapStep {
  const lost: MapState = { ...state, orderAt: null, walkOnly: false }
  if (state.walkOnly) return refilter(lost)
  return step(state.orderAt === null ? state : lost)
}

export function mapStep(state: MapState, event: MapEvent, input: MapInput): MapStep {
  if (!input.active && !WHILE_HIDDEN.has(event.type)) return step(state)
  switch (event.type) {
    case 'opened':
      return refilter(
        { ...reorder(state, input), armed: true, picker: false, fresh: null, wantsWalk: null },
        [],
        { to: 'range', animated: false },
      )
    case 'left':
      return step({ ...state, picker: false, fresh: null, wantsWalk: null })
    case 'activated':
      return walkReady(state, input) ? startWalk(state, input) : settleFresh(state, input)
    case 'foreground':
      return step({ ...state, armed: true })
    case 'here':
      return onHere(state, input)
    case 'hereLost':
      return onHereLost(state)
    case 'filterOutside':
      return refilter({ ...state, picker: false }, [], { to: 'range', animated: false })
    case 'rows':
      return onRows(state, input, event.before)
    case 'fresh':
      return step(input.active ? { ...state, fresh: { id: event.id, rowsCame: false } } : state)
    case 'row':
      if (event.id === state.selectedId) return step(state, { tell: [{ type: 'openShop', id: event.id }] })
      return select(state, input, event.id)
    case 'pin':
      return { ...select(state, input, event.id), scroll: { to: 'row', id: event.id, animated: true } }
    case 'gesture':
      return step({ ...state, moved: true })
    case 'page':
      return step(
        { ...state, selectedId: null, picker: false, fresh: null },
        { camera: RANGE, tell: [{ type: 'list', listId: event.listId }] },
      )
    case 'sameTab':
      return step(state, { scroll: { to: 'pageTop', animated: true } })
    case 'rowGenre':
      return setGenres(
        { ...state, picker: false },
        input,
        sameGenres(input.genres, [event.genre]) ? [] : [event.genre],
      )
    case 'genres':
      return setGenres(state, input, event.genres)
    case 'chip':
      return step({ ...state, picker: !state.picker })
    case 'pickerClose':
      return step({ ...state, picker: false })
    case 'pickerDone':
      return refilter({ ...state, picker: false, fresh: null })
    case 'genresClear':
      return setGenres({ ...state, picker: false }, input, [])
    case 'showAll':
      return setGenres({ ...state, picker: false, walkOnly: false, wantsWalk: null }, input, [])
    case 'walk':
      return onWalk(state, input)
    case 'walkAgreed':
      return onAgreed(state, input)
    case 'walkFailed':
      return step({ ...state, wantsWalk: null })
    case 'shopOpened':
      return openBeside(state, input, event.id)
    case 'shopClosed':
      return step(
        { ...state, selectedId: null },
        { camera: event.back && !state.moved ? { to: 'before', animated: true } : null },
      )
    case 'filterBeside':
      return refilter({ ...state, picker: false })
    case 'walkOff':
      // `fresh` を残す(前から在る店を書いた時は、保存の後の行が、絞りを外した後に届く)。
      return state.walkOnly ? refilter({ ...state, walkOnly: false, picker: false }) : step(state)
  }
}
