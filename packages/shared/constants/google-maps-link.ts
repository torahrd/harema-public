/**
 * Google マップの外部リンクの公式 URL 形式(spec §7 の逐語形。Places の課金対象外)。
 * 店舗詳細の web と mobile が同じ物を使う(写さない)。`googlePlaceId` は Google の Place ID(URL に入るので呼び出し側で検証済みの値を渡す)。
 */
export function googleMapsHref(displayName: string, googlePlaceId: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(displayName)}&query_place_id=${googlePlaceId}`
}

/**
 * 共有のリストの見る画面の「Google マップで開く」(Maps URLs・鍵は要らない・Places の課金対象外)。
 * 共有のリストは店名を持たない(DB に店名は保存しない)ので、`query` に Place ID を入れ、`query_place_id` で店を指す
 * (ID が見つからない時に別の店へ飛ばさないため)。`googlePlaceId` は DB が返した値(`googlePlaceIdSchema` を通した物)を渡す。
 */
export function googleMapsPlaceHref(googlePlaceId: string): string {
  const id = encodeURIComponent(googlePlaceId)
  return `https://www.google.com/maps/search/?api=1&query=${id}&query_place_id=${id}`
}
