/**
 * 一時リストを作った人の操作の核(期限・メモ・票の数・店を入れる・外す)。`share-core.ts` と同じ順で、Server Action が呼ぶ。
 *
 * 順序: **shared の Zod → `getUser()`(偽なら `unauthenticated`・何も書かない)→ `sharedListsOpen()`(偽なら DB に触れず `failed`)→
 * `resolvePlace()`(店を入れる時の、保存していない店だけ)→ `openDb()` → DB**。client から来た ID(`sharedListId`・`savedPlaceIds`)は行を指すためだけに使い、持ち主の判定には使わない
 * (持ち主は RLS と DB の関数が JWT の `sub` から決める。RPC・クエリの引数に利用者の ID を入れない)。
 * 期限と店の操作は、期限の過ぎた行・持ち主でない行・無い行を区別せず `gone` にする(理由を区別しない)。
 * 値の import は shared だけ。DB は依存として受ける。Google を呼ばない。
 *
 * ## 店を入れる・外す(計画 §2.1 の 10)の位置(`position`)の振り方
 * DB の制約: 主キー `(shared_list_id, position)`・`position` は 0〜19(CHECK)。同じ店(保存した店・`place_id`・`shop_id` のどれかが同じ)は DB の trigger が飛ばす。
 * - 入れる: 今ある位置を読み、**使われていない位置の若い順(0 から)に、入れる店の順で**割り当てる。
 *   外した後の空き(穴)も再利用する。入れる店が既に入っている店(上の 3 つのどれかが同じ。行を入れた後に番号の付いた保存した店は、今の番号で照らす)なら
 *   そのまま(何もしない・数えない)。入力の中で同じ店になる物も 1 つにする(先の物を残す)。
 *   書いた字のままの店は照らす番号が無いので、番号の無い行の名前と場所の両方が同じなら同じ店とみなす(答えが届かず押し直した時に 2 行にしない)。
 *   今ある数 + 新しく入る数が 20 を超えるなら、何も入れずに `limit`。入れた店のメモは null(後から `updateSharedListMemo`)。
 *   保存していない店は `saved_places` に書かない。同意が足りず RLS が拒んだ(42501)時は `consent_required`。
 * - 外す: 位置で指す。行を消すと、その店の票(`shared_list_votes` は外部キーの cascade)とメモも消える。残りの位置は詰めない
 *   (位置は店の表示の順を決めるだけで、画面の番号は並びの順に振る)。今の店が 1 件なら外さずに `last_place`(画面は 1 件の時に外すボタンを出さないが、
 *   核でも止める。Main の決定)。店が無い位置・期限の過ぎた一時リストは `gone`。
 * - 同じ位置が同時に取られた時(同時の入れる 2 つ)は主キーの違反(23505)で `failed`(DB は壊れない。もう一度押せば入る)。
 * - DB の変更は要らない(RLS の insert・delete・列の権限は 29 本目にある)。
 */
import { SHARED_LIST_PLACES_MAX } from '@harema/shared/constants'
import { tempDbPlace, type TempDbPlace } from '@harema/shared/memo'
import type { ResolvePlaceResult } from './share-core'
import {
  addTempListPlacesInputSchema,
  readSavedPlaceMemosInputSchema,
  removeSharedListPlaceInputSchema,
  setSharedListExpiryInputSchema,
  sharedListVoteCountsInputSchema,
  updateSharedListMemoInputSchema,
} from '@harema/shared/validations'

/** DB の失敗。`code` は SQLSTATE。 */
export type OwnerDbFailure = { ok: false; code: string | null }

/** 店の、重なりを見る番号。保存した店の行は、保存した店の今の番号。`placeId` = `places.id`(Google の番号の無い店は null)・`shopId` = 店データの番号。 */
export type OwnerPlaceIds = { savedPlaceId: string | null; placeId: string | null; shopId: number | null }

/** 重なりを見る番号と、行に書いた名前・場所(書いた字のままの店どうしを照らす)。 */
type OwnerPlaceKeys = OwnerPlaceIds & { shopName: string | null; area: string | null }

/** 一時リストの店の行。`shopName`・`area` は行そのものの字(保存した店の行では null)。 */
export type OwnerPlaceRow = OwnerPlaceKeys & { position: number }

/** 店ごとの票の数と投票者のニックネーム(投票した順)。 */
export type SharedListVoteCount = { position: number; votes: number; voters: string[] }

