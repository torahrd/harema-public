import { SAVED_PLACE_STATUSES } from '@harema/shared/constants'
import type { MemoHistory, MemoLayer, MemoView } from '@harema/shared/memo'
import { listIdSchema, savedPlaceIdSchema, sharedListIdSchema } from '@harema/shared/validations'
import { z } from 'zod'
import { isActionHeld } from '../../lib/action-hold'
import { HOME_PATH } from '../../lib/home-path'
import { TEMP_PARAM, TEMP_SEND } from '../../lib/shared-lists/draft-flow'

/**
 * メモの画面の重なりと、ブラウザの履歴・URL の対応。上の半分は純粋で、「履歴の口」の節だけが `window` を触る。重なりの型と決まりは `@harema/shared/memo` の `layers.ts`(iPhone と同じ物)。
 * 重なりを 1 つ開くたびに履歴を 1 つ積むので、ブラウザの「戻る」と端末の戻る操作が、画面の「戻る」と同じになる。
 * 重なりは `history.state` に入れる(「進む」と読み直しで戻せる)。店の画面だけは URL の `shop` でも開ける。
 */
export const VIEW_PARAM = 'view'
export const SHOP_PARAM = 'shop'
const LIST_PARAM = 'list'
/** 店の画面が、営業時間を開いた時に自分で積む項目の印(`/memo?shop=<id>&hours=1`)。外枠は読まず、その項目を書き換えない。 */
export const HOURS_PARAM = 'hours'

const statusSchema = z.enum(SAVED_PLACE_STATUSES)

const layerSchema: z.ZodType<MemoLayer> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('write'),
    key: z.number(),
    at: z.object({ afterId: savedPlaceIdSchema.nullable(), status: statusSchema }),
  }),
  z.object({
    kind: z.literal('draft'),
    key: z.number(),
    draft: z.object({
      shopName: z.string(),
      genre: z.string().nullable(),
      area: z.string().nullable(),
      position: z.object({ lat: z.number(), lng: z.number() }).nullable(),
      shopDataId: z.string().nullable(),
      googlePlaceId: z.string().nullable(),
      listIds: z.array(listIdSchema),
      status: statusSchema,
    }),
  }),
  z.object({ kind: z.literal('shop'), key: z.number(), id: savedPlaceIdSchema }),
  z.object({ kind: z.literal('settings'), key: z.number() }),
  z.object({ kind: z.literal('list'), key: z.number(), id: listIdSchema.nullable() }),
  z.object({
    kind: z.literal('tempPick'),
    key: z.number(),
    into: sharedListIdSchema.nullable(),
    from: z.enum(['list', 'map']),
  }),
  z.object({ kind: z.literal('tempSend'), key: z.number() }),
  z.object({ kind: z.literal('tempWrite'), key: z.number(), into: sharedListIdSchema.nullable() }),
  z.object({ kind: z.literal('temps'), key: z.number() }),
  z.object({ kind: z.literal('temp'), key: z.number(), id: sharedListIdSchema }),
])
/** 重ねられる画面の数(一番多いのは、設定 → 一時リスト → 開いた所 → 店を選択 → 書く の 5)より多い物は、この画面が書いた物でない。 */
const LAYERS_MAX = 8

const historySchema = z.object({
  memo: z.object({ sub: z.string(), layers: z.array(layerSchema).max(LAYERS_MAX), depth: z.number().int().min(0) }),
})

/**
 * `history.state` に入れる形(Next.js が自分の印を足すので、`memo` の下に置く)。書いた字が入るので、本人の `sub` を一緒に置く
 * (同じタブで別の人がログインした後の「戻る」で、前の人の下書きを出さない。一時リストの下書き `create-draft.ts` と同じ)。
 */
export function toHistoryState(history: MemoHistory, sub: string): { memo: MemoHistory & { readonly sub: string } } {
  return { memo: { sub, layers: history.layers, depth: history.depth } }
}

/** `history.state` から読む。この画面が書いた物でない・置いた本人が違う時は null。`sub` は照らすためだけで、認可には使わない。 */
export function fromHistoryState(state: unknown, sub: string): MemoHistory | null {
  const parsed = historySchema.safeParse(state)
  if (!parsed.success || parsed.data.memo.sub !== sub) return null
  const { layers, depth } = parsed.data.memo
  return { layers, depth }
}

