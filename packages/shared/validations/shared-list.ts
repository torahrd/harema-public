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
import { tempPlaceRefKey, tempPlaceRefSchema } from './shared-list-unsaved'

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

/** このリスト専用のメモ(任意)。文字を除き(`sanitizeSharedListMemo`)・前後の空白を除き・空か送らなければ `null`・500 字を超えれば拒む。 */
const sharedListItemMemo = sharedListMemoSchema.nullish().transform((value) => value ?? null)

/** 店 1 つと、このリスト専用のメモ(任意)。店の 4 種は `tempPlaceRefSchema`。 */
const tempPlaceSchema = z.intersection(tempPlaceRefSchema, z.object({ memo: sharedListItemMemo }))
const distinctPlaces = (items: readonly z.output<typeof tempPlaceRefSchema>[]) =>
  new Set(items.map((item) => tempPlaceRefKey(item))).size === items.length

/**
 * 一時リストを作る入力(harema#509)。名前はリストの名前と同じ決まり(trim 後 1〜15 字・不可視文字は拒む)。
 * 日数は 1〜90(`sharedListDaysSchema`・UI の既定は `SHARED_LIST_DAYS_DEFAULT`)。
 * 店は 1〜`SHARED_LIST_PLACES_MAX` 個・店の重複なし(`tempPlaceRefKey` で数える。DB は `position` の CHECK と一意で同じ上限・重複を拒む)。
 * 順は配列の順(位置 0 から)。利用者の ID は入れない(サーバが検証済みの `sub` を使う)。余分な鍵は strip されて出力に残らない。
 */
export const createTempListInputSchema = z.object({
  name: listNameSchema,
  days: sharedListDaysSchema,
  items: z.array(tempPlaceSchema).min(1).max(SHARED_LIST_PLACES_MAX).refine(distinctPlaces),
})
export type CreateTempListInput = z.input<typeof createTempListInputSchema>
export type CreateTempListParsed = z.output<typeof createTempListInputSchema>

/** 作った後に店を入れる入力(harema#509)。メモは空で入れ、後から直す。合わせて 20 を超えるかは、DB の位置の空きを見る核が決める。 */
export const addTempListPlacesInputSchema = z.object({
  sharedListId: sharedListIdSchema,
  items: z.array(tempPlaceRefSchema).min(1).max(SHARED_LIST_PLACES_MAX).refine(distinctPlaces),
})
export type AddTempListPlacesInput = z.input<typeof addTempListPlacesInputSchema>
export type AddTempListPlacesParsed = z.output<typeof addTempListPlacesInputSchema>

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

/** 一時リストから店を外す入力(位置で指す。外すとその店の票と投票者の名前とメモも消える)。 */
export const removeSharedListPlaceInputSchema = z.object({
  sharedListId: sharedListIdSchema,
  position: sharedListPositionSchema,
})
export type RemoveSharedListPlaceInput = z.infer<typeof removeSharedListPlaceInputSchema>

/**
 * 一時リストに入れる店の、保存した店の普段のメモ(`saved_places.memo`)を読む入力(送る前の確かめの、店の窓の「保存した店のメモ」と「このメモを使う」)。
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
