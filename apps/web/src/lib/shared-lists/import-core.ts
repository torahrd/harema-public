/**
 * 共有のリストの一括保存の核(Server Action `importSharedList`)。
 *
 * 順序: **shared の Zod(token)→ `getUser()`(偽なら `unauthenticated`・DB に触れない)→ `openDb()` → DB の `import_shared_list`**。
 * client から来た ID は使わない(token だけ)。持ち主は DB が JWT の `sub` から決める。結果は `added`・`already` の数だけ返す。
 * 一括保存は同意の門(`share_ok`)を要らない(受け手は同意の取り直しの前でも自分の保存に足せる。自分の行だけを足す)。
 * Google を呼ばない(Place Details・places の書込・admin client を import しない)。値の import は shared の Zod だけ。
 */
import { importSharedListInputSchema } from '@harema/shared/validations'

/** DB の関数の結果。`unavailable` は SQLSTATE P0002(期限・停止・誤りを区別しない)。 */
export type ImportSharedListDbResult =
  | { ok: true; added: number; already: number }
  | { ok: false; unavailable: boolean }

export type ImportSharedListDeps = {
  importSharedList: (args: { token: string }) => Promise<ImportSharedListDbResult>
}

export type ImportCoreEnv = {
  getUser: () => Promise<{ id: string } | null>
  /** 要求ごとの DB の依存。`getUser` が通った後にだけ呼ぶ。 */
  openDb: () => Promise<ImportSharedListDeps> | ImportSharedListDeps
}

export type ImportSharedListResult =
  | { ok: true; added: number; already: number }
  | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'unavailable' | 'failed' }

export async function runImportSharedList(input: unknown, env: ImportCoreEnv): Promise<ImportSharedListResult> {
  const parsed = importSharedListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  const db = await env.openDb()
  const result = await db.importSharedList({ token: parsed.data.token })
  if (!result.ok) return { ok: false, reason: result.unavailable ? 'unavailable' : 'failed' }
  return { ok: true, added: result.added, already: result.already }
}
