import { z } from 'zod'
import { googlePlaceIdSchema, savedPlaceIdSchema } from './saved-place'

/**
 * 一時リストに入れる店の参照(単位 temp-list-unsaved・PLAN 4.3)。
 * - `saved`: 保存した店から入れる(`saved_places.id`。自分の行を指すためだけで、持ち主の判定には使わない)
 * - `unsaved`: 検索・共有から入れる保存していない店(`google_place_id`。サーバが実在を確かめて places の行にしてから入れる)。
 *   `saved_places` には入れない(A7)。
 * 作る入力(メモ付き)は `shared-list.ts` の `sharedListItemSchema`、足す入力(メモなし)は `addSharedListPlacesInputSchema` が使う。
 */
export const savedPlaceRefSchema = z.object({
  kind: z.literal('saved'),
  savedPlaceId: savedPlaceIdSchema,
})

export const unsavedPlaceRefSchema = z.object({
  kind: z.literal('unsaved'),
  googlePlaceId: googlePlaceIdSchema,
})

export const sharedListPlaceRefSchema = z.discriminatedUnion('kind', [savedPlaceRefSchema, unsavedPlaceRefSchema])
export type SharedListPlaceRef = z.infer<typeof sharedListPlaceRefSchema>

/**
 * 同じ店を 2 回入れないための鍵(入力の中の重なりを除く)。保存した店は `savedPlaceId`・保存していない店は `googlePlaceId` で数える。
 * 保存した店と保存していない店が同じ places の行を指す重なりは、ここでは見えない(識別子が違う)ので、核が placeId で除く。
 */
export function sharedListPlaceRefKey(ref: SharedListPlaceRef): string {
  return ref.kind === 'saved' ? `saved:${ref.savedPlaceId}` : `unsaved:${ref.googlePlaceId}`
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