export type OwnerDeps = {
  /** `rpc('set_shared_list_expiry')`。0 行(期限切れ・持ち主でない・今より前)は P0002。 */
  setExpiry: (args: { sharedListId: string; days: number }) => Promise<{ ok: true; expiresAt: string } | OwnerDbFailure>
  /** RLS 越しの update(`.eq('shared_list_id').eq('position')`)。0 行は `found: false`。 */
  updateMemo: (args: {
    sharedListId: string
    position: number
    memo: string | null
  }) => Promise<{ ok: true; found: boolean } | { ok: false }>
  /** `rpc('shared_list_vote_counts')`。持ち主でない・門が閉じている時は 0 行(= 空の配列)。`voters` は投票した順のニックネーム(0 票は空の配列)。 */
  voteCounts: (args: {
    sharedListId: string
  }) => Promise<{ ok: true; counts: SharedListVoteCount[] } | { ok: false }>
  /** 一時リストが自分の期限の残る物として在るか(`found`)と、入っている店の位置(RLS 越しの select)。 */
  readPlaces: (args: {
    sharedListId: string
  }) => Promise<{ ok: true; found: boolean; places: OwnerPlaceRow[] } | { ok: false }>
  /** 保存した店の番号(RLS 越しの select。自分の行でない・消えた店は返らない)。入れる店の重なりを除くために使う。 */
  readSavedPlaceRefs: (args: {
    savedPlaceIds: string[]
  }) => Promise<{ ok: true; refs: { savedPlaceId: string; placeId: string | null; shopId: number | null }[] } | { ok: false }>
  /** RLS 越しの insert(1 回)。同意が足りない店の行は RLS が拒む(42501)。`added` は入った行の数(DB が飛ばした店は数えない)。 */
  insertPlaces: (args: {
    sharedListId: string
    rows: { position: number; place: TempDbPlace }[]
  }) => Promise<{ ok: true; added: number } | OwnerDbFailure>
  /** 保存した店の普段のメモ(RLS 越しの select。メモが無い・自分の行でない店は返らない)。 */
  readSavedMemos: (args: {
    savedPlaceIds: string[]
  }) => Promise<{ ok: true; memos: { savedPlaceId: string; memo: string }[] } | { ok: false }>
  /** RLS 越しの delete。0 行は `found: false`。 */
  deletePlace: (args: { sharedListId: string; position: number }) => Promise<{ ok: true; found: boolean } | { ok: false }>
}

export type OwnerCoreEnv = {
  getUser: () => Promise<{ id: string } | null>
  /** `shared_lists_open()`。失敗・判定不能は false。`getUser` が通った後・`openDb` の前に見る。 */
  sharedListsOpen: () => Promise<boolean>
  /** 保存していない店の実在の確かめ(店を入れる時の、保存していない店だけ・1 店ずつ・先の失敗で止める)。門と同意の確かめは実体が Places の前に行う。 */
  resolvePlace: (googlePlaceId: string) => Promise<ResolvePlaceResult>
  openDb: () => Promise<OwnerDeps> | OwnerDeps
}

type Failure = 'invalid_input' | 'unauthenticated' | 'failed'

export type SetSharedListExpiryResult = { ok: true; expiresAt: string } | { ok: false; reason: Failure | 'gone' }
export type UpdateSharedListMemoResult = { ok: true } | { ok: false; reason: Failure | 'gone' }
export type SharedListVoteCountsResult =
  | { ok: true; counts: SharedListVoteCount[] }
  | { ok: false; reason: Failure }
export type AddSharedListPlacesResult =
  | { ok: true; added: number }
  | { ok: false; reason: Failure | 'gone' | 'limit' | 'closed' | 'consent_required' | 'place_unavailable' }
export type RemoveSharedListPlaceResult = { ok: true } | { ok: false; reason: Failure | 'gone' | 'last_place' }
export type ReadSavedPlaceMemosResult =
  | { ok: true; memos: { savedPlaceId: string; memo: string }[] }
  | { ok: false; reason: Failure }

const UNAVAILABLE_SQLSTATE = 'P0002'
/** RLS の拒否(その店を入れる同意が足りない人)。 */
const RLS_DENIED_SQLSTATE = '42501'

