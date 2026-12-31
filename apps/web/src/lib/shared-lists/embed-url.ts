import { plusCode } from '@harema/shared/plus-code'

/**
 * Maps Embed API の枠の URL(見る画面の、開いている 1 店の iframe。無料・回数の上限なし・鍵は必須)。
 * `place` モードの `q`: Google の番号の在る店は `place_id:<ID>`、番号が無く座標の在る店は plus code(緯度経度は公式の文書に無い)。
 * 書いた字だけの店は枠を出さない(null)。店の名前では引かない(同じ名前の別の店が、その店として出る)。
 * 鍵の制限(HTTP リファラー)を効かせるには、iframe に
 * `referrerpolicy="strict-origin-when-cross-origin"`(ドメインだけ送る)を付ける(`EMBED_REFERRER_POLICY`)。
 * Maps JavaScript API・Place Details は使わない。`language` は表示言語(`ja`・`en`)。
 */
export const EMBED_REFERRER_POLICY = 'strict-origin-when-cross-origin'

export const EMBED_BASE_URL = 'https://www.google.com/maps/embed/v1/place'

export type EmbedPlace = {
  googlePlaceId: string | null
  position: { lat: number; lng: number } | null
}

export function buildEmbedSrc(args: { apiKey: string; place: EmbedPlace; language: 'ja' | 'en' }): string | null {
  const { googlePlaceId, position } = args.place
  const q =
    googlePlaceId !== null ? `place_id:${googlePlaceId}` : position === null ? null : plusCode(position.lat, position.lng)
  if (q === null) return null
  const params = new URLSearchParams()
  params.set('key', args.apiKey)
  params.set('q', q)
  params.set('language', args.language)
  return `${EMBED_BASE_URL}?${params.toString()}`
}
