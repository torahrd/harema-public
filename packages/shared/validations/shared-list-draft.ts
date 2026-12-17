import { z } from 'zod'
import { SHARED_LIST_PLACES_MAX } from '../constants'
import { googlePlaceIdSchema, savedPlaceIdSchema } from './saved-place'
import { sharedListDaysSchema, sharedListIdSchema } from './shared-list'

/**
 * 一時リストの下書き(作る途中・足す途中。単位 temp-list-unsaved・PLAN 1.1)の入れ物の形。
 * web は sessionStorage(`apps/web/src/lib/shared-lists/create-draft.ts`)、iPhone は記憶の中に持つ。置き場は面ごとに違うが、形はこの 1 つを使う。
 */

/** 名前の欄に打っている途中の文字数の上限(送る時の検査は `listNameSchema`。ここは壊れた値を弾くだけ)。 */
export const DRAFT_NAME_MAX = 100
/** メモの欄に打っている途中の文字数の上限(送る時の検査は `sharedListMemoSchema`。ここは壊れた値を弾くだけ)。 */
export const DRAFT_MEMO_MAX = 2000

/**
 * 下書きの店 1 つ。`saved` = 保存した店(`savedPlaceId` と、店の名前を引く鍵 `googlePlaceId`)・`unsaved` = 保存していない店(検索・共有から入れた店)。
 * 作る時に `createSharedListInputSchema` の `items` に写す(`unsaved` は `googlePlaceId` だけ)。
 */
export const createDraftItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('saved'), savedPlaceId: savedPlaceIdSchema, googlePlaceId: googlePlaceIdSchema }),
  z.object({ kind: z.literal('unsaved'), googlePlaceId: googlePlaceIdSchema }),
])
export type CreateDraftItem = z.infer<typeof createDraftItemSchema>

export const createDraftSchema = z
  .object({
    /** `create` = 作る途中・`add` = 足す途中(詳細から。`sharedListId` が要る)。 */
    mode: z.enum(['create', 'add']),
    sharedListId: sharedListIdSchema.optional(),
    name: z.string().max(DRAFT_NAME_MAX),
    days: sharedListDaysSchema,
    items: z.array(createDraftItemSchema).max(SHARED_LIST_PLACES_MAX),
    /** 店ごとの専用のメモ(打っている途中の文字)。鍵は店の識別(`saved:<savedPlaceId>`・`unsaved:<googlePlaceId>`)。 */
    memos: z.record(z.string(), z.string().max(DRAFT_MEMO_MAX)),
  })
  .refine((draft) => (draft.mode === 'add') === (draft.sharedListId !== undefined))
export type CreateDraft = z.infer<typeof createDraftSchema>

/** 下書きの店の識別の鍵(メモの置き場の鍵・重なりの印)。 */
export function createDraftItemKey(item: CreateDraftItem): string {
  return item.kind === 'saved' ? `saved:${item.savedPlaceId}` : `unsaved:${item.googlePlaceId}`
}
