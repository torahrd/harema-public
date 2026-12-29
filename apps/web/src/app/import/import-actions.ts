'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { runImportPlaces, type ImportPlacesResult } from '@/lib/places/import-core'
import { createImportDeps } from '@/lib/places/import-deps'

/**
 * Google マップの保存リストの取り込みの Server Action(選んだ全部を 1 回で。15 店まで)。順序は核(`lib/places/import-core.ts`)が持つ。
 * ここは核に依存を渡して結果を返すだけ。受け取るのは Place ID・メモ・追加先だけ(店名・URL・ファイルは受けない)。Supabase client は要求ごとに作る。
 *
 * 画面を閉じても終わりまで進む: 同じ Promise を `after` にも渡し、応答が切れても、終わるまで関数の寿命を延ばす(処理は 1 回だけ走る)。
 * 塞ぐ損: 途中で関数が止まると、件数だけを使い、店は 1 件も入らない。
 *
 * 取り直し:
 * - `/import` は、初めから保存済みだった店のほかが 1 つでも在る時(件数を取った回と、一時リストに入れた回)。残りの件数と印を新しくする。
 * - 保存した店とリストを読む page は、保存した店が在るか、追加先の結果が在る時。一時リストなら、その詳細の page も。
 */
export async function importPlaces(input: unknown): Promise<ImportPlacesResult> {
  const work = runImportPlaces(input, {
    getUser: getVerifiedUser,
    openDeps: async () => createImportDeps(await createUserSupabase()),
  })
  after(() => work)
  const result = await work
  if (!result.ok) return result
  if (result.outcomes.some((outcome) => outcome !== 'already')) revalidatePath('/import')
  if (result.outcomes.includes('saved') || result.target !== null) {
    revalidatePath('/memo')
    revalidatePath('/map')
    revalidatePath('/saved')
    revalidatePath('/lists')
    if (result.target?.state === 'ok' && result.target.kind === 'shared') revalidatePath('/lists/shared/[id]', 'page')
  }
  return result
}
