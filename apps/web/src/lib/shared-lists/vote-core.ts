/**
 * 一時リストへの投票の核(Server Action `checkVoteNickname`・`voteSharedList`・ログインなし)。
 *
 * 順序: **shared の Zod(token・ニックネーム・操作・位置 0〜19)→ 依存を開く → DB の `shared_list_vote_status` / `shared_list_vote` →
 * 結果を画面の言葉に写す**。
 * - `getVerifiedUser()` を呼ばない(ログインしていても票はアカウントに結び付けない)。`getUser` の依存を持たない。
 * - cookie を読まない・書かない(ブラウザに何も残さない決定。人はニックネームで数える。依存にも cookie の口を持たない)。
 * - ニックネームをログに出さない(この核は `console` を使わない)。
 * - 人の数え方(同じニックネームの照合・100 人の上限)の正本は DB の 1 か所。ここの Zod は送る前の検査だけで、食い違えば DB の 22023 が `failed` になる。
 * - 写し(計画 §6.3):
 *   - 状態: `new`・`voted`(通し番号を出すための `position` つき)・`full`。
 *   - 書き込み: `cast`・`changed`・`unchanged`・`cancelled` → 成功。54000 → `limit`・P0002 → `gone`。
 *     `taken`・`missing`・`no_place`・22023・ほか → `failed`(同じ名前が先に入った・票が既に無かった・店が既に無かった。E13・E14)。
 * - Google を呼ばない。admin client を使わない。値の import は shared の Zod だけ。
 */
import { checkVoteNicknameInputSchema, voteSharedListInputSchema } from '@harema/shared/validations'

/** `shared_list_vote_status` の結果。`code` は SQLSTATE(期限・停止・退会・形の違うリンクは `P0002`・ニックネームの形は `22023`)。 */
export type VoteStatusDbResult =
  | { ok: true; state: 'new' | 'full' }
  | { ok: true; state: 'voted'; position: number }
  | { ok: false; code: string | null }

/** `shared_list_vote` の戻りの文字(DB が返す 7 つ)。 */
export type VoteDbOutcome = 'cast' | 'changed' | 'unchanged' | 'cancelled' | 'taken' | 'missing' | 'no_place'

/** `shared_list_vote` の結果。`code` は SQLSTATE(上限は `54000`・期限・停止・退会は `P0002`)。 */
export type VoteDbResult = { ok: true; outcome: VoteDbOutcome } | { ok: false; code: string | null }

export type VoteDeps = {
  /** anon の client で `rpc('shared_list_vote_status')` を呼ぶ。`nickname` は Zod を通した保存する形。 */
  status: (args: { token: string; nickname: string }) => Promise<VoteStatusDbResult>
  /** anon の client で `rpc('shared_list_vote')` を呼ぶ。`position` は `cast`・`change` だけ(`cancel` は null)。 */
  vote: (args: {
    token: string
    nickname: string
    action: 'cast' | 'change' | 'cancel'
    position: number | null
  }) => Promise<VoteDbResult>
}

export type VoteCoreEnv = {
  /** 要求ごとの DB の依存(anon)。 */
  openDb: () => Promise<VoteDeps> | VoteDeps
}

export type CheckVoteNicknameResult =
  | { ok: true; state: 'new' | 'full' }
  | { ok: true; state: 'voted'; position: number }
  | { ok: false; reason: 'invalid_input' | 'gone' | 'failed' }

/** 成功の `outcome` は操作に合う物だけ(`cast` → `cast`・`change` → `changed` か `unchanged`・`cancel` → `cancelled`)。 */
export type VoteSharedListResult =
  | { ok: true; outcome: 'cast' | 'changed' | 'unchanged' | 'cancelled' }
  | { ok: false; reason: 'invalid_input' | 'limit' | 'gone' | 'failed' }

const VOTE_LIMIT_SQLSTATE = '54000'
const UNAVAILABLE_SQLSTATE = 'P0002'

/** 「次へ」の判定(書き込まない)。 */
export async function runCheckVoteNickname(input: unknown, env: VoteCoreEnv): Promise<CheckVoteNicknameResult> {
  const parsed = checkVoteNicknameInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const db = await env.openDb()
  const result = await db.status({ token: parsed.data.token, nickname: parsed.data.nickname })
  if (!result.ok) return { ok: false, reason: result.code === UNAVAILABLE_SQLSTATE ? 'gone' : 'failed' }
  if (result.state === 'voted') return { ok: true, state: 'voted', position: result.position }
  return { ok: true, state: result.state }
}

/** 投票・変更・取り消し。 */
export async function runVoteSharedList(input: unknown, env: VoteCoreEnv): Promise<VoteSharedListResult> {
  const parsed = voteSharedListInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const data = parsed.data
  const db = await env.openDb()
  const result = await db.vote({
    token: data.token,
    nickname: data.nickname,
    action: data.action,
    position: data.action === 'cancel' ? null : data.position,
  })
  if (!result.ok) {
    if (result.code === VOTE_LIMIT_SQLSTATE) return { ok: false, reason: 'limit' }
    if (result.code === UNAVAILABLE_SQLSTATE) return { ok: false, reason: 'gone' }
    return { ok: false, reason: 'failed' }
  }
  const { outcome } = result
  if (data.action === 'cast' && outcome === 'cast') return { ok: true, outcome }
  if (data.action === 'change' && (outcome === 'changed' || outcome === 'unchanged')) return { ok: true, outcome }
  if (data.action === 'cancel' && outcome === 'cancelled') return { ok: true, outcome }
  return { ok: false, reason: 'failed' }
}
