/**
 * 共有のリストの一括保存の核(Server Action `importSharedList`)。
 *
 * 順序: **shared の Zod(token)→ `getUser()`(偽なら `unauthenticated`・DB に触れない)→ `openDb()` → DB の `import_shared_list`**。
 * client から来た ID は使わない(token だけ)。持ち主は DB が JWT の `sub` から決める。結果は `added`・`already` の数だけ返す。
 * Google の番号の在る店だけなら、受け手は同意の取り直しの前でも自分の保存に足せる。番号の無い店を含む時は、DB が受け手の同意を見る。
 * Google を呼ばない(Place Details・places の書込・admin client を import しない)。値の import は shared の Zod だけ。
 */
import { importSharedListInputSchema } from '@harema/shared/validations'

/**
 * DB の関数の結果。`unavailable` は SQLSTATE P0002(期限・停止・誤りを区別しない)。
 * `consent_required` は、Google の番号の無い店を含む一時リストで、受け手が今の改定に未同意の時(何も書かれない)。
 */
export type ImportSharedListDbResult =
  | { ok: true; added: number; already: number }
  | { ok: false; reason: 'unavailable' | 'consent_required' | 'failed' }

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
  | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'unavailable' | 'consent_required' | 'failed' }

export async function runImportSharedList(input: unknown, env: ImportCoreEnv): Promise<ImportSharedListResult> {
  const parsed = importSharedListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  const db = await env.openDb()
  const result = await db.importSharedList({ token: parsed.data.token })
  // `consent_required` は `failed` に畳まない(画面が、改定のお知らせへ送る)。
  if (!result.ok) return { ok: false, reason: result.reason }
  return { ok: true, added: result.added, already: result.already }
}
