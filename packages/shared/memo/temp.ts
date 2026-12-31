/**
 * 一時リストを選ぶ・書く・送る形の、画面に依らない決まり(純粋。react・DB・通信・保存を持たない)。web と iPhone が同じ答えにするための正本(harema#509)。
 *
 * 守る事: Google の候補は、番号と本人が書いた字だけを持つ。Google が返した店名・住所・営業時間は、下書きにも送る形にも入れない(Google の規約 3.2.3)。
 * 店データの候補は、送る時に番号だけにする(名前・ジャンル・場所・座標は、DB が店データから引く)。
 */
import {
  AREA_MAX_LENGTH,
  SHARED_LIST_DAYS_DEFAULT,
  SHARED_LIST_MAX_PER_USER,
  SHARED_LIST_PLACES_MAX,
  SHOP_NAME_MAX_LENGTH,
} from '../constants'
import { listNameSchema } from '../validations/list'
import type { AddTempListPlacesInput, CreateTempListInput } from '../validations/shared-list'
import type { TempDraft, TempDraftItem } from '../validations/shared-list-draft'
import { tempPlaceRefKey, type TempPlaceRefInput } from '../validations/shared-list-unsaved'
import type { MemoRow } from './rows'
import type { MemoTyped, MemoWriteShop } from './write'

export type { TempDraft, TempDraftItem }

// ── 下書き ───────────────────────────────────────────────────────────────────

/** 新しい下書き。`into` は店を足す先の一時リスト(新しく作る時は null)。 */
export function newTempDraft(into: string | null, items: readonly TempDraftItem[] = []): TempDraft {
  return { into, name: '', days: SHARED_LIST_DAYS_DEFAULT, items: [...items], memos: {}, sentId: null }
}

/** 店 1 つの鍵(メモの置き場・重なりの判定)。 */
export function tempItemKey(item: TempDraftItem): string {
  return tempPlaceRefKey(item)
}

const cut = (text: string, max: number): string => Array.from(text.trim()).slice(0, max).join('').trim()
const typedName = (typed: MemoTyped): string => cut(typed.shopName, SHOP_NAME_MAX_LENGTH)
const typedArea = (typed: MemoTyped): string | null => (typed.area === null ? null : cut(typed.area, AREA_MAX_LENGTH))

/** 一覧・地図の行から。 */
export function tempItemFromRow(row: Pick<MemoRow, 'id' | 'googlePlaceId' | 'shopDataId'>): TempDraftItem {
  return { kind: 'saved', savedPlaceId: row.id, googlePlaceId: row.googlePlaceId, shopDataId: row.shopDataId }
}

/** 店データの候補から。名前などは画面に出すためだけに持つ。 */
export function tempItemFromShop(shop: Omit<MemoWriteShop, 'position'>): TempDraftItem {
  return { kind: 'shop', shopDataId: shop.shopDataId, shopName: shop.shopName, genre: shop.genre, area: shop.area }
}

/** Google の候補から。名前は本人が書いた字にする(候補の店名と住所は受け取らない)。書いた字が無い時(地図・共有から)は `typed` を null にする。 */
export function tempItemFromGoogle(googlePlaceId: string, typed: MemoTyped | null): TempDraftItem {
  const shopName = typed === null ? '' : typedName(typed)
  if (typed === null || shopName === '') return { kind: 'unsaved', googlePlaceId, shopName: null, area: null }
  return { kind: 'unsaved', googlePlaceId, shopName, area: typedArea(typed) }
}

/** 候補を選ばずに、書いた字のまま。字が無ければ null。 */
export function tempItemFromText(typed: MemoTyped): TempDraftItem | null {
  const shopName = typedName(typed)
  return shopName === '' ? null : { kind: 'text', shopName, area: typedArea(typed) }
}

/**
 * その行に印を付けられるか。Google の番号の無い店は、改定に同意して門が開くまで入れられない(DB の policy と同じ)ので、丸を出さない。
 */
export function canPickRow(row: Pick<MemoRow, 'googlePlaceId'>, shopsOpen: boolean): boolean {
  return shopsOpen || row.googlePlaceId !== null
}

