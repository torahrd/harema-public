/**
 * メモの一覧の行と、並べ方・絞り方・分け方の計算(react・DB の型は import しない)。web と iPhone が同じ答えにするための正本。
 * 出どころ: harema#454。
 */
import { LIST_NAME_MAX_LENGTH, type SavedPlaceStatus } from '../constants'
import { PIN_SWATCHES } from '../pin-colors'
import { listNameSchema } from '../validations/list'
import { hasForbiddenUsernameCharacter } from '../validations/username'

export type MemoPosition = { readonly lat: number; readonly lng: number }

/** 一覧・地図の 1 行。メモと出典は入れない(店の画面を開いた時に、その店の行から読む)。 */
export type MemoRow = {
  /** `saved_places.id` */
  readonly id: string
  readonly status: SavedPlaceStatus
  /** ISO 8601 */
  readonly createdAt: string
  /** Google の店と結べていない店(名前だけで書いた店など)は null。 */
  readonly googlePlaceId: string | null
  /** 店データの番号。店データの店でなければ null。候補がもう保存した店かを見分けるために持つ。 */
  readonly shopDataId: string | null
  readonly position: MemoPosition | null
  readonly listIds: readonly string[]
  /** null = 名前を持っていない今までの店。Google の店名を都度出す(保存しない)。 */
  readonly shopName: string | null
  readonly genre: string | null
  readonly area: string | null
}

/** リストの列のうち、メモの画面が使う物(web の `ListChoice` と同じ形)。 */
export type MemoList = {
  readonly id: string
  readonly name: string
  readonly icon: string | null
  readonly color: string | null
  readonly created_at: string
}

/** 書く行を出す所。`afterId` の行のすぐ下(null は一覧の頭)に、`status` の店として書き足す。 */
export type MemoWriteAt = { readonly afterId: string | null; readonly status: SavedPlaceStatus }

export type MemoSort = 'newest' | 'oldest' | 'near' | 'area' | 'genre'

/** 並べ替えの選択肢の並び。先頭が既定。 */
export const MEMO_SORTS: readonly MemoSort[] = ['newest', 'oldest', 'near', 'area', 'genre']

// ── DB の行から ───────────────────────────────────────────────────────────────

/**
 * `saved_places` を読んだ 1 行のうち、一覧の行に使う列。web の page と iPhone の読み取りが同じ形を渡す。
 * 店の名前などの列は、読む側が select に足すまで省ける(無い列は null として扱う)。
 */
export type MemoSavedPlace = {
  readonly id: string
  readonly status: SavedPlaceStatus
  readonly created_at: string
  readonly shop_id?: number | null
  readonly shop_name?: string | null
  readonly genre?: string | null
  readonly area?: string | null
  readonly shop_latitude?: number | null
  readonly shop_longitude?: number | null
  /** 店データの店と、名前だけで書いた店は null。 */
  readonly places: {
    readonly google_place_id: string
    readonly latitude: number | null
    readonly longitude: number | null
  } | null
}

function positionOf(lat: number | null | undefined, lng: number | null | undefined): MemoPosition | null {
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null
}

/** DB の行を一覧の行にする。`places` の無い行も残す。店の座標は、店データの物を `places` の物より先に使う。 */
export function toMemoRows(saved: readonly MemoSavedPlace[]): MemoRow[] {
  return saved.map((row) => ({
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    googlePlaceId: row.places?.google_place_id ?? null,
    shopDataId: typeof row.shop_id === 'number' ? String(row.shop_id) : null,
    position:
      positionOf(row.shop_latitude, row.shop_longitude) ?? positionOf(row.places?.latitude, row.places?.longitude),
    listIds: [],
    shopName: row.shop_name ?? null,
    genre: row.genre ?? null,
    area: row.area ?? null,
  }))
}

/** 行に、入っているリストを付ける(`membership` は店の id → リストの id)。 */
export function withLists(
  rows: readonly MemoRow[],
  membership: ReadonlyMap<string, readonly string[]>,
): MemoRow[] {
  return rows.map((row) => ({ ...row, listIds: membership.get(row.id) ?? [] }))
}

/** 候補か地図の店が、もう保存した店か。保存した店ならその行(重ねて保存せず、その店を開くため)。 */
export function findSavedRow(
  rows: readonly MemoRow[],
  shop: { readonly googlePlaceId: string | null; readonly shopDataId: string | null },
): MemoRow | undefined {
  return rows.find(
    (row) =>
      (shop.shopDataId !== null && row.shopDataId === shop.shopDataId) ||
      (shop.googlePlaceId !== null && row.googlePlaceId === shop.googlePlaceId),
  )
}

// ── リストの色 ───────────────────────────────────────────────────────────────

