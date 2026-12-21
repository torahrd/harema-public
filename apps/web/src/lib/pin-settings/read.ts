import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import { PIN_SETTINGS_CLOSED, readPinSettingsState, type PinSettings } from '@harema/shared/validations'

type Client = Pick<SupabaseClient<Database>, 'rpc'>

const ABORT_AFTER_MS = 5_000

/**
 * ピンの色とリストの分け方の設定(DB の `pin_settings_state()`・1 回の問い合わせで「出すか」と「値」を返す)。
 * 失敗(通信・拒否・形の違い・打ち切り)は閉じる側(`PIN_SETTINGS_CLOSED` = 既定のピン・アイコンのモード・設定の入口なし)。投げない。
 * 呼ぶ側は要求ごとに作った client(`createUserSupabase()`)を渡す。
 */
export async function readPinSettings(client: Client): Promise<PinSettings> {
  try {
    const { data, error } = await client
      .rpc('pin_settings_state')
      .abortSignal(AbortSignal.timeout(ABORT_AFTER_MS))
    if (error !== null) return PIN_SETTINGS_CLOSED
    return readPinSettingsState(data)
  } catch {
    return PIN_SETTINGS_CLOSED
  }
}