/** 開いた一時リストに入っている店 1 つの、重なりを見る番号。 */
export type TempPlaceIds = {
  readonly savedPlaceId: string | null
  readonly googlePlaceId: string | null
  readonly shopDataId: string | null
}

const sameId = (a: string | null, b: string | null): boolean => a !== null && a === b

function idsOf(item: TempDraftItem): TempPlaceIds {
  return {
    savedPlaceId: item.kind === 'saved' ? item.savedPlaceId : null,
    googlePlaceId: item.kind === 'saved' || item.kind === 'unsaved' ? item.googlePlaceId : null,
    shopDataId: item.kind === 'saved' || item.kind === 'shop' ? item.shopDataId : null,
  }
}

function sameShop(a: TempPlaceIds, b: TempPlaceIds): boolean {
  return (
    sameId(a.savedPlaceId, b.savedPlaceId) ||
    sameId(a.googlePlaceId, b.googlePlaceId) ||
    sameId(a.shopDataId, b.shopDataId)
  )
}

/** もう一時リストに入っている店か(保存した店・Google の番号・店データの番号のどれかが同じ)。外れても DB が飛ばすので、2 行にはならない。 */
export function isInTemp(item: TempDraftItem, places: readonly TempPlaceIds[]): boolean {
  const ids = idsOf(item)
  return places.some((place) => sameShop(ids, place))
}

/** 印を付けた(足した)結果。`limit` は 20 店で止めた時で、下書きは替わらない。 */
export type TempPickResult = {
  readonly draft: TempDraft
  readonly result: 'added' | 'removed' | 'already' | 'limit'
}

/** 足す時の止めは「20 − 今の店の数」。もう入っている店は、足す時に飛ばされるので数えない。`places` は足す先の店(作る時は空)。 */
function isFull(draft: TempDraft, item: TempDraftItem, places: readonly TempPlaceIds[]): boolean {
  if (isInTemp(item, places)) return draft.items.length >= SHARED_LIST_PLACES_MAX
  const adding = draft.items.filter((other) => !isInTemp(other, places)).length
  return adding >= SHARED_LIST_PLACES_MAX - places.length || draft.items.length >= SHARED_LIST_PLACES_MAX
}

/** 店を 1 つ外す(その店のメモも落とす)。 */
export function removeTempItem(draft: TempDraft, key: string): TempDraft {
  const { [key]: _removed, ...memos } = draft.memos
  return { ...draft, items: draft.items.filter((item) => tempItemKey(item) !== key), memos }
}

/**
 * ペンか候補から店を 1 つ足す。同じ店がもう下書きに在れば足さない(`already`)。
 * ただし、保存した店を足す時に同じ店の保存していない行が在れば、保存した店の方に置き換える(書いたメモは移す)。
 */
export function addTempItem(
  draft: TempDraft,
  item: TempDraftItem,
  places: readonly TempPlaceIds[] = [],
): TempPickResult {
  const key = tempItemKey(item)
  const at = draft.items.findIndex((other) => tempItemKey(other) === key || sameShop(idsOf(other), idsOf(item)))
  const same = draft.items[at]
  if (same !== undefined) {
    if (item.kind !== 'saved' || same.kind === 'saved') return { draft, result: 'already' }
    const memo = draft.memos[tempItemKey(same)]
    // 番号を 2 つ持つ店は、保存していない行 2 つ(Google の候補と店データの候補)と重なりうるので、残りの重なりも落とす。
    const rest = draft.items.filter((other) => other !== same && sameShop(idsOf(other), idsOf(item)))
    const swapped = rest.reduce((next, other) => removeTempItem(next, tempItemKey(other)), removeTempItem(draft, tempItemKey(same)))
    const items = [...swapped.items]
    items.splice(at, 0, item)
    const memos = memo === undefined ? swapped.memos : { ...swapped.memos, [key]: memo }
    return { draft: { ...swapped, items, memos }, result: 'added' }
  }
  if (isFull(draft, item, places)) return { draft, result: 'limit' }
  return { draft: { ...draft, items: [...draft.items, item] }, result: 'added' }
}

/**
 * 保存のシート・共有から来た下書き `next` を受ける。`now`(今の下書き。無ければ null)が作る途中なら、`next` の店をそこに足す(名前・期限・メモは `now` の物)。
 * 足す途中・送った後・無い時は `next` にする。`limit` の時は `now` のまま。
 */