function time(value: string): number {
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? 0 : ms
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** リストを作った順に並べる(タブ・線・リストの並びが同じ順になるように、画面はこれを通す)。 */
export function sortMemoLists<T extends { id: string; created_at: string }>(lists: readonly T[]): T[] {
  return [...lists].sort((a, b) => time(a.created_at) - time(b.created_at) || byId(a, b))
}

/**
 * 場所の前の線の色。入っているリストを作った順に 1 つずつ(1 本の線を等分して塗る)。
 * null は「薄い字の色で塗る」= 色を選んでいないリスト。どのリストにも入っていない店は `[null]`(薄い字の色の 1 本)。
 */
export function lineColors(listIds: readonly string[], lists: readonly MemoList[]): (string | null)[] {
  const member = new Set(listIds)
  const colors = sortMemoLists(lists)
    .filter((list) => member.has(list.id))
    .map((list) => list.color)
  return colors.length === 0 ? [null] : colors
}

// ── リストを作る・直す ───────────────────────────────────────────────────────

/** リストの画面で書いている物。`color` の null は「色を選んでいない」(今まで色を付けていないリスト)。 */
export type MemoListEdit = { readonly name: string; readonly color: string | null }

/** 画面を開いた時の値。作る時の色は、まだ使っていない初めの色(全部使っていれば先頭)。 */
export function startListEdit(list: MemoList | null, lists: readonly MemoList[]): MemoListEdit {
  if (list !== null) return { name: list.name, color: list.color }
  const used = new Set(lists.map((item) => item.color?.toUpperCase()))
  return { name: '', color: PIN_SWATCHES.find((color) => !used.has(color)) ?? PIN_SWATCHES[0] ?? null }
}

/**
 * 名前の欄の字から、受け口が拒む見えない字(貼った字に混じる)を落とし、入る長さ(コードポイント)で切る。
 * 残すと、何度「決定」を押しても保存できず、理由も見えない。
 */
export function cutListName(value: string): string {
  return Array.from(value.replace(/\t/g, ' '))
    .filter((character) => !hasForbiddenUsernameCharacter(character))
    .slice(0, LIST_NAME_MAX_LENGTH)
    .join('')
}

export type MemoListSave =
  /** 名前が空(空白だけも)。 */
  | { readonly kind: 'empty' }
  /** 使えない字が在るなど。 */
  | { readonly kind: 'invalid' }
  | { readonly kind: 'create'; readonly input: { name: string; icon: null; color?: string } }
  | { readonly kind: 'update'; readonly input: { listId: string; name: string; icon: string | null; color?: string } }

/**
 * 「決定」で受け口に渡す入力。アイコンは今の値を渡して保つ。色は変えた時だけ入れる
 * (ピンの色の改定に同意していない人の色の書込は DB が止めるので、名前だけの直しを巻き込まない)。
 */
export function listSaveInput(list: MemoList | null, edit: MemoListEdit): MemoListSave {
  if (edit.name.trim() === '') return { kind: 'empty' }
  const name = listNameSchema.safeParse(edit.name)
  if (!name.success) return { kind: 'invalid' }
  const color = edit.color === null || edit.color === (list?.color ?? null) ? {} : { color: edit.color }
  if (list === null) return { kind: 'create', input: { name: name.data, icon: null, ...color } }
  return { kind: 'update', input: { listId: list.id, name: name.data, icon: list.icon, ...color } }
}

/**
 * リストを消した後の選び。選んでいたリストを消した時は、同じ順番の次のリスト(無ければ残りの一番後ろ、1 つも無ければ「すべて」)。
 * ほかのリストを消した時は変えない。
 */
export function selectionAfterDelete(
  lists: readonly MemoList[],
  deletedId: string,
  selectedId: string | null,
): string | null {
  if (selectedId !== deletedId) return selectedId
  const sorted = sortMemoLists(lists)
  const at = sorted.findIndex((list) => list.id === deletedId)
  const rest = sorted.filter((list) => list.id !== deletedId)
  return (at === -1 ? undefined : (rest[at] ?? rest.at(-1)))?.id ?? null
}

// ── 絞る・分ける ─────────────────────────────────────────────────────────────

/** 並びに出てくるジャンル(同じ物は 1 つ・読みやすいよう五十音の順)。 */
export function genresOf(rows: readonly MemoRow[]): string[] {
  const found = new Set<string>()
  for (const row of rows) if (row.genre !== null && row.genre !== '') found.add(row.genre)
  return [...found].sort((a, b) => a.localeCompare(b, 'ja'))
}

/** 選んだジャンルのどれかの店だけにする。1 つも選んでいなければ全件。 */
export function filterGenres(rows: readonly MemoRow[], genres: readonly string[]): MemoRow[] {
  if (genres.length === 0) return [...rows]
  return rows.filter((row) => row.genre !== null && genres.includes(row.genre))
}

export type MemoGroups = {
  readonly want: readonly MemoRow[]
  readonly again: readonly MemoRow[]
  readonly noThanks: readonly MemoRow[]
}

/** 一覧の 3 つの固まり(行きたい → また行きたい → もういい)。元の並びを保つ。 */
export function groupMemo(rows: readonly MemoRow[]): MemoGroups {
  return {
    want: rows.filter((row) => row.status === 'want_to_go'),
    again: rows.filter((row) => row.status === 'visit_again'),
    noThanks: rows.filter((row) => row.status === 'no_thanks'),
  }
}

/** 一覧の 1 頁にいま描く行。「もういい」は開いている時だけ。 */
export function shownRows({ want, again, noThanks }: MemoGroups, noThanksOpen: boolean): MemoRow[] {
  return [...want, ...again, ...(noThanksOpen ? noThanks : [])]
}

/** 店名を Google から取る行が 1 つでも在るか(在れば「Google Maps」の印を出す)。取得の途中・失敗では替えない。 */
export function googleNamed(rows: readonly Pick<MemoRow, 'shopName' | 'googlePlaceId'>[]): boolean {
  return rows.some((row) => row.shopName === null && row.googlePlaceId !== null)
}

// ── 距離・並べ替え ────────────────────────────────────────────────────────────

const EARTH_RADIUS_M = 6_371_000

/** 2 点の直線の距離(m)。 */
export function distanceMeters(a: MemoPosition, b: MemoPosition): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** 歩く道のりは直線の 1.3 倍、分速 80 m とみなす(harema#454)。 */
const DETOUR = 1.3
const WALK_M_PER_MIN = 80

/** 徒歩の分(1 分より短い時は 1 分)。 */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round((meters * DETOUR) / WALK_M_PER_MIN))
}

