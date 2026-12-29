import { z } from 'zod'
import { LIST_MAX_PER_USER, SHARED_LIST_MAX_PER_USER } from '../constants'
import { PLACE_IMPORT_BATCH_MAX } from '../constants/limits'
import { listIdSchema, listNameSchema } from './list'
import { readListIcon } from './list-icon'
import { hexColorSchema } from './pin-color'
import { memoSchema } from './saved-place'
import { sharedListDaysSchema, sharedListIdSchema } from './shared-list'

/**
 * 端末で URL の番号から組んだ Place ID(`ChIJ` で始まる 27 字)。**信用しない値**で、サーバは形だけをここで見て、
 * 実在は必ず Google に確かめる(`apps/web/src/lib/places/import-core.ts`)。
 */
export const importPlaceIdSchema = z.string().regex(/^ChIJ[A-Za-z0-9_-]{23}$/)

/**
 * まだ作っていないリスト。`knownIds` = 取り込みを始めた時に在った本人のリストの id(作った返事だけが届かなかった時に、2 個目を作らないため)。
 * アイコンだけは断らず、1 文字でなければ null にする(ブラウザとサーバで字の判定が割れても、取り込みを止めない)。
 */
export const importNewListTargetSchema = z.object({
  kind: z.literal('new_list'),
  name: listNameSchema,
  icon: z.string().nullable().transform(readListIcon),
  color: hexColorSchema.nullable(),
  knownIds: z.array(listIdSchema).max(LIST_MAX_PER_USER),
})

/** まだ作っていない一時リスト。`knownIds` は上と同じ(一時リストの id)。 */
export const importNewSharedTargetSchema = z.object({
  kind: z.literal('new_shared'),
  name: listNameSchema,
  days: sharedListDaysSchema,
  knownIds: z.array(sharedListIdSchema).max(SHARED_LIST_MAX_PER_USER),
})

/** 取り込んだ店の追加先。今あるリスト・今ある一時リスト・これから作るリスト・これから作る一時リスト。 */
export const importTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('list'), id: listIdSchema }),
  z.object({ kind: z.literal('shared'), id: sharedListIdSchema }),
  importNewListTargetSchema,
  importNewSharedTargetSchema,
])
export type ImportTarget = z.output<typeof importTargetSchema>

/**
 * 取り込みの 1 回ぶん = 選んだ全部(店名・URL・ファイルは送らない。利用者の ID も入れない)。空白だけのメモは null。
 * 追加先が一時リストの時は、メモを送らない(null)。
 * 同じ Place ID が 2 つ在る物は断る(端末が 1 つにまとめてから送る。件数を 2 つ使わないため)。
 * 知らない鍵(前の形の `mode` など)は断る。
 */
export const importPlacesInputSchema = z.strictObject({
  places: z
    .array(
      z.object({
        googlePlaceId: importPlaceIdSchema,
        memo: memoSchema.nullable().transform((value) => {
          const trimmed = value?.trim() ?? ''
          return trimmed === '' ? null : trimmed
        }),
      }),
    )
    .min(1)
    .max(PLACE_IMPORT_BATCH_MAX)
    .refine((places) => new Set(places.map((place) => place.googlePlaceId)).size === places.length),
  target: importTargetSchema.nullable(),
})
export type ImportPlacesInput = z.input<typeof importPlacesInputSchema>

/** 件数が足りない理由。`user_day`・`all_day` は時間で戻り、`user_total`・`capacity`(合計)は戻らない。 */
export const importLimitReasonSchema = z.enum(['user_total', 'capacity', 'user_day', 'all_day'])
export type ImportLimitReason = z.infer<typeof importLimitReasonSchema>

/** DB の `claim_place_import` の 1 行。 */
export const claimPlaceImportRowSchema = z.object({
  granted: z.int().min(0).max(PLACE_IMPORT_BATCH_MAX),
  reason: importLimitReasonSchema.nullable(),
  resets_at: z.iso.datetime({ offset: true }),
})

/**
 * 追加先の結果(DB の `save_imported_places` の `target`)。`gone` = 無い・期限切れ・他人の物(区別しない)・`limit` = 数の上限で作れない。
 * `added` = 送った店のうち、終わった時にその追加先に在る数(前から在った店を含む)・`full` = 入りきらなかった数。
 */
export const importTargetResultSchema = z.union([
  z.object({ state: z.enum(['gone', 'limit']) }),
  z.discriminatedUnion('kind', [
    z.object({
      state: z.literal('ok'),
      kind: z.literal('list'),
      id: z.string(),
      name: z.string(),
      added: z.int().min(0),
      full: z.int().min(0),
    }),
    z.object({
      state: z.literal('ok'),
      kind: z.literal('shared'),
      id: z.string(),
      name: z.string(),
      added: z.int().min(0),
      full: z.int().min(0),
      token: z.string(),
      expiresAt: z.iso.datetime({ offset: true }),
    }),
  ]),
])
export type ImportTargetResult = z.infer<typeof importTargetResultSchema>

/** DB の `save_imported_places` の 1 行。`new_place_ids` = 新しく保存した店・`shared_place_ids` = 一時リストに在る店(どちらも `places.id`)。 */
export const saveImportedPlacesRowSchema = z.object({
  new_place_ids: z.array(z.string()),
  shared_place_ids: z.array(z.string()),
  target: importTargetResultSchema.nullable(),
})