export function joinTempDraft(now: TempDraft | null, next: TempDraft): TempPickResult {
  if (now === null || now.into !== null || now.sentId !== null) return { draft: next, result: 'added' }
  let joined: TempPickResult = { draft: now, result: 'already' }
  for (const item of next.items) {
    const added = addTempItem(joined.draft, item)
    if (added.result === 'limit') return { draft: now, result: 'limit' }
    if (added.result === 'added') joined = added
  }
  return joined
}

/** 一覧・地図の行に印が付いているか。 */
export function isPicked(draft: TempDraft, rowId: string): boolean {
  return draft.items.some((item) => item.kind === 'saved' && item.savedPlaceId === rowId)
}

/** 行か丸を押した時。付いていれば外し、無ければ後ろに足す(印の順 = 押した順)。 */
export function togglePick(
  draft: TempDraft,
  row: Pick<MemoRow, 'id' | 'googlePlaceId' | 'shopDataId'>,
  places: readonly TempPlaceIds[] = [],
): TempPickResult {
  const item = tempItemFromRow(row)
  if (isPicked(draft, row.id)) return { draft: removeTempItem(draft, tempItemKey(item)), result: 'removed' }
  return addTempItem(draft, item, places)
}

/** 店ごとのメモを書く(空なら落とす)。 */
export function setTempMemo(draft: TempDraft, key: string, memo: string): TempDraft {
  const { [key]: _before, ...rest } = draft.memos
  return { ...draft, memos: memo === '' ? rest : { ...rest, [key]: memo } }
}

/** 読み直した行に合わせる。保存から消えた店の印を落とし、後から付いた番号を写す。替わる所が無ければ同じ物を返す。 */
export function syncTempDraft(
  draft: TempDraft,
  rows: readonly Pick<MemoRow, 'id' | 'googlePlaceId' | 'shopDataId'>[],
): TempDraft {
  const byId = new Map(rows.map((row) => [row.id, row]))
  let next = draft
  for (const item of draft.items) {
    if (item.kind !== 'saved') continue
    const row = byId.get(item.savedPlaceId)
    if (row === undefined) {
      next = removeTempItem(next, tempItemKey(item))
    } else if (row.googlePlaceId !== item.googlePlaceId || row.shopDataId !== item.shopDataId) {
      next = { ...next, items: next.items.map((other) => (other === item ? tempItemFromRow(row) : other)) }
    }
  }
  return next
}

// ── ボタン ───────────────────────────────────────────────────────────────────

/** 「店を選択」の右下のボタン。字は `web.sharedList.temp.sendNone`・`temp.sendCount`・`pick.addToList`。 */
export type TempPickButton = {
  readonly key: 'sendNone' | 'sendCount' | 'addToList'
  readonly n: number
  readonly enabled: boolean
}

/** 作る時は 0 店でも進める(確かめの画面のペンで足す)。足す時は 0 店では押せない。 */
export function tempPickButton(draft: TempDraft): TempPickButton {
  const n = draft.items.length
  if (draft.into !== null) return { key: 'addToList', n, enabled: n > 0 }
  return { key: n === 0 ? 'sendNone' : 'sendCount', n, enabled: true }
}

/** 「送る」を押せるか(名前 1〜15 字・1〜20 店・同意のチェック)。 */
export function canSendTemp(draft: TempDraft, agreed: boolean): boolean {
  return (
    agreed &&
    listNameSchema.safeParse(draft.name).success &&
    draft.items.length >= 1 &&
    draft.items.length <= SHARED_LIST_PLACES_MAX
  )
}

/** 一時リストをもう作れないか(2 個ある)。真なら、選ぶ形に入らず `create.countLimit` を知らせる。 */
export function isTempCountFull(count: number): boolean {
  return count >= SHARED_LIST_MAX_PER_USER
}

// ── 送る形 ───────────────────────────────────────────────────────────────────

/**
 * 店 1 つを受け口に渡す形。`shopsOpen` が偽(改定に未同意・適用の前)の間は、Google の候補の書いた字を落とす
 * (DB は、名前の列を持つ行を同意した人からだけ受ける。番号だけなら今までどおり入る)。
 */
