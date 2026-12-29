import { z } from 'zod'
import { AREA_MAX_LENGTH, GENRE_MAX_LENGTH, LIST_MAX_PER_USER, SHOP_NAME_MAX_LENGTH } from '../constants'
import type { SavedPlaceStatus } from '../constants'
import { codePointLength } from './char-length'
import { listIdSchema } from './list'
import {
  googlePlaceIdSchema,
  memoSchema,
  savedPlaceIdSchema,
  savedPlaceStatusSchema,
  sourceTextSchema,
  sourceTitleSchema,
} from './saved-place'
import { hasForbiddenUsernameCharacter } from './username'

/**
 * メモ型の画面の、店の保存・書き直し・読み・Google の店との結びつけの入力と結果(harema#454)。
 * web の Server Action(`app/memo/memo-shop-actions.ts`)と iPhone(`src/memo/memo-shop-api.ts`)が同じ物を使う。
 * 利用者の ID は入れない(サーバが検証済みの `sub` を使う)。座標も受け取らない(店データの座標はサーバが店データから引く)。
 */

/** 前後の空白を除き、空は null。長さはコードポイント(DB CHECK の鏡像)。不可視・制御文字は拒む(リストの名前と同じ判定)。 */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .refine((value) => !hasForbiddenUsernameCharacter(value))
    .refine((value) => codePointLength(value) <= max)
    .transform((value) => (value.length > 0 ? value : null))
    .nullable()

/** 店の名前(1〜100 字。空は null)。 */
export const shopNameSchema = optionalText(SHOP_NAME_MAX_LENGTH)
/** ジャンル(1〜20 字。空は null)。 */
export const genreSchema = optionalText(GENRE_MAX_LENGTH)
/** 場所(1〜40 字。空は null)。 */
export const areaSchema = optionalText(AREA_MAX_LENGTH)

/** 店データの番号(10 進の文字。`ShopCandidate.shopDataId`)。JS の数で誤差の出ない範囲だけを受ける。 */
export const shopDataIdSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,15}$/)
  .refine((value) => Number.isSafeInteger(Number(value)))

const blankToNull = (value: string): string | null => {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * 保存の入力。元は 3 通り: 店データの候補(`shopDataId`)・Google の候補(`googlePlaceId`)・書いた文字のまま(どちらも無い)。
 * 両方は受けない。書いた文字のままの時は `shopName` が要る。
 * `shopName`・`genre`・`area` を渡さない(undefined)のは「店データの値を使う」、null と空は「空欄にする」。
 * `saveId` は、書く行ごとに画面が 1 つ作る uuid。返事が届かず、中身を変えずに送り直す時だけ同じ物を渡す(同じ店が 2 行にならない)。
 * 店・名前・ジャンル・場所・メモ・出典・状態のどれかを変えたら、新しい uuid にする(同じ物だと、変えた中身は書かれない)。
 */
export const saveMemoShopInputSchema = z
  .object({
    saveId: savedPlaceIdSchema.optional(),
    shopDataId: shopDataIdSchema.nullable().default(null),
    googlePlaceId: googlePlaceIdSchema.nullable().default(null),
    shopName: shopNameSchema.optional(),
    genre: genreSchema.optional(),
    area: areaSchema.optional(),
    status: savedPlaceStatusSchema.default('want_to_go'),
    memo: memoSchema.default('').transform(blankToNull),
    sourceText: sourceTextSchema.default('').transform(blankToNull),
    sourceTitle: sourceTitleSchema.default('').transform(blankToNull),
    listIds: z.array(listIdSchema).max(LIST_MAX_PER_USER).default([]),
  })
  .refine((value) => value.shopDataId === null || value.googlePlaceId === null)
  .refine(
    (value) =>
      value.shopDataId !== null || value.googlePlaceId !== null || typeof value.shopName === 'string',
  )
export type SaveMemoShopInput = z.input<typeof saveMemoShopInputSchema>
export type SaveMemoShopParsed = z.output<typeof saveMemoShopInputSchema>

/**
 * 保存の結果。`id` は `saved_places.id`。
 * - `exists`: 前から在る店。空いていた名前などだけを埋め、リストに足した(状態・メモ・出典は変えていない)。
 * - `already_saved`: 前から在る店に、メモか出典を渡した。何も書いていない(書いた字を黙って消さないため)。状態だけの時は `exists`。
 */
export type SaveMemoShopResult =
  | { ok: true; id: string; mode: 'created' | 'exists' }
  | { ok: false; reason: 'already_saved'; id: string }
  | {
      ok: false
      reason:
        | 'invalid_input'
        | 'unauthenticated'
        | 'consent_required'
        | 'shop_not_found'
        | 'place_not_found'
        | 'failed'
    }

/** 書き直しの入力。渡した項目だけを変える(1 つ以上要る)。空の字は null。 */
export const updateMemoShopInputSchema = z.object({
  savedPlaceId: savedPlaceIdSchema,
  fields: z
    .object({
      shopName: shopNameSchema.optional(),
      genre: genreSchema.optional(),
      area: areaSchema.optional(),
      memo: memoSchema.transform(blankToNull).optional(),
      sourceText: sourceTextSchema.transform(blankToNull).optional(),
      sourceTitle: sourceTitleSchema.transform(blankToNull).optional(),
      status: savedPlaceStatusSchema.optional(),
    })
    .refine((fields) => Object.values(fields).some((value) => value !== undefined)),
})
export type UpdateMemoShopInput = z.input<typeof updateMemoShopInputSchema>
export type UpdateMemoShopParsed = z.output<typeof updateMemoShopInputSchema>

/** 書き直しの結果。状態は、評価の後も「行きたい」へ戻せる(今の保存のシートと違い、戻しを止めない)。`name_required` は、Google と結べていない店の名前を空にしようとした時(名前の無い行になるため)。 */
export type UpdateMemoShopResult =
  | { ok: true }
  | {
      ok: false
      reason:
        | 'invalid_input'
        | 'unauthenticated'
        | 'consent_required'
        | 'not_found'
        | 'name_required'
        | 'failed'
    }

/** 自分の行を 1 つ指す入力(読み)。 */
export const memoShopIdInputSchema = z.object({ savedPlaceId: savedPlaceIdSchema })

/** 店の画面を開いた時に読む、一覧の行に無い項目。DB の null は空の字で返す。 */
export type ReadMemoShopResult =
  | { ok: true; status: SavedPlaceStatus; memo: string; sourceText: string; sourceTitle: string }
  | { ok: false; reason: 'invalid_input' | 'unauthenticated' | 'not_found' | 'failed' }

/** Google の店との結びつけの入力。保存した行か、保存の前の店データの店(何も書かない)のどちらか 1 つ。 */
export const resolveMemoGooglePlaceIdInputSchema = z.union([
  z.strictObject({ savedPlaceId: savedPlaceIdSchema }),
  z.strictObject({ shopDataId: shopDataIdSchema }),
])
export type ResolveMemoGooglePlaceIdInput = z.infer<typeof resolveMemoGooglePlaceIdInputSchema>

/** Google の店との結びつけの結果。確かめられない店は `googlePlaceId: null`(違う店の営業時間を出さない)。 */
export type ResolveMemoGooglePlaceIdResult =
  | { ok: true; googlePlaceId: string | null }
  | {
      ok: false
      reason: 'invalid_input' | 'unauthenticated' | 'consent_required' | 'not_found' | 'failed'
    }
