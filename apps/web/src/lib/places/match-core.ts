/**
 * 公開の店データの店(名前と座標)と同じ店を、Google の候補から探す核(harema#454)。純粋: 通信・鍵・記録は依存として受ける。
 * `match-place.ts`(`server-only`)が実物を渡す。
 *
 * 違う店の営業時間を出すより、結ばない方が損が小さい。だから、確かめられる時(名前が合う飲食の候補がちょうど 1 つ)だけ `match` にする。
 */
import { classifyPlaceTypes } from '@harema/shared/constants'
import {
  AUTOCOMPLETE_FIELD_MASK,
  AUTOCOMPLETE_URL,
  PLACES_DEFAULT_LANGUAGE,
  PLACES_REGION_CODE,
  readAutocompleteResponse,
} from './mobile-places-core'

/**
 * - `match`: 名前が合う飲食の候補がちょうど 1 つ在った
 * - `none`: 合う候補が無い・2 つ以上で決められない
 * - `failed`: 通信の失敗・時間切れ・上限・応答の形が違う(合わなかったと記録しない)
 */
export type MatchGooglePlaceResult =
  | { kind: 'match'; placeId: string }
  | { kind: 'none' }
  | { kind: 'failed' }

export type ShopToMatch = { name: string; latitude: number; longitude: number }

/** 候補を探す円の半径(メートル)。 */
export const MATCH_RADIUS_METERS = 200
const MATCH_TIMEOUT_MS = 5_000
/** 片方がもう片方を含む時に要る、短い側の字数(正規化の後)。 */
const CONTAINED_NAME_MIN_LENGTH = 3

/** 名前の区切り(空白・記号)。「ー」「々」は字として残る。 */
const SEPARATORS = /[\p{P}\p{S}\p{Z}\p{C}]+/u

/** NFKC・小文字にして、区切りで分けた語。 */
function wordsOf(name: string): string[] {
  return name.normalize('NFKC').toLowerCase().split(SEPARATORS).filter((word) => word.length > 0)
}

/** 店の種類の語。名前がこれだけの店は、含むだけでは同じ店と言えない(「居酒屋」と「居酒屋 花」)。 */
const KIND_WORDS: ReadonlySet<string> = new Set(
  [
    '居酒屋', 'カフェ', 'ラーメン', 'レストラン', '食堂', '寿司', '焼肉', '中華料理', '喫茶店', '焼き鳥', '焼きとり',
    'うどん', 'そば処', 'とんかつ', 'うなぎ', 'お好み焼き', 'たこ焼き', 'もつ鍋', 'ステーキ', 'ハンバーガー', 'カレー',
    'ピザ', 'ビストロ', 'ダイニング', 'イタリアン', 'フレンチ', 'コーヒー', 'コーヒーショップ', 'スナック', 'パン屋',
    'bar', 'cafe', 'restaurant', 'ramen', 'sushi', 'izakaya', 'bistro', 'dining', 'kitchen', 'coffee', 'pizza', 'curry',
  ].map((word) => wordsOf(word).join('')),
)

/** `long` の続いた語をつなぐと、ちょうど `key` になる所が在るか(= 区切りの所で切れている)。 */
function containsAtWordBoundary(long: readonly string[], key: string): boolean {
  for (let start = 0; start < long.length; start += 1) {
    let joined = ''
    for (let end = start; end < long.length && joined.length < key.length; end += 1) {
      joined += long[end]
      if (joined === key) return true
    }
  }
  return false
}

/**
 * 2 つの名前が同じ店の名前と言えるか。空白と記号を除いて同じか、片方がもう片方を区切りの所で含む
 * (「AFURI」と「AFURI 恵比寿」は合う。「さくら」と「さくら水産」は合わない)。
 * 含む時は、短い側が 3 字以上で、種類の語だけでない事が要る(「鮨」と「鮨 さいとう」・「Bar」と「Bar Martha」は合わない)。
 */
export function isSameShopName(a: string, b: string): boolean {
  const wordsA = wordsOf(a)
  const wordsB = wordsOf(b)
  const keyA = wordsA.join('')
  const keyB = wordsB.join('')
  if (keyA.length === 0 || keyB.length === 0) return false
  if (keyA === keyB) return true
  const [shortWords, shortKey, longWords] = keyA.length < keyB.length ? [wordsA, keyA, wordsB] : [wordsB, keyB, wordsA]
  if ([...shortKey].length < CONTAINED_NAME_MIN_LENGTH) return false
  if (shortWords.every((word) => KIND_WORDS.has(word))) return false
  return containsAtWordBoundary(longWords, shortKey)
}

export type MatchPlaceDeps = {
  fetch: (url: string, init: RequestInit) => Promise<Response>
  apiKey: () => string
  /** 外へ出る呼び出しの直前に 1 回(識別子・店名・座標を渡さない)。 */
  onCall: () => void
}

export async function runMatchGooglePlace(
  shop: ShopToMatch,
  deps: MatchPlaceDeps,
): Promise<MatchGooglePlaceResult> {
  // 記号だけの名前は照らせないので、Google を呼ばない
  if (wordsOf(shop.name).length === 0) return { kind: 'none' }

  let json: unknown
  try {
    const init: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': deps.apiKey(),
        'X-Goog-FieldMask': AUTOCOMPLETE_FIELD_MASK,
      },
      body: JSON.stringify({
        input: shop.name,
        languageCode: PLACES_DEFAULT_LANGUAGE,
        regionCode: PLACES_REGION_CODE,
        locationRestriction: {
          circle: {
            center: { latitude: shop.latitude, longitude: shop.longitude },
            radius: MATCH_RADIUS_METERS,
          },
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(MATCH_TIMEOUT_MS),
    }
    deps.onCall()
    const response = await deps.fetch(AUTOCOMPLETE_URL, init)
    if (!response.ok) return { kind: 'failed' }
    json = await response.json()
  } catch {
    return { kind: 'failed' }
  }

  const groups = readAutocompleteResponse(json, classifyPlaceTypes)
  if (groups === null) return { kind: 'failed' }
  const matched = new Set(
    groups.food.filter((item) => isSameShopName(shop.name, item.mainText)).map((item) => item.placeId),
  )
  const [placeId] = matched
  return matched.size === 1 && placeId !== undefined ? { kind: 'match', placeId } : { kind: 'none' }
}