export function tempPlaceInput(item: TempDraftItem, shopsOpen: boolean): TempPlaceRefInput {
  switch (item.kind) {
    case 'saved':
      return { kind: 'saved', savedPlaceId: item.savedPlaceId }
    case 'unsaved':
      return shopsOpen && item.shopName !== null
        ? { kind: 'unsaved', googlePlaceId: item.googlePlaceId, shopName: item.shopName, area: item.area }
        : { kind: 'unsaved', googlePlaceId: item.googlePlaceId }
    case 'shop':
      return { kind: 'shop', shopDataId: item.shopDataId }
    case 'text':
      return { kind: 'text', shopName: item.shopName, area: item.area }
  }
}

/** 一時リストを作る入力(`createTempListInputSchema`)。 */
export function tempCreateInput(draft: TempDraft, shopsOpen: boolean): CreateTempListInput {
  return {
    name: draft.name,
    days: draft.days,
    items: draft.items.map((item) => ({
      ...tempPlaceInput(item, shopsOpen),
      memo: draft.memos[tempItemKey(item)] ?? null,
    })),
  }
}

/** 作った一時リストに足す入力(`addTempListPlacesInputSchema`)。もう入っている店も渡し、DB が飛ばす。 */
export function tempAddInput(
  sharedListId: string,
  items: readonly TempDraftItem[],
  shopsOpen: boolean,
): AddTempListPlacesInput {
  return { sharedListId, items: items.map((item) => tempPlaceInput(item, shopsOpen)) }
}

/** DB に渡す店 1 つ(`create_shared_list` の `p_items` の 1 要素と、`shared_list_places` に入れる行の、店の列)。 */
export type TempDbPlace =
  | { saved_place_id: string }
  | { place_id: string; shop_name?: string; area?: string }
  | { shop_id: number }
  | { shop_name: string; area?: string }

/**
 * 検証した店(`tempPlaceRefSchema` の出力)を、DB に渡す形にする。`placeId` は、Google の候補の実在を確かめて得た `places.id`(ほかの種では使わない)。
 * Google の候補なのに `placeId` が無ければ null(確かめずに入れない)。
 */
export function tempDbPlace(
  ref:
    | { readonly kind: 'saved'; readonly savedPlaceId: string }
    | { readonly kind: 'unsaved'; readonly shopName: string | null; readonly area: string | null }
    | { readonly kind: 'shop'; readonly shopDataId: string }
    | { readonly kind: 'text'; readonly shopName: string; readonly area: string | null },
  placeId: string | null,
): TempDbPlace | null {
  switch (ref.kind) {
    case 'saved':
      return { saved_place_id: ref.savedPlaceId }
    case 'unsaved': {
      if (placeId === null) return null
      if (ref.shopName === null) return { place_id: placeId }
      return { place_id: placeId, shop_name: ref.shopName, ...(ref.area === null ? {} : { area: ref.area }) }
    }
    case 'shop':
      return { shop_id: Number(ref.shopDataId) }
    case 'text':
      return { shop_name: ref.shopName, ...(ref.area === null ? {} : { area: ref.area }) }
  }
}

// ── 手元の要約 ───────────────────────────────────────────────────────────────
// 作った・期限を変えた・足した・外した・消した答えを、読み直しを待たずに写す。
// 写す前に始めた読み直しの答え(古い)が後から届いても、写した物を戻さない。写した後に始めた読み直しの答えが入ったら、そちらを正にする。

type TempLocal<T> = {
  /** 写した時までに始めた読み直しの数。この番号以下の読み直しは、写した物を知らない。 */
  readonly at: number
  /** null は消した物。 */
  readonly value: T | null
}

export type TempLists<T extends { readonly id: string }> = {
  /** 画面に出す要約(作った順)。2 個の上限もこれで数える。 */
  readonly lists: readonly T[]
  /** 始めた読み直しの数。 */
  readonly started: number
  /** 一番後に受けた答えの、読み直しの番号。 */
  readonly applied: number
  readonly local: Readonly<Record<string, TempLocal<T>>>
}

export function initTempLists<T extends { readonly id: string }>(lists: readonly T[]): TempLists<T> {
  return { lists, started: 0, applied: 0, local: {} }
}

