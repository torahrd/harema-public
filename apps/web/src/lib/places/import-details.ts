import 'server-only'

import { serverEnv } from '@/env/server'
import type { ResolvedPlace } from './details'

/**
 * 取り込みの時のサーバ側 Place Details(harema#119)。端末が組んだ Place ID が実在するかと、飲食店かを、同じ 1 回で確かめる。
 *
 * `details.ts` の `fetchPlaceLocation` と分ける理由: あちらは保存・一時リスト・定期の取り直しが共有し、「失敗は全部 null」を前提にしている。
 * 取り込みは types と、「Google が知らない ID」と「一時の失敗」の区別が要る(一時の失敗や鍵の設定の誤りで、店を「見つからない」にしない)。
 *
 * 呼んでよいのは、件数を取る関数(DB の `claim_place_import`)を通った後だけ(`import-core.ts` が順序を持つ)。
 * types は判定に使って捨てる(保存もログもしない)。
 */

const PLACE_DETAILS_ENDPOINT = 'https://places.googleapis.com/v1/places/'

/** 3 つとも Place Details Essentials の帯。店名などを 1 つでも足すと Pro の帯に上がるので足さない。 */
const IMPORT_DETAILS_FIELD_MASK = 'id,location,types'

const IMPORT_DETAILS_TIMEOUT_MS = 5_000

export type ImportDetailsResult =
  | { kind: 'ok'; place: ResolvedPlace; types: string[] }
  /** Google が知らない ID(404)・ID の形でない(400)。 */
  | { kind: 'not_found' }
  /** Google の上限(429)。 */
  | { kind: 'quota' }
  /** それ以外の全部(無効な鍵の 400・401・403・5xx・時間切れ・応答の形の違い)。 */
  | { kind: 'failed' }

/** 外部 JSON なので形を信用せず、4 つの値が揃っているときだけ通す。 */
function readBody(body: unknown): ImportDetailsResult {
  if (typeof body !== 'object' || body === null) return { kind: 'failed' }
  if (!('id' in body) || !('location' in body) || !('types' in body)) return { kind: 'failed' }

  const { id, location, types } = body
  if (typeof id !== 'string' || id.length === 0) return { kind: 'failed' }
  if (!Array.isArray(types) || !types.every((type) => typeof type === 'string')) return { kind: 'failed' }
  if (typeof location !== 'object' || location === null) return { kind: 'failed' }
  if (!('latitude' in location) || !('longitude' in location)) return { kind: 'failed' }

  const { latitude, longitude } = location
  if (typeof latitude !== 'number' || !Number.isFinite(latitude)) return { kind: 'failed' }
  if (typeof longitude !== 'number' || !Number.isFinite(longitude)) return { kind: 'failed' }
  return { kind: 'ok', place: { googlePlaceId: id, latitude, longitude }, types }
}

/** 投げない。Google の応答の中身は外へ出さない。 */
export async function fetchImportDetails(googlePlaceId: string): Promise<ImportDetailsResult> {
  // 外へ出る呼び出しの数え方。fetch の直前に固定の 1 行だけ。識別子・メモ・利用者を含めない
  console.log('places.import.details_call')

  try {
    const response = await fetch(`${PLACE_DETAILS_ENDPOINT}${encodeURIComponent(googlePlaceId)}`, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': serverEnv.googlePlacesApiKey,
        'X-Goog-FieldMask': IMPORT_DETAILS_FIELD_MASK,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(IMPORT_DETAILS_TIMEOUT_MS),
    })
    if (response.status === 404) return { kind: 'not_found' }
    if (response.status === 400) {
      // 無効な鍵も 400 で返る(details の reason が API_KEY_INVALID)。店の側の理由にしない
      return { kind: (await response.text()).includes('API_KEY_INVALID') ? 'failed' : 'not_found' }
    }
    if (response.status === 429) return { kind: 'quota' }
    if (!response.ok) return { kind: 'failed' }
    return readBody(await response.json())
  } catch {
    return { kind: 'failed' }
  }
}
