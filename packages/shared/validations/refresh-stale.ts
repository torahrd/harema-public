import { z } from 'zod'
import { PLACE_REFRESH_BATCH_LIMIT, type SavedPlaceStatus } from '../constants'

/**
 * 座標が消えた(29 日を超えた)保存の店を取り直す受け口(`/api/mobile/v1/saved-places/refresh`)。
 * 本文は `scope` だけ。取り直す対象はサーバが本人のトークンの client(own-only RLS)で読んだ行から選ぶ。
 * 端末から店の ID は送らせない。
 *
 * - `map`: 地図に出す状態(行きたい・また行きたい)。web の `/map` に当たる。
 * - `saved`: もういい。web の `/saved` の取り直しに当たる。
 * - `memo`: メモ型の画面(harema#454)。全部の状態のうち、店データの座標を持たない行(絞りはサーバの `refreshTargets`)。
 */
export const REFRESH_STALE_SCOPES = ['map', 'saved', 'memo'] as const

export const refreshStaleScopeSchema = z.enum(REFRESH_STALE_SCOPES)

export const refreshStaleRequestSchema = z.object({
  scope: refreshStaleScopeSchema,
})

export type RefreshStaleScope = z.output<typeof refreshStaleScopeSchema>
export type RefreshStaleRequest = z.output<typeof refreshStaleRequestSchema>

/** 成功の応答。取り直せた件数だけ(識別子・座標は返さない)。1 回の要求の上限は `PLACE_REFRESH_BATCH_LIMIT`。 */
export const refreshStaleResponseSchema = z.object({
  ok: z.literal(true),
  refreshed: z.number().int().min(0).max(PLACE_REFRESH_BATCH_LIMIT),
})

export type RefreshStaleResponse = z.output<typeof refreshStaleResponseSchema>

/**
 * 保存の状態がその scope の対象か。web の 2 ページ(`refreshTargets`)と iPhone の「聞くかどうか」の判定が
 * 同じ 1 つの規則を読む(片方だけ変わる漏れを防ぐ)。
 */
export function isStatusInRefreshScope(status: string, scope: RefreshStaleScope): boolean {
  if (scope === 'memo') return true
  const hiddenOnMap: SavedPlaceStatus = 'no_thanks'
  return scope === 'saved' ? status === hiddenOnMap : status !== hiddenOnMap
}