/** 共通の門(getUser → open)。通らなければ失敗の結果。 */
async function admit(env: OwnerCoreEnv): Promise<{ ok: true } | { ok: false; reason: 'unauthenticated' | 'failed' }> {
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  if (!(await env.sharedListsOpen())) return { ok: false, reason: 'failed' }
  return { ok: true }
}

/** 共通の入口(getUser → open → openDb)。通らなければ失敗の結果、通れば DB の依存。 */
async function enter(
  env: OwnerCoreEnv,
): Promise<{ ok: true; db: OwnerDeps } | { ok: false; reason: 'unauthenticated' | 'failed' }> {
  const admitted = await admit(env)
  if (!admitted.ok) return admitted
  return { ok: true, db: await env.openDb() }
}

/** 期限を変える(日数は作った時刻から数える。DB の関数が数える)。 */
export async function runSetSharedListExpiry(input: unknown, env: OwnerCoreEnv): Promise<SetSharedListExpiryResult> {
  const parsed = setSharedListExpiryInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const entered = await enter(env)
  if (!entered.ok) return entered
  const result = await entered.db.setExpiry({ sharedListId: parsed.data.sharedListId, days: parsed.data.days })
  if (!result.ok) return { ok: false, reason: result.code === UNAVAILABLE_SQLSTATE ? 'gone' : 'failed' }
  return { ok: true, expiresAt: result.expiresAt }
}

/** 店ごとの専用のメモを直す(`memo` は文字を除いた値か null = 消す)。 */
export async function runUpdateSharedListMemo(input: unknown, env: OwnerCoreEnv): Promise<UpdateSharedListMemoResult> {
  const parsed = updateSharedListMemoInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const entered = await enter(env)
  if (!entered.ok) return entered
  const { sharedListId, position, memo } = parsed.data
  const result = await entered.db.updateMemo({ sharedListId, position, memo })
  if (!result.ok) return { ok: false, reason: 'failed' }
  return result.found ? { ok: true } : { ok: false, reason: 'gone' }
}

/** 店ごとの票の数と投票者のニックネーム(0 票の店を含む)。持ち主でない・門が閉じている時は空の配列(一時リストの有無は詳細の読みが決める)。 */
export async function runReadSharedListVoteCounts(
  input: unknown,
  env: OwnerCoreEnv,
): Promise<SharedListVoteCountsResult> {
  const parsed = sharedListVoteCountsInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const entered = await enter(env)
  if (!entered.ok) return entered
  const result = await entered.db.voteCounts({ sharedListId: parsed.data.sharedListId })
  return result.ok ? { ok: true, counts: result.counts } : { ok: false, reason: 'failed' }
}

const hasNoIds = (place: OwnerPlaceIds): boolean =>
  place.savedPlaceId === null && place.placeId === null && place.shopId === null

/** 書いた字のままの店どうしで、名前と場所が同じか(下書きの中の重なり `tempPlaceRefKey` と同じ決まり)。 */
const isSameText = (a: OwnerPlaceKeys, b: OwnerPlaceKeys): boolean =>
  hasNoIds(a) && hasNoIds(b) && a.shopName !== null && a.shopName === b.shopName && a.area === b.area

const isSameShop = (a: OwnerPlaceKeys, b: OwnerPlaceKeys): boolean =>
  isSameText(a, b) ||
  (a.savedPlaceId !== null && a.savedPlaceId === b.savedPlaceId) ||
  (a.placeId !== null && a.placeId === b.placeId) ||
  (a.shopId !== null && a.shopId === b.shopId)

