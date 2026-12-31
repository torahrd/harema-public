/**
 * 一時リスト(共有のリスト)を作る・止める核(Server Action `createSharedList`・`deleteSharedList` が同じ手順を通る)。`list-core.ts` の写し。
 *
 * 順序に意味がある: **shared の Zod → `getUser()`(偽なら `unauthenticated` を返し何も書かない)→ `sharedListsOpen()`(偽なら DB に
 * 触れず `failed`)→ `resolvePlace()`(保存していない店がある時だけ)→ `openDb()` → DB**。`sharedListsOpen` は DB の `shared_lists_open()`(規約 2・ポリシー 5 に同意した人にだけ真)。
 * DB の門(restrictive policy)が本体で、これは同意していない人の要求を DB の手前で返すだけ。
 * `getUser` は署名・iss・aud・期限を検証した ID トークンの `sub` を返す物(`getVerifiedUser`)。client から来た ID は
 * 店の行を指すためだけに使い、持ち主の判定には使わない(持ち主は DB の関数が JWT の `sub` から決める。RPC の引数に利用者の ID を入れない)。
 *
 * 店は 4 種(`tempPlaceRefSchema`)。店データの候補と書いた字のままの店は、確かめずに `tempDbPlace` の形で渡す(番号・名前・同意は DB が見る)。
 * Google の候補(検索・共有から入れる保存していない店)は、`resolvePlace(googlePlaceId)`(Server Action では `lib/places/resolve-place.ts`。門と同意の確かめは
 * その中で Places の前に行う)が実在を確かめて places の行にし、その `placeId`(`places.id`)を `create_shared_list` に `{place_id, memo}` で渡す。
 * 同じ `placeId` になった店は 1 つにする(先の物を残す)。`saved_places` には書かない。保存した店は `{saved_place_id, memo}`(今のまま)。
 *
 * 作る: DB の関数 `create_shared_list` を 1 回呼ぶ(親の行と店の行が 1 つのトランザクション。途中の失敗は全部戻り、空のリストは残らない)。
 * リンクの値と期限は DB が決める(期限は日数だけを送り、DB が作った時刻から数える)。上限(1 人 2 個)は DB のトリガー(SQLSTATE 54000)で、先に数えない。
 * 値の import は shared だけ。DB・cookie は依存として受ける。Google を呼ばない。
 */
import { tempDbPlace, type TempDbPlace } from '@harema/shared/memo'
import { createTempListInputSchema, deleteSharedListInputSchema } from '@harema/shared/validations'

/** `create_shared_list` の戻り(リンクの値と、DB が数えた期限)。 */
export type SharedListRowData = { id: string; token: string; expires_at: string }

/** `create_shared_list` の失敗。`code` は PostgREST の SQLSTATE(上限のトリガーは `54000`・同意が足りない店の行は RLS の `42501`)。DB の答えが届かなかった時は null。 */
export type CreateSharedListDbResult = { ok: true; row: SharedListRowData } | { ok: false; code: string | null }

/** 作る時の店 1 つ(`create_shared_list` の `p_items` の 1 要素)。 */
export type SharedListCreateItem = TempDbPlace & { memo: string | null }

/**
 * 保存していない店の実在の確かめの結果(`lib/places/resolve-place.ts`)。
 * `closed` = 入口の門が閉じている・読めない / `consent_required` = 今の改定に未同意 / `place_unavailable` = 店が実在しない・取れない。
 */
export type ResolvePlaceResult =
  | { ok: true; placeId: string }
  | { ok: false; reason: 'closed' | 'consent_required' | 'place_unavailable' }

export type SharedListDeps = {
  /** `items` の順が位置(0 から)。`memo` は文字を除いた後の値か null。 */
  createSharedList: (args: {
    name: string
    days: number
    items: SharedListCreateItem[]
  }) => Promise<CreateSharedListDbResult>
  /** 0 行でも `ok`(既に無い)。`userId` は検証済みの `sub`(`.eq('user_id', userId)`)。 */
  deleteSharedList: (args: { userId: string; sharedListId: string }) => Promise<{ ok: boolean }>
}

