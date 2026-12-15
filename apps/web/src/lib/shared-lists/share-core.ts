/**
 * 一時リスト(共有のリスト)を作る・止める核(Server Action `createSharedList`・`deleteSharedList` が同じ手順を通る)。`list-core.ts` の写し。
 *
 * 順序に意味がある: **shared の Zod → `getUser()`(偽なら `unauthenticated` を返し何も書かない)→ `sharedListsOpen()`(偽なら DB に
 * 触れず `failed`)→ `openDb()` → DB**。`sharedListsOpen` は DB の `shared_lists_open()`(規約 2・ポリシー 5 に同意した人にだけ真)。
 * DB の門(restrictive policy)が本体で、これは同意していない人の要求を DB の手前で返すだけ。
 * `getUser` は署名・iss・aud・期限を検証した ID トークンの `sub` を返す物(`getVerifiedUser`)。client から来た ID は
 * 店の行を指すためだけに使い、持ち主の判定には使わない(持ち主は DB の関数が JWT の `sub` から決める。RPC の引数に利用者の ID を入れない)。
 *
 * 作る: DB の関数 `create_shared_list` を 1 回呼ぶ(親の行と店の行が 1 つのトランザクション。途中の失敗は全部戻り、空のリストは残らない)。
 * リンクの値と期限は DB が決める(期限は日数だけを送り、DB が作った時刻から数える)。上限(1 人 2 個)は DB のトリガー(SQLSTATE 54000)で、先に数えない。
 * 値の import は shared の Zod だけ。DB・cookie は依存として受ける。Google を呼ばない。
 */
import { createSharedListInputSchema, deleteSharedListInputSchema } from '@harema/shared/validations'

/** `create_shared_list` の戻り(リンクの値と、DB が数えた期限)。 */
export type SharedListRowData = { id: string; token: string; expires_at: string }

/** `create_shared_list` の失敗。`code` は PostgREST の SQLSTATE(上限のトリガーは `54000`)。 */
export type CreateSharedListDbResult = { ok: true; row: SharedListRowData } | { ok: false; code: string | null }

export type SharedListDeps = {
  /** `items` の順が位置(0 から)。`memo` は文字を除いた後の値か null。 */
  createSharedList: (args: {
    name: string
    days: number
    items: { savedPlaceId: string; memo: string | null }[]
  }) => Promise<CreateSharedListDbResult>
  /** 0 行でも `ok`(既に無い)。`userId` は検証済みの `sub`(`.eq('user_id', userId)`)。 */
  deleteSharedList: (args: { userId: string; sharedListId: string }) => Promise<{ ok: boolean }>
}

export type SharedListCoreEnv = {
  getUser: () => Promise<{ id: string } | null>
  /** 一時リストを作る・止めてよいか(DB の `shared_lists_open()`)。失敗・判定不能は false。`getUser` が通った後・`openDb` の前に見る。 */
  sharedListsOpen: () => Promise<boolean>
  /** 要求ごとの DB の依存。`getUser` と `sharedListsOpen` が通った後にだけ呼ぶ。 */
  openDb: () => Promise<SharedListDeps> | SharedListDeps
}

type Failure = 'invalid_input' | 'unauthenticated' | 'failed'

export type CreateSharedListResult =
  | { ok: true; list: SharedListRowData }
  | { ok: false; reason: Failure | 'limit' }
export type DeleteSharedListResult = { ok: true } | { ok: false; reason: Failure }

/** 上限のトリガー(`private.shared_lists_before_insert`)の SQLSTATE。 */
const SHARED_LIST_LIMIT_SQLSTATE = '54000'

export async function runCreateSharedList(input: unknown, env: SharedListCoreEnv): Promise<CreateSharedListResult> {
  const parsed = createSharedListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  if (!(await env.sharedListsOpen())) return { ok: false, reason: 'failed' }
  const db = await env.openDb()
  const created = await db.createSharedList({
    name: parsed.data.name,
    days: parsed.data.days,
    items: parsed.data.items.map((item) => ({ savedPlaceId: item.savedPlaceId, memo: item.memo })),
  })
  if (!created.ok) {
    return { ok: false, reason: created.code === SHARED_LIST_LIMIT_SQLSTATE ? 'limit' : 'failed' }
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
