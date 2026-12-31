'use server'

import { resolveUnsavedPlaceInputSchema, sharedListIdSchema } from '@harema/shared/validations'
import { revalidatePath } from 'next/cache'
import { createAnonSupabase, createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { resolveUnsavedPlace as resolvePlaceCore, type ResolvePlaceResult } from '@/lib/places/resolve-place'
import { runImportSharedList, type ImportCoreEnv, type ImportSharedListResult } from '@/lib/shared-lists/import-core'
import {
  runAddSharedListPlaces,
  runReadSavedPlaceMemos,
  runRemoveSharedListPlace,
  runSetSharedListExpiry,
  runUpdateSharedListMemo,
  type AddSharedListPlacesResult,
  type OwnerCoreEnv,
  type ReadSavedPlaceMemosResult,
  type RemoveSharedListPlaceResult,
  type SetSharedListExpiryResult,
  type UpdateSharedListMemoResult,
} from '@/lib/shared-lists/owner-core'
import {
  runCreateSharedList,
  runDeleteSharedList,
  type CreateSharedListResult,
  type DeleteSharedListResult,
  type SharedListCoreEnv,
} from '@/lib/shared-lists/share-core'
import {
  createImportSharedListDeps,
  createOwnerDeps,
  createSharedListDeps,
  createVoteDeps,
  readOwnSharedListDetail,
  readSharedListsOpen,
  readTempListSummaries,
  readVoteCounts,
  type OwnSharedListDetail,
} from '@/lib/shared-lists/share-deps'
import type { TempListSummary } from '@/lib/shared-lists/summary'
import {
  runCheckVoteNickname,
  runVoteSharedList,
  type CheckVoteNicknameResult,
  type VoteCoreEnv,
  type VoteSharedListResult,
} from '@/lib/shared-lists/vote-core'

/**
 * 一時リスト(共有のリスト)の Server Action(作る・止める・期限・メモ・店を入れる・外す・メモの読み・投票の状態の判定・投票・まとめて保存)。順序
 * (shared の Zod → `getVerifiedUser()` → `createUserSupabase()` → DB。投票の 2 つだけログインなし)は核(`lib/shared-lists/*-core.ts`)が持つ。
 * ここは核に依存を渡して結果を返すだけ(`lib/lists/list-core.ts` を使う `app/lists/actions.ts` と同じ形)。
 * Supabase client は要求ごとに作る(module scope に置かない)。admin client は使わない。Google は呼ばない。
 * 結果は投げずに `{ ok, ... }` で返す。
 *
 * メモのアプリが呼ぶ物は `revalidatePath` を呼ばない(`app/memo/memo-list-actions.ts` と同じ)。呼ぶと、答えと一緒に届く頁の書き換えが画面を閉じる時の
 * 履歴の戻りと重なり、同じ画面の項目が 2 つ積まれる(「戻る」が 1 回空振りする)。読み直しは、外枠の `refresh()` が行う。
 *
 * Google を呼ぶのは、保存していない店(検索・共有から入れる店)の実在の確かめだけで、`lib/places/resolve-place.ts` の 1 つの関数(`resolveUnsavedPlace`)を通る
 * (門と同意の確かめを Places の前に行う。この file は `fetchPlaceLocation`・`upsertVerifiedPlace`・admin client を直に import しない)。
 * 作る・入れる Action の核は、その関数を `resolvePlace` の依存として受け取る。
 */

export type {
  AddSharedListPlacesResult,
  CheckVoteNicknameResult,
  CreateSharedListResult,
  DeleteSharedListResult,
  ImportSharedListResult,
  ReadSavedPlaceMemosResult,
  RemoveSharedListPlaceResult,
  SetSharedListExpiryResult,
  UpdateSharedListMemoResult,
  VoteSharedListResult,
}

/** 保存していない店の実在の確かめ(要求ごとの本人の client・RLS の下)。呼ぶ前に `getVerifiedUser()` が通っていること(核が先に通す)。 */
async function resolvePlace(googlePlaceId: string): Promise<ResolvePlaceResult> {
  return await resolvePlaceCore(await createUserSupabase(), googlePlaceId)
}

function shareEnv(): SharedListCoreEnv {
  return {
    getUser: getVerifiedUser,
    sharedListsOpen: async () => await readSharedListsOpen(await createUserSupabase()),
    resolvePlace,
    openDb: async () => createSharedListDeps(await createUserSupabase()),
  }
}

function ownerEnv(): OwnerCoreEnv {
  return {
    getUser: getVerifiedUser,
    sharedListsOpen: async () => await readSharedListsOpen(await createUserSupabase()),
    resolvePlace,
    openDb: async () => createOwnerDeps(await createUserSupabase()),
  }
}

function importEnv(): ImportCoreEnv {
  return {
    getUser: getVerifiedUser,
    openDb: async () => createImportSharedListDeps(await createUserSupabase()),
  }
}

/** 投票: ログインなし(`getVerifiedUser` を呼ばない)・cookie を読まない・書かない・anon の client。ブラウザに何も残さない。 */
function voteEnv(): VoteCoreEnv {
  return {
    openDb: () => createVoteDeps(createAnonSupabase()),
  }
}

export async function createSharedList(input: unknown): Promise<CreateSharedListResult> {
  return await runCreateSharedList(input, shareEnv())
}

export async function deleteSharedList(input: unknown): Promise<DeleteSharedListResult> {
  return await runDeleteSharedList(input, shareEnv())
}

export async function setSharedListExpiry(input: unknown): Promise<SetSharedListExpiryResult> {
  return await runSetSharedListExpiry(input, ownerEnv())
}

export async function updateSharedListMemo(input: unknown): Promise<UpdateSharedListMemoResult> {
  return await runUpdateSharedListMemo(input, ownerEnv())
}

export async function addTempPlaces(input: unknown): Promise<AddSharedListPlacesResult> {
  return await runAddSharedListPlaces(input, ownerEnv())
}

/** 保存した店の一覧と、共有から開いた保存のシートの「一時リストに入れる」。メモのアプリの外から呼ぶので、ここで描き直す。 */
export async function addSharedListPlaces(input: unknown): Promise<AddSharedListPlacesResult> {
  const result = await runAddSharedListPlaces(input, ownerEnv())
  if (result.ok) {
    revalidatePath('/memo')
    revalidatePath('/saved')
  }
  return result
}

export async function removeSharedListPlace(input: unknown): Promise<RemoveSharedListPlaceResult> {
  return await runRemoveSharedListPlace(input, ownerEnv())
}

/** 保存していない店の実在の確かめの結果。`closed`(入口の門が閉じている)・`consent_required`(今の改定に未同意)・`place_unavailable`(店が取れない)。 */
export type ResolveUnsavedPlaceResult =
  | { ok: true; placeId: string }
  | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'closed' | 'consent_required' | 'place_unavailable' }

