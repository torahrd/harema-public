import { z } from 'zod'
import { AREA_MAX_LENGTH, GENRE_MAX_LENGTH, SHOP_NAME_MAX_LENGTH } from '../constants'
import { codePointLength } from '../validations/char-length'
import { shopDataIdSchema } from '../validations/memo-shop'

/**
 * 店のデータから候補を探す受け口の、入力と結果の形(harema#454)。
 * web の `POST /api/shops/search` と iPhone の `POST /api/mobile/v1/shops/search`、両方の画面が同じ物を使う。
 * 送るのは書いた字だけ(現在地・地図の範囲・利用者の ID は受け取らない)。字は検索にだけ使い、保存もログもしない。
 */

/** 探す字の上限(コードポイント)。DB の `search_shops` と同じ値。 */
export const SHOP_QUERY_MAX_LENGTH = 100
/** 1 回で返す候補の上限。DB の `search_shops` と同じ値。 */
export const SHOP_CANDIDATES_MAX = 6

/** 制御の字(U+0000〜001F・U+007F)を含むか。 */
function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/** 1〜max 字(コードポイント。DB の CHECK の鏡像)。 */
const textBetween1And = (max: number) =>
  z.string().refine((value) => value.length > 0 && codePointLength(value) <= max)

/** 探す入力。前後の空白を除いて 1〜100 字。制御の字は拒む。 */
export const shopSearchInputSchema = z.object({
  query: z
    .string()
    .trim()
    .refine((value) => !hasControlCharacter(value))
    .refine((value) => value.length > 0 && codePointLength(value) <= SHOP_QUERY_MAX_LENGTH),
})

/** 候補の 1 件。`shopDataId` は店データの番号(10 進の文字)で、データを更新しても、元のデータの id が同じ間は同じ番号。 */
export const shopCandidateSchema = z.object({
  shopDataId: shopDataIdSchema,
  shopName: textBetween1And(SHOP_NAME_MAX_LENGTH),
  genre: textBetween1And(GENRE_MAX_LENGTH).nullable(),
  area: textBetween1And(AREA_MAX_LENGTH).nullable(),
  position: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
})
export type ShopCandidate = z.infer<typeof shopCandidateSchema>

/**
 * 探した結果。
 * - `typed`: 書いた字のまま書き足す時の店名と場所(「AFURI 中目黒」→ AFURI・中目黒。地名と分からない語は店名に残す)。
 * - `shops`: 良い順に 6 件まで。0 件の時だけ、画面は Google の候補を出す。
 * - `consent_required`: 店のデータの取り扱いを説明した改定に同意していない人。この時、字は検索に渡していない。
 */
export const shopSearchResponseSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    typed: z.object({
      shopName: z.string().min(1),
      area: textBetween1And(AREA_MAX_LENGTH).nullable(),
    }),
    shops: z.array(shopCandidateSchema).max(SHOP_CANDIDATES_MAX),
  }),
  z.object({
    ok: z.literal(false),
    reason: z.enum(['invalid_input', 'unauthenticated', 'consent_required', 'failed']),
  }),
])
export type ShopSearchResponse = z.infer<typeof shopSearchResponseSchema>
