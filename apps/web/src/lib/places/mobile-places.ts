import 'server-only'

import { isFoodPlaceType } from '@harema/shared/constants'
import type {
  MobileAutocompleteRequest,
  MobilePlaceDetailsRequest,
  MobilePlaceDetailsResponse,
  MobileSuggestionGroups,
} from '@harema/shared/validations'
import { serverEnv } from '@/env/server'
import { runMobileAutocomplete, type AutocompleteSend } from './mobile-autocomplete-flow'
import { buildDetailsRequest, readDetailsResponse } from './mobile-places-core'

/**
 * mobile の受け口が Google Places API (New) の REST を呼ぶ口(サーバの鍵 `GOOGLE_PLACES_API_KEY`)。
 * 要求の組み立てと応答の読み取りは `mobile-places-core.ts`。ここは送るだけ(`cache: 'no-store'`・締切つき)。
 * Autocomplete は 1 本目(地図の範囲)と、条件つきの 2 本目(日本全体)の流れ(`mobile-autocomplete-flow.ts`)に、実の通信を渡す。
 * 呼ぶ前に利用者の確かめ(`handleMobileApi`)と入力の検証が済んでいること。店名・住所・types は保存も記録もしない。
 */

const PLACES_TIMEOUT_MS = 5_000

/** Autocomplete 1 本を Google に送り、応答の JSON を返す。失敗(通信・非 2xx・時間切れ・JSON でない)は null。 */
const sendAutocomplete: AutocompleteSend = async (built, timeoutMs) => {
  try {
    const response = await fetch(built.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': serverEnv.googlePlacesApiKey,
        'X-Goog-FieldMask': built.fieldMask,
      },
      body: JSON.stringify(built.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

/**
 * 候補。失敗(通信・非 2xx・形の違い)は null。`startedAt` は受け口の処理の始まりの時刻(`Date.now()`)で、
 * 2 本目の締切を端末の通信の締切に収めるのに使う。
 */
export async function fetchMobileSuggestions(
  request: MobileAutocompleteRequest,
  startedAt: number,
): Promise<MobileSuggestionGroups | null> {
  // 外へ出る呼び出しの数え方。1 本目の直前に固定の 1 行だけ(識別子・店名・座標を含めない)。2 本目は別の 1 行
  console.log('places.autocomplete.mobile_call')
  return await runMobileAutocomplete(request, sendAutocomplete, {
    startedAt,
    now: Date.now,
    onWideCall: () => {
      console.log('places.autocomplete.mobile_wide_call')
    },
  })
}

export type MobilePlaceDetailsOutcome =
  | { kind: 'ok'; response: MobilePlaceDetailsResponse }
  | { kind: 'not_found' }
  | { kind: 'failed' }

/** 用途ごとの Place Details。実在しない(404)は `not_found`、そのほかの失敗は `failed`。 */
export async function fetchMobilePlaceDetails(
  request: MobilePlaceDetailsRequest,
): Promise<MobilePlaceDetailsOutcome> {
  const built = buildDetailsRequest(request.placeId, request.purpose, request.sessionToken, request.language)
  console.log('places.details.mobile_call')
  let response: Response
  try {
    response = await fetch(built.url, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': serverEnv.googlePlacesApiKey,
        'X-Goog-FieldMask': built.fieldMask,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS),
    })
  } catch {
    return { kind: 'failed' }
  }
  if (response.status === 404) return { kind: 'not_found' }
  if (!response.ok) return { kind: 'failed' }
  try {
    const parsed = readDetailsResponse(request.purpose, await response.json(), isFoodPlaceType)
    return parsed === null ? { kind: 'failed' } : { kind: 'ok', response: parsed }
  } catch {
    return { kind: 'failed' }
  }
}