export type SharedListCoreEnv = {
  getUser: () => Promise<{ id: string } | null>
  /** 一時リストを作る・止めてよいか(DB の `shared_lists_open()`)。失敗・判定不能は false。`getUser` が通った後・`openDb` の前に見る。 */
  sharedListsOpen: () => Promise<boolean>
  /**
   * 保存していない店の実在の確かめ(保存していない店がある時だけ・1 店ずつ・先の失敗で止める)。`getUser` と `sharedListsOpen` が通った後・`openDb` の前に呼ぶ。
   * 門と同意の確かめは、実体(`resolve-place.ts`)が Places の前に行う。
   */
  resolvePlace: (googlePlaceId: string) => Promise<ResolvePlaceResult>
  /** 要求ごとの DB の依存。`getUser` と `sharedListsOpen` が通った後にだけ呼ぶ。 */
  openDb: () => Promise<SharedListDeps> | SharedListDeps
}

type Failure = 'invalid_input' | 'unauthenticated' | 'failed'

/** `timeout` は、DB の答えが届かなかった時(作れているかもしれない)。 */
export type CreateSharedListResult =
  | { ok: true; list: SharedListRowData }
  | { ok: false; reason: Failure | 'limit' | 'closed' | 'consent_required' | 'place_unavailable' | 'timeout' }
export type DeleteSharedListResult = { ok: true } | { ok: false; reason: Failure }

/** 上限のトリガー(`private.shared_lists_before_insert`)の SQLSTATE。 */
const SHARED_LIST_LIMIT_SQLSTATE = '54000'
/** RLS の拒否(その店を入れる同意が足りない人)。 */
const RLS_DENIED_SQLSTATE = '42501'

export async function runCreateSharedList(input: unknown, env: SharedListCoreEnv): Promise<CreateSharedListResult> {
  const parsed = createTempListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  if (!(await env.sharedListsOpen())) return { ok: false, reason: 'failed' }
  // 保存していない店だけ実在を確かめる(先の失敗で止め、後の店の Places は呼ばない)。同じ placeId は 1 つ(先の物を残す)。
  const items: SharedListCreateItem[] = []
  const seenPlaceIds = new Set<string>()
  for (const item of parsed.data.items) {
    let placeId: string | null = null
    if (item.kind === 'unsaved') {
      const resolved = await env.resolvePlace(item.googlePlaceId)
      if (!resolved.ok) return { ok: false, reason: resolved.reason }
      if (seenPlaceIds.has(resolved.placeId)) continue
      seenPlaceIds.add(resolved.placeId)
      placeId = resolved.placeId
    }
    const place = tempDbPlace(item, placeId)
    if (place === null) return { ok: false, reason: 'failed' }
    items.push({ ...place, memo: item.memo })
  }
  const db = await env.openDb()
  const created = await db.createSharedList({ name: parsed.data.name, days: parsed.data.days, items })
  if (!created.ok) {
    if (created.code === SHARED_LIST_LIMIT_SQLSTATE) return { ok: false, reason: 'limit' }
    if (created.code === null) return { ok: false, reason: 'timeout' }
    return { ok: false, reason: created.code === RLS_DENIED_SQLSTATE ? 'consent_required' : 'failed' }
  }
  return { ok: true, list: created.row }
}

export async function runDeleteSharedList(input: unknown, env: SharedListCoreEnv): Promise<DeleteSharedListResult> {
  const parsed = deleteSharedListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  if (!(await env.sharedListsOpen())) return { ok: false, reason: 'failed' }
  const db = await env.openDb()
  const result = await db.deleteSharedList({ userId: user.id, sharedListId: parsed.data.sharedListId })
  return result.ok ? { ok: true } : { ok: false, reason: 'failed' }
}
