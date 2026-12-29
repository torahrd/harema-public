/**
 * メモ型の画面の、店の書き直しと読みの核(harema#454)。web の Server Action と iPhone(`apps/mobile/src/memo/memo-shop-api.ts`)が同じ物を通る。
 * Google は呼ばない。渡した項目だけを変える。先に行を読まない。
 *
 * **状態は、評価の後も「行きたい」へ戻せる**(店の画面の状態は、いつでも 3 つのどれへも替えられる)。戻しを止めるのは、
 * 今の保存のシートと一括の変更(`runSavePlace`・iPhone の `updateMySavedPlace`・`bulk-core.ts`)だけ。
 *
 * 順序に意味がある: shared の Zod → `openDeps()`(web は中で利用者を確かめ、偽なら null)→ DB。純粋: 値の import は shared の Zod だけ。
 */
import {
  memoShopIdInputSchema,
  updateMemoShopInputSchema,
  type ReadMemoShopResult,
  type UpdateMemoShopParsed,
  type UpdateMemoShopResult,
} from '@harema/shared/validations'
import type { Database } from '@harema/supabase/types'
import { sourceTitleJobOf, type SourceTitleJob } from './title-core'

type SavedPlace = Database['public']['Tables']['saved_places']

export type MemoShopChange = Pick<
  SavedPlace['Update'],
  'shop_name' | 'genre' | 'area' | 'memo' | 'source_text' | 'source_title' | 'status'
>
export type MemoShopTexts = Pick<SavedPlace['Row'], 'status' | 'memo' | 'source_text' | 'source_title'>

/** DB の失敗。`status` は HTTP の番号(401 = ログインが無効)。 */
export type MemoShopDbFailure = { ok: false; code: string | null; status: number }

export type EditMemoShopDeps = {
  /** 本人の行(`id`)だけを変える。`found` = 変えた行が在ったか。 */
  update: (args: { savedPlaceId: string; change: MemoShopChange }) => Promise<{ ok: true; found: boolean } | MemoShopDbFailure>
  read: (savedPlaceId: string) => Promise<{ ok: true; row: MemoShopTexts | null } | MemoShopDbFailure>
  /** 行が見つからなかった時の理由。iPhone はログインの無効も 0 行になるので、ここで 1 回だけ確かめる。 */
  whyMissing: () => Promise<'not_found' | 'unauthenticated' | 'failed'>
}

type OpenDeps = () => Promise<EditMemoShopDeps | null> | EditMemoShopDeps

function changeOf(fields: UpdateMemoShopParsed['fields']): MemoShopChange {
  const change: MemoShopChange = {}
  if (fields.shopName !== undefined) change.shop_name = fields.shopName
  if (fields.genre !== undefined) change.genre = fields.genre
  if (fields.area !== undefined) change.area = fields.area
  if (fields.memo !== undefined) change.memo = fields.memo
  if (fields.status !== undefined) change.status = fields.status
  if (fields.sourceText !== undefined) {
    change.source_text = fields.sourceText
    // 出典だけを変えた時は、前の出典の題を残さない
    change.source_title = null
  }
  if (fields.sourceTitle !== undefined) change.source_title = fields.sourceTitle
  return change
}

export async function runUpdateMemoShop(
  input: unknown,
  openDeps: OpenDeps,
): Promise<{ result: UpdateMemoShopResult; titleJob: SourceTitleJob | null }> {
  const fail = (reason: Extract<UpdateMemoShopResult, { ok: false }>['reason']) => ({
    result: { ok: false as const, reason },
    titleJob: null,
  })
  const parsed = updateMemoShopInputSchema.safeParse(input)
  if (!parsed.success) return fail('invalid_input')
  const deps = await openDeps()
  if (deps === null) return fail('unauthenticated')

  const { savedPlaceId, fields } = parsed.data
  const change = changeOf(fields)
  const updated = await deps.update({ savedPlaceId, change })
  if (!updated.ok) {
    if (updated.status === 401) return fail('unauthenticated')
    if (updated.code === '42501') return fail('consent_required')
    // Google と結べていない店の名前を空にすると、名前の無い行になるので DB が止める
    if (updated.code === '23514' && change.shop_name === null) return fail('name_required')
    return fail('failed')
  }
  if (!updated.found) return fail(await deps.whyMissing())
  return {
    result: { ok: true },
    titleJob: sourceTitleJobOf({ savedPlaceId, sourceText: fields.sourceText, sourceTitle: fields.sourceTitle }),
  }
}

export async function runReadMemoShop(savedPlaceId: unknown, openDeps: OpenDeps): Promise<ReadMemoShopResult> {
  const parsed = memoShopIdInputSchema.safeParse({ savedPlaceId })
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const deps = await openDeps()
  if (deps === null) return { ok: false, reason: 'unauthenticated' }

  const read = await deps.read(parsed.data.savedPlaceId)
  if (!read.ok) return { ok: false, reason: read.status === 401 ? 'unauthenticated' : 'failed' }
  if (read.row === null) return { ok: false, reason: await deps.whyMissing() }
  return {
    ok: true,
    status: read.row.status,
    memo: read.row.memo ?? '',
    sourceText: read.row.source_text ?? '',
    sourceTitle: read.row.source_title ?? '',
  }
}