/**
 * 保存していない店の実在を確かめて places の行にし、`places.id` を返す(`google_place_id` だけを受ける)。
 * 認可は `getVerifiedUser()`(署名・iss・aud・期限を検証した ID トークンの `sub` と DB の判定)だけで、client から来た ID は店を指すためだけに使う。
 * 門・同意の確かめ → Places → places の書込は `resolve-place.ts` の中(門が閉じている・未同意の時は Places を呼ばない)。描き直しは要らない。
 */
export async function resolveUnsavedPlace(input: unknown): Promise<ResolveUnsavedPlaceResult> {
  const parsed = resolveUnsavedPlaceInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const user = await getVerifiedUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  return await resolvePlace(parsed.data.googlePlaceId)
}

/** 自分の一時リストの要約(作る答えが届かなかった時に、できていないかを見る)。 */
export type ReadTempListsResult =
  | { ok: true; lists: TempListSummary[] }
  | { ok: false; reason: 'unauthenticated' | 'failed' }

export async function readTempLists(): Promise<ReadTempListsResult> {
  if (!(await getVerifiedUser())) return { ok: false, reason: 'unauthenticated' }
  const lists = await readTempListSummaries(await createUserSupabase())
  return lists === null ? { ok: false, reason: 'failed' } : { ok: true, lists }
}

/** 作った一時リスト 1 つの中身と、店ごとの票。無い・期限切れ・自分の物でない時は `gone`(見分けない)。 */
export type ReadTempListResult =
  | { ok: true; detail: OwnSharedListDetail; counts: { position: number; votes: number; voters: string[] }[] }
  | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'gone' | 'failed' }

export async function readTempList(input: unknown): Promise<ReadTempListResult> {
  const parsed = sharedListIdSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  if (!(await getVerifiedUser())) return { ok: false, reason: 'unauthenticated' }
  const supabase = await createUserSupabase()
  // どちらも RLS と DB の関数が、本人の期限の残る物だけを返す。
  const [read, counted] = await Promise.all([
    readOwnSharedListDetail(supabase, parsed.data),
    readVoteCounts(supabase, parsed.data),
  ])
  if (!read.ok) return { ok: false, reason: 'failed' }
  if (read.detail === null) return { ok: false, reason: 'gone' }
  return counted.ok ? { ok: true, detail: read.detail, counts: counted.counts } : { ok: false, reason: 'failed' }
}

/** 店の窓の「保存した店のメモ」(読むだけ。描き直しは要らない)。 */
export async function readSavedPlaceMemos(input: unknown): Promise<ReadSavedPlaceMemosResult> {
  return await runReadSavedPlaceMemos(input, ownerEnv())
}

/**
 * 投票の前の、ニックネームの判定(書き込まない)。入力は `{ token, nickname }`。結果は `new`・`voted`(`position` つき)・`full`。
 * 読み直しは要らない(何も書かない)。
 */
export async function checkVoteNickname(input: unknown): Promise<CheckVoteNicknameResult> {
  return await runCheckVoteNickname(input, voteEnv())
}

/**
 * 投票・変更・取り消し。入力は `{ token, nickname, action: 'cast' | 'change' | 'cancel', rowId }`(`cancel` は `rowId` なし。`rowId` は画面に出した
 * 店の行で、もう無ければ `stale`)。
 * 見る画面(`/s/[token]`)の描き直しは、画面が通った後に `router.refresh()` で行う(token は動的な区間で、ここで `revalidatePath` しない。
 * 見る画面は `force-dynamic` で、毎回 DB を読む)。
 */
export async function voteSharedList(input: unknown): Promise<VoteSharedListResult> {
  return await runVoteSharedList(input, voteEnv())
}

export async function importSharedList(input: unknown): Promise<ImportSharedListResult> {
  const result = await runImportSharedList(input, importEnv())
  if (result.ok) {
    revalidatePath('/memo')
    revalidatePath('/map')
    revalidatePath('/saved')
  }
  return result
}
