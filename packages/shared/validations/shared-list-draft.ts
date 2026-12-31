import { z } from 'zod'
import { AREA_MAX_LENGTH, GENRE_MAX_LENGTH, SHARED_LIST_PLACES_MAX, SHOP_NAME_MAX_LENGTH } from '../constants'
import { codePointLength } from './char-length'
import { shopDataIdSchema } from './memo-shop'
import { googlePlaceIdSchema, savedPlaceIdSchema } from './saved-place'
import { sharedListDaysSchema, sharedListIdSchema } from './shared-list'

/**
 * 一時リストの下書き(作る途中・足す途中。harema#509)の入れ物の形。
 * web は sessionStorage(`apps/web/src/lib/shared-lists/create-draft.ts`)、iPhone は記憶の中に持つ。置き場は面ごとに違うが、形はこの 1 つを使う。
 */

/** 名前の欄に打っている途中の文字数の上限(送る時の検査は `listNameSchema`。ここは壊れた値を弾くだけ)。 */
export const DRAFT_NAME_MAX = 100
/** メモの欄に打っている途中の文字数の上限(送る時の検査は `sharedListMemoSchema`。ここは壊れた値を弾くだけ)。 */
export const DRAFT_MEMO_MAX = 2000

const draftText = (max: number) => z.string().refine((value) => codePointLength(value) <= max)

/**
 * 下書きの店 1 つ。送る形へは `tempCreateInput`・`tempAddInput`(`memo/temp.ts`)が写す。
 * - `saved`: 一覧で印を付けた保存した店。番号 2 つは、ほかの店との重なりを見るためだけに持つ(名前は今の行から出す)。
 * - `unsaved`: Google の候補。名前と場所は本人が書いた字(Google の店名は入れない)。
 * - `shop`: 店データの候補。名前などは画面に出すためだけに持ち、送るのは番号だけ。
 * - `text`: 書いた字のまま。
 */
export const tempDraftItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('saved'),
    savedPlaceId: savedPlaceIdSchema,
    googlePlaceId: googlePlaceIdSchema.nullable(),
    shopDataId: shopDataIdSchema.nullable(),
  }),
  z.object({
    kind: z.literal('unsaved'),
    googlePlaceId: googlePlaceIdSchema,
    shopName: draftText(SHOP_NAME_MAX_LENGTH).nullable(),
    area: draftText(AREA_MAX_LENGTH).nullable(),
  }),
  z.object({
    kind: z.literal('shop'),
    shopDataId: shopDataIdSchema,
    shopName: draftText(SHOP_NAME_MAX_LENGTH),
    genre: draftText(GENRE_MAX_LENGTH).nullable(),
    area: draftText(AREA_MAX_LENGTH).nullable(),
  }),
  z.object({
    kind: z.literal('text'),
    shopName: draftText(SHOP_NAME_MAX_LENGTH).min(1),
    area: draftText(AREA_MAX_LENGTH).nullable(),
  }),
])
export type TempDraftItem = z.infer<typeof tempDraftItemSchema>

export const tempDraftSchema = z.object({
  /** 店を足す先の一時リスト。新しく作る時は null。 */
  into: sharedListIdSchema.nullable(),
  name: z.string().max(DRAFT_NAME_MAX),
  days: sharedListDaysSchema,
  /** 印を付けた店と、ペンで足した店。順は押した順で、そのまま一時リストの並びになる。 */
  items: z.array(tempDraftItemSchema).max(SHARED_LIST_PLACES_MAX),
  /** 店ごとの専用のメモ(打っている途中の字)。鍵は `tempPlaceRefKey`。 */
  memos: z.record(z.string(), z.string().max(DRAFT_MEMO_MAX)),
  /** できた一時リストの id。答えを受けてから画面を替えるまでに読み直しても、もう 1 個作らないために先に記す。 */
  sentId: sharedListIdSchema.nullable(),
})
export type TempDraft = z.infer<typeof tempDraftSchema>
