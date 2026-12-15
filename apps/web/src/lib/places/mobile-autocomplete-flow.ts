/**
 * mobile の受け口の Autocomplete の流れ(1 本目 → 条件つきの 2 本目)。通信は `send` として受ける(試験が fake を渡す)。
 * `server-only` は入れない(試験が直接読む。実物の配線は `mobile-places.ts`)。
 *
 * 1. 1 本目: 要求の寄せ(地図の範囲)。締切 5 秒。
 * 2. 1 本目の候補のどれも打った文字に当たらない時だけ 2 本目: 日本全体の矩形(`JAPAN_BIAS_BOUNDS`)。同じ入力・同じセッションの札。
 *    締切は、受け口の処理の始まりから 8 秒の残りで、3 秒を上限にする。残りが 1 秒未満なら 2 本目を送らず 1 本目を返す。
 *    mobile の通信の締切(10 秒・`WEB_API_TIMEOUT_MS`)との間に 2 秒の余りを残すため。
 * 3. 2 本目の失敗は黙って 1 本目を返す。1 本目の失敗は null(受け口は 502)。
 * 当たるかの照らし方・並べ方・5 行までは、web の地図の hook と同じ shared の `searchWithWideFallback`。
 * 店名・入力・座標をログに出さない(`onWideCall` は固定の 1 行を出すためだけに呼ぶ)。
 */
import { JAPAN_BIAS_BOUNDS, classifyPlaceTypes } from '@harema/shared/constants'
import { searchWithWideFallback } from '@harema/shared/search-scope'
import type { MobileAutocompleteRequest, MobileSuggestionGroups } from '@harema/shared/validations'
import {
  buildAutocompleteRequest,
  readAutocompleteResponse,
  type AutocompleteHttpRequest,
} from './mobile-places-core'

/** 1 本目の締切。 */
export const FIRST_TIMEOUT_MS = 5_000
/** 受け口の処理の始まりから数えて、2 本目を送り終える目安(`WEB_API_TIMEOUT_MS` 10 秒との間に 2 秒の余り)。 */
export const REQUEST_BUDGET_MS = 8_000
/** 2 本目の締切の上限。 */
export const WIDE_TIMEOUT_MAX_MS = 3_000
/** 残りがこれ未満なら 2 本目を送らない。 */
export const WIDE_MIN_REMAINING_MS = 1_000

/** Google に送って、応答の JSON を返す。失敗(通信・非 2xx・時間切れ・JSON でない)は null(投げてもよい)。 */
export type AutocompleteSend = (built: AutocompleteHttpRequest, timeoutMs: number) => Promise<unknown>

export type MobileAutocompleteClock = {
  /** 受け口の処理の始まりの時刻(`now()` と同じ単位の ms)。 */
  startedAt: number
  now: () => number
  /** 2 本目を送る直前に呼ぶ(固定の 1 行の記録用)。 */
  onWideCall: () => void
}

export async function runMobileAutocomplete(
  request: MobileAutocompleteRequest,
  send: AutocompleteSend,
  clock: MobileAutocompleteClock,
): Promise<MobileSuggestionGroups | null> {
  const remaining = (): number => REQUEST_BUDGET_MS - (clock.now() - clock.startedAt)

  const fetchGroups = async (bias: 'local' | 'wide'): Promise<MobileSuggestionGroups | null> => {
    let built: AutocompleteHttpRequest
    let timeoutMs: number
    if (bias === 'local') {
      built = buildAutocompleteRequest(request)
      timeoutMs = FIRST_TIMEOUT_MS
    } else {
      built = buildAutocompleteRequest(request, JAPAN_BIAS_BOUNDS)
      timeoutMs = Math.min(WIDE_TIMEOUT_MAX_MS, remaining())
      clock.onWideCall()
    }
    const json = await send(built, timeoutMs)
    return json === null ? null : readAutocompleteResponse(json, classifyPlaceTypes)
  }

  return await searchWithWideFallback(request.input, { local: 'local', wide: 'wide' } as const, fetchGroups, {
    shouldSendWide: () => remaining() >= WIDE_MIN_REMAINING_MS,
  })
}