/** 読み直しを始める。返した番号を、答えを受ける `applyTempRead` に渡す。 */
export function startTempRead<T extends { readonly id: string }>(
  state: TempLists<T>,
): { readonly state: TempLists<T>; readonly read: number } {
  const read = state.started + 1
  return { state: { ...state, started: read }, read }
}

/** 作った・変えた一時リストを写す(同じ id が在れば置き換え、無ければ後ろに足す)。 */
export function putTempList<T extends { readonly id: string }>(state: TempLists<T>, list: T): TempLists<T> {
  const known = state.lists.some(({ id }) => id === list.id)
  return {
    ...state,
    lists: known ? state.lists.map((other) => (other.id === list.id ? list : other)) : [...state.lists, list],
    local: { ...state.local, [list.id]: { at: state.started, value: list } },
  }
}

/** 消した一時リストを写す。 */
export function removeTempList<T extends { readonly id: string }>(state: TempLists<T>, id: string): TempLists<T> {
  return {
    ...state,
    lists: state.lists.filter((list) => list.id !== id),
    local: { ...state.local, [id]: { at: state.started, value: null } },
  }
}

/** 読み直しの答えを受ける。後に始めた読み直しの答えをもう受けていれば、捨てる。 */
export function applyTempRead<T extends { readonly id: string }>(
  state: TempLists<T>,
  read: number,
  answer: readonly T[],
): TempLists<T> {
  if (read <= state.applied) return state
  const local = Object.fromEntries(Object.entries(state.local).filter(([, { at }]) => at >= read))
  const answered = new Set(answer.map(({ id }) => id))
  const lists = answer.flatMap((list) => {
    const mine = local[list.id]
    if (mine === undefined) return [list]
    return mine.value === null ? [] : [mine.value]
  })
  for (const { value } of Object.values(local)) if (value !== null && !answered.has(value.id)) lists.push(value)
  return { ...state, lists, applied: read, local }
}

/**
 * 作る往復が時間切れになった後に読み直した一覧から、届かなかった答えの一時リストを探す。
 * 送る前に無く(`knownIds`)、名前と店の数が同じ物が、ちょうど 1 つの時だけその id。別の端末で作った別の中身の物を送らないため、迷う時は null。
 */
export function findTimedOutTemp(
  knownIds: readonly string[],
  sent: { readonly name: string; readonly placeCount: number },
  lists: readonly { readonly id: string; readonly name: string; readonly placeCount: number }[],
): string | null {
  const parsed = listNameSchema.safeParse(sent.name)
  if (!parsed.success) return null
  const name = parsed.data
  const found = lists.filter(
    (list) => !knownIds.includes(list.id) && list.name === name && list.placeCount === sent.placeCount,
  )
  return found.length === 1 ? (found[0]?.id ?? null) : null
}

// ── 期限の字 ──────────────────────────────────────────────────────────────────

/** 日本標準時と UTC の差(夏時間は無い)。端末の時刻帯は読まない。 */
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** 辞書の `web.sharedList.temp.date` に入れる値。`month` は ja が数、en が月の略称。 */
export type TempDateParts = { readonly month: string; readonly day: string; readonly time: string }

/**
 * 期限などの日時の字。ja「1月28日 20:00」・en「Jan 28, 20:00」(日本時間。期限は最長 90 日先なので年は出さない)。
 * ISO 8601 の字か時刻(ミリ秒)を受け、読めない値は空の字。`fill` は辞書の `temp.date` に値を入れる関数(web は next-intl の `t`、iPhone は `fill`)。
 * 「まで」は辞書の `temp.until`。
 */
export function formatTempDate(
  value: string | number,
  locale: 'ja' | 'en',
  fill: (parts: TempDateParts) => string,
): string {
  const ms = typeof value === 'number' ? value : Date.parse(value)
  const date = new Date(ms + JAPAN_OFFSET_MS)
  if (Number.isNaN(date.getTime())) return ''
  const two = (part: number) => String(part).padStart(2, '0')
  const month = date.getUTCMonth()
  return fill({
    month: locale === 'ja' ? String(month + 1) : (MONTHS_EN[month] ?? ''),
    day: String(date.getUTCDate()),
    time: `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}`,
  })
}