/**
 * 重なりを `keep` 枚まで閉じる時に戻す、履歴の項目の数。null は、戻る先が足りない時(URL で直に開いた店)。
 * 消えた物を落とした後は(`dropGone`)、履歴の項目の方が多く残る。全部を閉じる時は、その分も一緒に戻す(残すと「戻る」が 1 回空振りする)。
 * 画面を残す時は足さない(多い項目が、残す画面より下に在る事がある)。
 */
export function stepsBack({ layers, depth }: MemoHistory, keep: number): number | null {
  const closing = layers.length - keep
  if (depth < closing) return null
  return keep === 0 ? depth : closing
}

/** URL の query から始めの状態を読む(不正な値は無いものとして扱う)。 */
export function fromSearch(params: URLSearchParams): {
  view: MemoView
  shopId: string | null
  /** 開く一時リストの id か、下書きを持って来た時の `TEMP_SEND`。 */
  temp: string | null
} {
  const shop = savedPlaceIdSchema.safeParse(params.get(SHOP_PARAM))
  const temp = params.get(TEMP_PARAM)
  return {
    view: params.get(VIEW_PARAM) === 'map' ? 'map' : 'list',
    shopId: shop.success ? shop.data : null,
    temp: temp === TEMP_SEND || sharedListIdSchema.safeParse(temp).success ? temp : null,
  }
}

/** URL に出さない重なり(履歴だけ積み、URL は下の画面のまま)。 */
const NOT_IN_URL: readonly MemoLayer['kind'][] = ['settings', 'list', 'temps', 'tempPick', 'tempWrite']

/** 今の状態の URL の query(先頭の `?` を含む。何も無ければ空)。 */
export function toSearch(state: { view: MemoView; listId: string | null; layers: readonly MemoLayer[] }): string {
  const params = new URLSearchParams()
  if (state.view === 'map') params.set(VIEW_PARAM, 'map')
  if (state.listId !== null) params.set(LIST_PARAM, state.listId)
  const top = state.layers.findLast((layer) => !NOT_IN_URL.includes(layer.kind))
  if (top?.kind === 'shop') params.set(SHOP_PARAM, top.id)
  if (top?.kind === 'temp') params.set(TEMP_PARAM, top.id)
  if (top?.kind === 'tempSend') params.set(TEMP_PARAM, TEMP_SEND)
  const text = params.toString()
  return text === '' ? '' : `?${text}`
}

// ── 履歴の口 ──
// メモの画面の中では、履歴を書く・「戻る」を受けるのは全部ここを通す。
// 読み直し(`router.refresh()`)か Server Action の途中に、URL を付けた書き込みや「戻る」が Next.js に届くと、Next.js はそれを捨てて、頁ごと読み込み直すことがある
// (書きかけと知らせが消える)。その間は Next.js に渡さず、全部終わった後に、外枠が今の項目を 1 回だけ渡す。

/** 営業時間を開いた項目に置く物。`memo` は、開く前の項目に外枠が書いた分。 */
type HoursState = { readonly memo: unknown; readonly memoHours: true }

/** 読み直しの間か。 */
let rereading = false
/** Next.js に渡していない動きが在るか。 */
let unsent = false
/** `/memo` の外の頁へ、Next.js の移動で進む途中か。 */
let leavingMemo = false
/** 開いている営業時間の項目(読み直しの答えが入ると、Next.js が URL ごと書き換えるので、URL も覚える)。 */
let hoursEntry: { readonly state: HoursState; readonly url: string } | null = null
let leavingHours = false
const popListeners = new Set<(event: PopStateEvent) => void>()

/** Next.js に履歴の動きを渡さない間か(読み直し・Server Action)。 */
function isHeld(): boolean {
  return rereading || isActionHeld()
}

export function setRereading(on: boolean): void {
  rereading = on
}

/**
 * `/memo` の外の頁へ、Next.js の移動(`<Link>`・`router`)で進む直前に呼ぶ。
 * 着く前に「戻る」と、Next.js はその移動を捨てるので、次の「戻る」1 回は、渡さない間でも止めない。着くまで、外枠は履歴を書き直さない(書くと、これも移動が捨てられる)。
 */
export function startLeaving(): void {
  leavingMemo = true
}

export function isLeavingMemo(): boolean {
  return leavingMemo
}

/** 外枠が外れた時に、読み直しの印・進む途中の印・渡していない印を消す。 */
export function resetHistory(): void {
  rereading = false
  leavingMemo = false
  unsent = false
}

