'use server'

import { readAgreementState } from '@/lib/auth/consent-notice'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import {
  runChangeListPlaces,
  runCreateList,
  runDeleteList,
  runUpdateList,
  type ChangeListPlacesResult,
  type CreateListResult,
  type DeleteListResult,
  type ListCoreEnv,
  type UpdateListResult,
} from '@/lib/lists/list-core'
import { createListDeps } from '@/lib/lists/list-deps'

/**
 * メモの「リスト」の画面の受け口(作る・直す・消す)と、店の画面のリストの出し入れの受け口。手順・本人の確かめ・同意の門・数の上限は、今の画面の受け口(`lists/list-actions.ts`)と同じ核が持つ。
 *
 * 違いは `revalidatePath` を呼ばないことだけ。呼ぶと、応答と一緒に届く今の頁の書き換えが、画面を閉じる時の履歴の戻りと重なる
 * (店の受け口 `memo-shop-actions.ts` と同じ)。出し入れでは、その書き換えが確定する前に別の店を開くと、頁ごと読み込み直される。
 * 読み直しは、外枠が `router.refresh()` で行う(画面を閉じる時は、履歴を戻し終えてから)。
 */
function env(): ListCoreEnv {
  return {
    getUser: getVerifiedUser,
    listsOpen: async () => (await readAgreementState(await createUserSupabase())).listsOpen,
    openDb: async () => createListDeps(await createUserSupabase()),
  }
}

export async function createMemoList(input: unknown): Promise<CreateListResult> {
  return await runCreateList(input, env())
}

export async function updateMemoList(input: unknown): Promise<UpdateListResult> {
  return await runUpdateList(input, env())
}

export async function deleteMemoList(input: unknown): Promise<DeleteListResult> {
  return await runDeleteList(input, env())
}

export async function changeMemoListPlaces(input: unknown): Promise<ChangeListPlacesResult> {
  return await runChangeListPlaces(input, env())
}
