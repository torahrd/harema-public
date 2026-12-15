import { z } from 'zod'
import {
  SHARED_LIST_DAYS_MAX,
  SHARED_LIST_DAYS_MIN,
  SHARED_LIST_PLACES_MAX,
  SHARED_LIST_TOKEN_LENGTH,
} from '../constants'
import { listNameSchema } from './list'
import { savedPlaceIdSchema } from './saved-place'
import { sharedListMemoSchema } from './shared-list-memo'

/**
 * 共有のリスト(一時リスト)のリンクの値(`shared_lists.token`)。16 進(小文字)64 字だけ。DB の `shared_list_view`・`shared_list_vote_status`・
 * `shared_list_vote`・`import_shared_list` が同じ形でない値を 0 行・無効として返す(鏡像)。形が違う値は DB に渡さない。
 */
export const sharedListTokenSchema = z.string().regex(new RegExp(`^[0-9a-f]{${SHARED_LIST_TOKEN_LENGTH}}$`))

/** `shared_lists.id`(内部 uuid・止める時・期限を変える時に使う)。 */
export const sharedListIdSchema = z.uuid()

/**
 * 期限の日数(整数 1〜90)。DB の表の CHECK(作った時刻から 1〜90 日)・`create_shared_list`・`set_shared_list_expiry` の確かめの鏡像。
 * 期限は呼ぶ側の時刻でなく日数だけを送り、DB が作った時刻から数える。
 */
export const sharedListDaysSchema = z.number().int().min(SHARED_LIST_DAYS_MIN).max(SHARED_LIST_DAYS_MAX)

/** 店の位置(`shared_list_places.position`・0 から `SHARED_LIST_PLACES_MAX - 1`)。 */
export const sharedListPositionSchema = z
  .number()
  .int()
  .min(0)
  .max(SHARED_LIST_PLACES_MAX - 1)

/**
 * 作る入力の店 1 つ。`savedPlaceId` は `saved_places.id`(自分の行を指すためだけ。持ち主の判定には使わない)。
 * `memo` はこのリスト専用のメモ(任意)。文字を除き(`sanitizeSharedListMemo`)・前後の空白を除き・空なら `null`・500 字を超えれば拒む。
 * 出力の `memo` は `string | null`(送らなければ `null`)。DB の `create_shared_list` の `p_items` の 1 要素 `{ saved_place_id, memo }` に写す。
 */
export const sharedListItemSchema = z.object({
  savedPlaceId: savedPlaceIdSchema,
  memo: sharedListMemoSchema.nullish().transform((value) => value ?? null),
})
export type SharedListItem = z.infer<typeof sharedListItemSchema>

/**
 * 共有のリストを作る入力。名前はリストの名前と同じ決まり(trim 後 1〜15 字・不可視文字は拒む)。
 * 日数は 1〜90(`sharedListDaysSchema`・UI の既定は `SHARED_LIST_DAYS_DEFAULT`)。
 * 店は 1〜`SHARED_LIST_PLACES_MAX` 個・店の重複なし(DB は `position` の CHECK と一意で同じ上限・重複を拒む)。順は配列の順(位置 0 から)。
 * 利用者の ID は入れない(サーバが検証済みの `sub` を使う)。余分な鍵は strip されて出力に残らない。
 */
export const createSharedListInputSchema = z.object({
  name: listNameSchema,
  days: sharedListDaysSchema,
  items: z
    .array(sharedListItemSchema)
    .min(1)
    .max(SHARED_LIST_PLACES_MAX)
    .refine((items) => new Set(items.map((item) => item.savedPlaceId)).size === items.length),
})
export type CreateSharedListInput = z.infer<typeof createSharedListInputSchema>

/** 共有のリストを止める入力(行の削除)。 */
export const deleteSharedListInputSchema = z.object({ sharedListId: sharedListIdSchema })
export type DeleteSharedListInput = z.infer<typeof deleteSharedListInputSchema>

/** 共有のリストの期限を変える入力(`set_shared_list_expiry`)。日数は作った時刻から数える。 */
export const setSharedListExpiryInputSchema = z.object({ sharedListId: sharedListIdSchema, days: sharedListDaysSchema })
export type SetSharedListExpiryInput = z.infer<typeof setSharedListExpiryInputSchema>

/** 共有のリストの店ごとの専用のメモを直す入力。`memo` は null(または空・空白だけ)でメモを消す。出力は `string | null`。 */
export const updateSharedListMemoInputSchema = z.object({
  sharedListId: sharedListIdSchema,
  position: sharedListPositionSchema,
  memo: sharedListMemoSchema.nullable().transform((value) => value ?? null),
})
export type UpdateSharedListMemoInput = z.infer<typeof updateSharedListMemoInputSchema>

/**
 * 作った後に、保存した店を一時リストへ入れる入力(今の「リストに入れる」のシートの段・計画 §2.1 の 10)。
 * 入れる店は 1〜`SHARED_LIST_PLACES_MAX` 個・重複なし(合わせて 20 を超えるかは DB の位置の空きを見る核が決める)。入れた店のメモは空(後から直す)。
 * `savedPlaceIds` は `saved_places.id`(自分の行を指すためだけ。持ち主の判定には使わない)。
 */
export const addSharedListPlacesInputSchema = z.object({
  sharedListId: sharedListIdSchema,
  savedPlaceIds: z
    .array(savedPlaceIdSchema)
    .min(1)
    .max(SHARED_LIST_PLACES_MAX)
    .refine((ids) => new Set(ids).size === ids.length),
})
export type AddSharedListPlacesInput = z.infer<typeof addSharedListPlacesInputSchema>

/** 一時リストから店を外す入力(位置で指す。外すとその店の票と投票者の名前とメモも消える)。 */
export const removeSharedListPlaceInputSchema = z.object({
  sharedListId: sharedListIdSchema,
  position: sharedListPositionSchema,
})
export type RemoveSharedListPlaceInput = z.infer<typeof removeSharedListPlaceInputSchema>

/**
 * 一時リストに入れる店の、保存した店の普段のメモ(`saved_places.memo`)を読む入力(作るシート・メモのシートの灰色の字と「このメモを使う」)。
 * 店は 1〜`SHARED_LIST_PLACES_MAX` 個・重複なし。自分の行だけ返る(RLS)。
 */
export const readSavedPlaceMemosInputSchema = z.object({
  savedPlaceIds: z
    .array(savedPlaceIdSchema)
    .min(1)
    .max(SHARED_LIST_PLACES_MAX)
    .refine((ids) => new Set(ids).size === ids.length),
})
export type ReadSavedPlaceMemosInput = z.infer<typeof readSavedPlaceMemosInputSchema>

/** 作った人が店ごとの票の数と投票者のニックネームを読む入力(`shared_list_vote_counts`)。 */
export const sharedListVoteCountsInputSchema = z.object({ sharedListId: sharedListIdSchema })
export type SharedListVoteCountsInput = z.infer<typeof sharedListVoteCountsInputSchema>

/** 共有のリストの一括保存の入力。リンクの値だけ(利用者の ID は入れない)。 */
export const importSharedListInputSchema = z.object({ token: sharedListTokenSchema })
export type ImportSharedListInput = z.infer<typeof importSharedListInputSchema>
