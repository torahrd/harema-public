import { shopSearchResponseSchema, type ShopSearchResponse } from '@harema/shared/shop-search'

/**
 * 書いた字から店のデータの候補を探す(web の画面が呼ぶ口。`POST /api/shops/search`・cookie のログイン)。
 * 応答の形は信用せず、読めない・通信の失敗・中断は `failed`(投げない)。字は本文だけに入れ、URL に入れない。
 */
export async function searchShops(query: string, signal?: AbortSignal): Promise<ShopSearchResponse> {
  try {
    const response = await fetch('/api/shops/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal,
    })
    const parsed = shopSearchResponseSchema.safeParse(await response.json())
    if (parsed.success) return parsed.data
  } catch {
    // 下の failed に畳む
  }
  return { ok: false, reason: 'failed' }
}
