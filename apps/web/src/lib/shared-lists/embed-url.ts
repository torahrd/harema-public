/**
 * Maps Embed API の枠の URL(見る画面の店ごとの iframe。無料・回数の上限なし・鍵は必須)。
 * `place` モードの `q=place_id:<ID>`。鍵の制限(HTTP リファラー)を効かせるには、iframe に
 * `referrerpolicy="strict-origin-when-cross-origin"`(ドメインだけ送る)を付ける(`EMBED_REFERRER_POLICY`)。
 * Maps JavaScript API・Place Details は使わない。`language` は表示言語(`ja`・`en`)。
 */
export const EMBED_REFERRER_POLICY = 'strict-origin-when-cross-origin'

export const EMBED_BASE_URL = 'https://www.google.com/maps/embed/v1/place'

export function buildEmbedSrc(args: { apiKey: string; googlePlaceId: string; language: 'ja' | 'en' }): string {
  const params = new URLSearchParams()
  params.set('key', args.apiKey)
  params.set('q', `place_id:${args.googlePlaceId}`)
  params.set('language', args.language)
  return `${EMBED_BASE_URL}?${params.toString()}`
}
