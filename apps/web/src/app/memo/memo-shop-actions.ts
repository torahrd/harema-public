'use server'

import {
  saveMemoShopInputSchema,
  type ReadMemoShopResult,
  type ResolveMemoGooglePlaceIdInput,
  type ResolveMemoGooglePlaceIdResult,
  type SaveMemoShopInput,
  type SaveMemoShopResult,
  type UpdateMemoShopInput,
  type UpdateMemoShopResult,
} from '@harema/shared/validations'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { runReadMemoShop, runUpdateMemoShop } from '@/lib/memo-shop/edit-core'
import { createEditMemoShopDeps } from '@/lib/memo-shop/edit-deps'
import { runResolveMemoGooglePlaceId } from '@/lib/memo-shop/link-core'
import { createLinkMemoShopDeps } from '@/lib/memo-shop/link-deps'
import { runSaveMemoShop } from '@/lib/memo-shop/save-core'
import { createSaveMemoShopDeps, scheduleMemoShopJobs } from '@/lib/memo-shop/save-deps'
import { runBulkDeleteSavedPlaces, type BulkDeleteSavedPlacesResult } from '@/lib/places/bulk-core'
import { createBulkDeps } from '@/lib/places/bulk-deps'

/**
 * メモ型の画面の、店の保存・書き直し・読み・削除・Google の店との結びつけ(harema#454)。手順は `lib/memo-shop/` の核(削除は、今の一覧と同じ `lib/places/bulk-core.ts`)が持ち、ここは配線だけ。
 * 認可は `getVerifiedUser()`(署名・iss・aud・期限を検証した ID トークンの sub)だけで、client は要求ごとに作る。
 * 画面の読み直しは外枠が行うので、ここでは行わない(`revalidatePath` を呼ぶと、答えと一緒に届く頁の書き換えが履歴の動きと重なり、頁ごと読み込み直される)。
 */

/** 検証済みの利用者と、その要求の client。1 つの要求の中で 2 回目からは同じ物を返す。 */
function requestSession() {
  const open = async () => {
    const user = await getVerifiedUser()
    return user ? { userId: user.id, supabase: await createUserSupabase() } : null
  }
  let opened: ReturnType<typeof open> | null = null
  return () => (opened ??= open())
}

export async function saveMemoShop(input: SaveMemoShopInput): Promise<SaveMemoShopResult> {
  const parsed = saveMemoShopInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const session = await requestSession()()
  if (session === null) return { ok: false, reason: 'unauthenticated' }
  const { supabase, userId } = session
  const { result, linkId, titleJob } = await runSaveMemoShop(parsed.data, createSaveMemoShopDeps(supabase))
  scheduleMemoShopJobs(supabase, userId, { linkId, titleJob })
  return result
}

export async function updateMemoShop(input: UpdateMemoShopInput): Promise<UpdateMemoShopResult> {
  const getSession = requestSession()
  const { result, titleJob } = await runUpdateMemoShop(input, async () => {
    const session = await getSession()
    return session && createEditMemoShopDeps(session.supabase, session.userId)
  })
  const session = titleJob === null ? null : await getSession()
  if (session !== null) scheduleMemoShopJobs(session.supabase, session.userId, { linkId: null, titleJob })
  return result
}

export async function readMemoShop(savedPlaceId: string): Promise<ReadMemoShopResult> {
  return await runReadMemoShop(savedPlaceId, async () => {
    const session = await requestSession()()
    return session && createEditMemoShopDeps(session.supabase, session.userId)
  })
}

export async function resolveMemoGooglePlaceId(
  input: ResolveMemoGooglePlaceIdInput,
): Promise<ResolveMemoGooglePlaceIdResult> {
  return await runResolveMemoGooglePlaceId(input, async () => {
    const session = await requestSession()()
    return session && createLinkMemoShopDeps(session.supabase, session.userId)
  })
}

export async function deleteMemoShop(savedPlaceId: string): Promise<BulkDeleteSavedPlacesResult> {
  return await runBulkDeleteSavedPlaces(
    { savedPlaceIds: [savedPlaceId] },
    { getUser: getVerifiedUser, openDb: async () => createBulkDeps(await createUserSupabase()) },
  )
}
