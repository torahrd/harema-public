import { z } from 'zod'
import { areaSchema, shopDataIdSchema, shopNameSchema } from './memo-shop'
import { googlePlaceIdSchema, savedPlaceIdSchema } from './saved-place'

const savedPlaceRefSchema = z.object({
  kind: z.literal('saved'),
  savedPlaceId: savedPlaceIdSchema,
})

const unsavedPlaceRefSchema = z.object({
  kind: z.literal('unsaved'),
  googlePlaceId: googlePlaceIdSchema,
})

/**
 * 一時リストに入れる店の参照(harema#509)。作る入力(メモ付き)と足す入力(メモなし)が使う(`shared-list.ts`)。
 * - `saved`: 保存した店(`saved_places.id`。自分の行を指すためだけで、持ち主の判定には使わない)。名前・ジャンル・場所は送らない(DB が、見る時に本人の行から読む)。
 * - `unsaved`: Google の候補(サーバが実在を確かめて places の行にしてから入れる。`saved_places` には入れない)。名前と場所は**本人が書いた字だけ**を入れる(Google が返した店名・住所を入れない。Google の規約 3.2.3)。
 * - `shop`: 店データの候補。番号だけを送る(名前・ジャンル・場所・座標は、DB が店データから引く)。
 * - `text`: 候補を選ばずに、書いた字のまま。
 */
export const tempPlaceRefSchema = z.discriminatedUnion('kind', [
  savedPlaceRefSchema,
  unsavedPlaceRefSchema.extend({ shopName: shopNameSchema.default(null), area: areaSchema.default(null) }),
  z.object({ kind: z.literal('shop'), shopDataId: shopDataIdSchema }),
  z.object({ kind: z.literal('text'), shopName: shopNameSchema.pipe(z.string()), area: areaSchema.default(null) }),
])
export type TempPlaceRef = z.output<typeof tempPlaceRefSchema>
export type TempPlaceRefInput = z.input<typeof tempPlaceRefSchema>

/** `tempPlaceRefKey` が見る項目。下書きの店も同じ関数を通す(メモの鍵と、入力の重なりの判定を 1 つにする)。 */
export type TempPlaceKeyed =
  | { readonly kind: 'saved'; readonly savedPlaceId: string }
  | { readonly kind: 'unsaved'; readonly googlePlaceId: string }
  | { readonly kind: 'shop'; readonly shopDataId: string }
  | { readonly kind: 'text'; readonly shopName: string; readonly area?: string | null }

/**
 * 同じ店を 2 回入れないための鍵(入力の中の重なりを除く)。書いた字のままの店は、名前と場所の両方が同じ時だけ同じ店とみなす。
 * 保存した店と保存していない店が同じ places の行を指す重なりは、ここでは見えない(識別子が違う)ので、核が placeId で除く。
 */
export function tempPlaceRefKey(ref: TempPlaceKeyed): string {
  switch (ref.kind) {
    case 'saved':
      return `saved:${ref.savedPlaceId}`
    case 'unsaved':
      return `unsaved:${ref.googlePlaceId}`
    case 'shop':
      return `shop:${ref.shopDataId}`
    case 'text':
      return `text:${JSON.stringify([ref.shopName, ref.area ?? null])}`
  }
}

/**
 * 保存していない店の実在を確かめて places の行にする受け口(`POST /api/mobile/v1/shared-lists/place`)と、
 * web の Server Action の入力。本文は `googlePlaceId` だけ(利用者の ID は入れない。サーバが検証済みの `sub` を使う)。
 */
export const resolveUnsavedPlaceInputSchema = z.object({ googlePlaceId: googlePlaceIdSchema })
export type ResolveUnsavedPlaceInput = z.infer<typeof resolveUnsavedPlaceInputSchema>

/** 受け口が成功した時の本文(`places.id`)。`closed`・`consent_required` は 403 で、この本文は返らない。 */
export const resolveUnsavedPlaceResponseSchema = z.object({ placeId: z.uuid() })
export type ResolveUnsavedPlaceResponse = z.infer<typeof resolveUnsavedPlaceResponseSchema>