/** 渡さない間が終わっていて、Next.js に渡していない動きが在るか。 */
export function hasUnsent(): boolean {
  return unsent && !isHeld()
}

function currentState(): Record<string, unknown> {
  const state: unknown = window.history.state
  return typeof state === 'object' && state !== null ? { ...state } : {}
}

/**
 * 履歴の項目を書く。ふだんは Next.js の印を写さない(写すと、Next.js が新しい URL を知らないままになる)。
 * 渡さない間は、今の項目の印ごと写す(Next.js は、自分の印の在る書き込みには何もしない)。
 */
export function writeHistory(mode: 'push' | 'replace', state: object, url: string): void {
  // 写してから渡す。Next.js は、渡された物に自分の印を書き足す。
  const held = isHeld()
  const next: Record<string, unknown> = held ? currentState() : {}
  delete next.memo
  delete next.memoHours
  Object.assign(next, state)
  unsent = held
  // Next.js に渡すと、進む途中の移動は捨てられる。
  if (!held) leavingMemo = false
  if (mode === 'push') window.history.pushState(next, '', url)
  else window.history.replaceState(next, '', url)
}

/**
 * 画面を隠して別の頁へ移っている途中か(`session-ended.ts` の `/login` への移動・`restore-reload.ts` の控えからの読み直し)。
 * どちらも `<body>` を消してから `popstate` を聞き、移動が取り消されたらもう 1 度移るので、止めてはならない。
 */
function isLeavingPage(): boolean {
  return window.getComputedStyle(document.body).display === 'none'
}

function onWindowPop(event: PopStateEvent): void {
  for (const listener of [...popListeners]) if (popListeners.has(listener)) listener(event)
  const leaving = leavingMemo
  leavingMemo = false
  if (leaving || !isHeld() || window.location.pathname !== HOME_PATH || isLeavingPage()) return
  event.stopImmediatePropagation()
  unsent = true
}

/**
 * 「戻る」「進む」を受ける。受け手は付けた順に呼ぶ。返す物を呼ぶと外れる。
 * window の受け手は 1 つで、`capture` にして、先に付いている Next.js の受け手より前に走らせる。
 */
export function subscribePop(listener: (event: PopStateEvent) => void): () => void {
  if (popListeners.size === 0) window.addEventListener('popstate', onWindowPop, { capture: true })
  popListeners.add(listener)
  return () => {
    if (popListeners.delete(listener) && popListeners.size === 0) {
      window.removeEventListener('popstate', onWindowPop, { capture: true })
    }
  }
}

/** 今の項目に、外枠が書いた分だけを取り出す。 */
export function outerState(): { memo: unknown } {
  return { memo: currentState().memo }
}

/** 今の項目が、営業時間を開いた時に積んだ物か。 */
export function hasHoursMark(): boolean {
  return currentState().memoHours === true
}

/** 今の項目が、営業時間を開いた物だと覚える(閉じた時は null)。 */
export function keepHoursEntry(open: boolean): void {
  hoursEntry = open ? { state: { ...outerState(), memoHours: true }, url: window.location.href } : null
}

/** 営業時間を開いているか。 */
export function isHoursKept(): boolean {
  return hoursEntry !== null
}

/**
 * 営業時間の項目に居るか。URL だけでは決まらない: 読み直しの答えが入ると、書き直すまで `hours` が消えている。
 * 「戻る」を押した後は、戻し終えるまで、まだその項目に居る。
 */
export function isAtHours(): boolean {
  return hoursEntry !== null || leavingHours || new URLSearchParams(window.location.search).has(HOURS_PARAM)
}

/** 営業時間を開く(項目を 1 つ積む)。 */
export function pushHours(url: string): void {
  writeHistory('push', { ...outerState(), memoHours: true }, url)
  keepHoursEntry(true)
}

/** 営業時間を開いていれば真。読み直しで消えた項目の中身と URL を書き直し、渡していない動きが在れば渡す。 */
export function restoreHours(): boolean {
  if (hoursEntry === null) return false
  if (!hasHoursMark() || hasUnsent()) writeHistory('replace', hoursEntry.state, hoursEntry.url)
  return true
}

/** 営業時間の項目から 1 つ戻る。戻し終える(次の popstate)まで、何度呼んでも戻るのは 1 つ。 */
export function leaveHours(): void {
  if (leavingHours) return
  leavingHours = true
  const off = subscribePop(() => {
    off()
    leavingHours = false
  })
  window.history.back()
}
