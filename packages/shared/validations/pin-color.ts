import { z } from 'zod'

/**
 * ピンの色・リストの色(`#RRGGBB`・大文字)。DB の CHECK(`pin_settings.want_to_go_color`・`visit_again_color`・`lists.color`:
 * `~ '^#[0-9A-F]{6}$'`)と同じ式。web と mobile のサーバ・クライアントで同じ物を使う。
 */
export const hexColorSchema = z.string().regex(/^#[0-9A-F]{6}$/)

/** DB から読んだリストの色を、`hexColorSchema` を通った物だけ返す(通らない・null は null = 色なし)。読みの入口。 */
export function readListColor(value: unknown): string | null {
  const parsed = hexColorSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** リストの分け方のモード。`icon`(既定・今のまま)か `color`。 */
export const listModeSchema = z.enum(['icon', 'color'])
export type ListMode = z.infer<typeof listModeSchema>

/**
 * 設定を書く入力。書くたびに 3 つ全部を送る(色の null = 既定の色に戻す)。利用者の ID は入れない
 * (サーバが検証済みの `sub` を使う・mobile は RLS が本人だけに絞る)。
 */
export const pinSettingsInputSchema = z.object({
  wantToGoColor: hexColorSchema.nullable(),
  visitAgainColor: hexColorSchema.nullable(),
  listMode: listModeSchema,
})
export type PinSettingsInput = z.infer<typeof pinSettingsInputSchema>

/** `pin_settings_state()`(DB の関数)が返す 1 行の形。web と mobile が同じ形で読む。 */
export const pinSettingsStateRowSchema = z.object({
  pin_open: z.boolean(),
  want_to_go_color: hexColorSchema.nullable(),
  visit_again_color: hexColorSchema.nullable(),
  list_mode: listModeSchema,
})

/** 画面が読む設定。 */
export interface PinSettings {
  /** 設定の入口とピンの色を開いてよいか(DB の `pin_open`)。偽の間は既定のピン・アイコンのモードのまま。 */
  readonly pinOpen: boolean
  readonly wantToGoColor: string | null
  readonly visitAgainColor: string | null
  readonly listMode: ListMode
}

/** 失敗・形の違いの時の値: 閉じる側(既定のピン・アイコンのモード)。 */
export const PIN_SETTINGS_CLOSED: PinSettings = {
  pinOpen: false,
  wantToGoColor: null,
  visitAgainColor: null,
  listMode: 'icon',
}

/**
 * `rpc('pin_settings_state')` の `data` を読む。投げない。
 * 形が違う・行が無い時は `PIN_SETTINGS_CLOSED`。`pin_open` が偽の行は、値があっても既定の値だけを返す。
 */
export function readPinSettingsState(data: unknown): PinSettings {
  const row = pinSettingsStateRowSchema.safeParse(Array.isArray(data) ? data[0] : undefined)
  if (!row.success) return PIN_SETTINGS_CLOSED
  const r = row.data
  if (!r.pin_open) return PIN_SETTINGS_CLOSED
  return {
    pinOpen: true,
    wantToGoColor: r.want_to_go_color,
    visitAgainColor: r.visit_again_color,
    listMode: r.list_mode,
  }
}