/** 「徒歩圏内だけ」の分。 */
export const WALK_LIMIT_MIN = 15

/** 「徒歩圏内だけ」に残す店か。画面に出す分(端数を丸めた後)で比べるので、「徒歩15分」と出ている店は残る。 */
export function withinWalk(meters: number): boolean {
  return walkMinutes(meters) <= WALK_LIMIT_MIN
}

/** 徒歩圏内の輪と、地図に収める範囲の、直線の半径(m)。店を絞る時は `withinWalk` を使う。 */
export const WALK_LIMIT_M = (WALK_LIMIT_MIN * WALK_M_PER_MIN) / DETOUR

/** これより長く歩く時は、分でなく km で出す。 */
const WALK_LABEL_MAX_MIN = 60

/** 場所の右に出す字の元。「徒歩11分」は `walk`、「約4km」は `km`(直線の距離)。字は辞書が持つ。 */
export type WalkLabel = { readonly kind: 'walk'; readonly minutes: number } | { readonly kind: 'km'; readonly km: number }

export function walkLabel(meters: number): WalkLabel {
  const minutes = walkMinutes(meters)
  if (minutes <= WALK_LABEL_MAX_MIN) return { kind: 'walk', minutes }
  return { kind: 'km', km: Math.max(1, Math.round(meters / 1000)) }
}

function newest(a: MemoRow, b: MemoRow): number {
  return time(b.createdAt) - time(a.createdAt) || byId(a, b)
}

/** 空(null・空の字)を最後に、同じ物をまとめて並べる。 */
function byText(a: string | null, b: string | null): number {
  const left = a ?? ''
  const right = b ?? ''
  if (left === right) return 0
  if (left === '') return 1
  if (right === '') return -1
  return left.localeCompare(right, 'ja')
}

/**
 * 並べ替え。同じ順の物は新しい順。`near` は `here`(今いる所)が無ければ新しい順、場所の無い店は最後。
 * 状態(行きたい・また行きたい・もういい)では分けない。分けるのは `groupMemo`。
 */
export function sortMemo(rows: readonly MemoRow[], sort: MemoSort, here: MemoPosition | null): MemoRow[] {
  const copy = [...rows]
  switch (sort) {
    case 'newest':
      return copy.sort(newest)
    case 'oldest':
      return copy.sort((a, b) => time(a.createdAt) - time(b.createdAt) || byId(a, b))
    case 'area':
      return copy.sort((a, b) => byText(a.area, b.area) || newest(a, b))
    case 'genre':
      return copy.sort((a, b) => byText(a.genre, b.genre) || newest(a, b))
    case 'near': {
      if (here === null) return copy.sort(newest)
      const distance = new Map(
        copy.map((row) => [row.id, row.position === null ? Infinity : distanceMeters(here, row.position)]),
      )
      return copy.sort((a, b) => {
        const left = distance.get(a.id) ?? Infinity
        const right = distance.get(b.id) ?? Infinity
        return left === right ? newest(a, b) : left - right
      })
    }
  }
}