/** 店(4 種)を、作った後の一時リストへ入れる(位置の振り方は冒頭)。 */
export async function runAddSharedListPlaces(input: unknown, env: OwnerCoreEnv): Promise<AddSharedListPlacesResult> {
  const parsed = addTempListPlacesInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const admitted = await admit(env)
  if (!admitted.ok) return admitted
  const { sharedListId, items } = parsed.data
  // 保存していない店だけ実在を確かめる(先の失敗で止め、後の店の Places は呼ばない)。
  const resolved = new Map<string, string>()
  for (const item of items) {
    if (item.kind !== 'unsaved') continue
    const result = await env.resolvePlace(item.googlePlaceId)
    if (!result.ok) return { ok: false, reason: result.reason }
    resolved.set(item.googlePlaceId, result.placeId)
  }
  const db = await env.openDb()
  const current = await db.readPlaces({ sharedListId })
  if (!current.ok) return { ok: false, reason: 'failed' }
  if (!current.found) return { ok: false, reason: 'gone' }
  const savedInList = new Set(current.places.flatMap((place) => (place.savedPlaceId === null ? [] : [place.savedPlaceId])))
  // 保存した店の番号(重なりを除くため)。既に入っている保存した店は読まない。
  const savedToRead = items.flatMap((item) =>
    item.kind === 'saved' && !savedInList.has(item.savedPlaceId) ? [item.savedPlaceId] : [],
  )
  const savedOf = new Map<string, OwnerPlaceIds>()
  if (savedToRead.length > 0) {
    const refs = await db.readSavedPlaceRefs({ savedPlaceIds: savedToRead })
    if (!refs.ok) return { ok: false, reason: 'failed' }
    for (const ref of refs.refs) savedOf.set(ref.savedPlaceId, ref)
  }
  const fresh: TempDbPlace[] = []
  const taken: OwnerPlaceKeys[] = [...current.places]
  for (const item of items) {
    if (item.kind === 'saved' && savedInList.has(item.savedPlaceId)) continue
    const placeId = item.kind === 'unsaved' ? (resolved.get(item.googlePlaceId) ?? null) : null
    const ids: OwnerPlaceIds | undefined =
      item.kind === 'saved'
        ? savedOf.get(item.savedPlaceId)
        : { savedPlaceId: null, placeId, shopId: item.kind === 'shop' ? Number(item.shopDataId) : null }
    const place = tempDbPlace(item, placeId)
    // 自分の保存した店として読めない(他人の行・消えた行)。書かずに失敗(RLS も同じく拒む)
    if (ids === undefined || place === null) return { ok: false, reason: 'failed' }
    const { shopName, area } = item.kind === 'text' ? item : { shopName: null, area: null }
    const keys: OwnerPlaceKeys = { ...ids, shopName, area }
    if (taken.some((other) => isSameShop(other, keys))) continue
    taken.push(keys)
    fresh.push(place)
  }
  if (fresh.length === 0) return { ok: true, added: 0 }
  if (current.places.length + fresh.length > SHARED_LIST_PLACES_MAX) return { ok: false, reason: 'limit' }
  const used = new Set(current.places.map((place) => place.position))
  const free: number[] = []
  for (let position = 0; position < SHARED_LIST_PLACES_MAX && free.length < fresh.length; position += 1) {
    if (!used.has(position)) free.push(position)
  }
  if (free.length < fresh.length) return { ok: false, reason: 'limit' }
  const inserted = await db.insertPlaces({
    sharedListId,
    rows: fresh.map((place, index) => ({ position: free[index] ?? 0, place })),
  })
  if (!inserted.ok) return { ok: false, reason: inserted.code === RLS_DENIED_SQLSTATE ? 'consent_required' : 'failed' }
  return { ok: true, added: inserted.added }
}

/** 一時リストから店を外す(票とメモも消える)。今の店が 1 件なら外さない(`last_place`)。 */
export async function runRemoveSharedListPlace(input: unknown, env: OwnerCoreEnv): Promise<RemoveSharedListPlaceResult> {
  const parsed = removeSharedListPlaceInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const entered = await enter(env)
  if (!entered.ok) return entered
  const { db } = entered
  const { sharedListId, position } = parsed.data
  const current = await db.readPlaces({ sharedListId })
  if (!current.ok) return { ok: false, reason: 'failed' }
  if (!current.found || !current.places.some((place) => place.position === position)) return { ok: false, reason: 'gone' }
  if (current.places.length <= 1) return { ok: false, reason: 'last_place' }
  const result = await db.deletePlace({ sharedListId, position })
  if (!result.ok) return { ok: false, reason: 'failed' }
  return result.found ? { ok: true } : { ok: false, reason: 'gone' }
}

/** 送る前の確かめの、店の窓の「保存した店のメモ」。メモの無い店は返らない。画面が `sanitizeSharedListMemo` を通してから欄に入れる。 */
export async function runReadSavedPlaceMemos(input: unknown, env: OwnerCoreEnv): Promise<ReadSavedPlaceMemosResult> {
  const parsed = readSavedPlaceMemosInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const entered = await enter(env)
  if (!entered.ok) return entered
  const result = await entered.db.readSavedMemos({ savedPlaceIds: parsed.data.savedPlaceIds })
  return result.ok ? { ok: true, memos: result.memos } : { ok: false, reason: 'failed' }
}
