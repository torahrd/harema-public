/**
 * 店のデータから候補を探す受け口の核(web の `/api/shops/search` と mobile の `/api/mobile/v1/shops/search` が通る)。
 *
 * 置き方の約束(`share-resolve-core.ts` と同じ): DB とログインの確かめは deps として受ける。`server-only` は入れない
 * (試験が直接読む。実物の配線は `search-deps.ts`)。
 *
 * 守るもの(製品 S):
 *   - 同意の確かめ(`shop_fields_open()`)が真の時だけ、書いた字を検索の関数に渡す。読めない時も渡さない。
 *   - web の口は Origin → JSON → ログイン → 本文の順。ログインが通るまで本文を読まない。
 *   - 書いた字・候補・例外の中身をログに出さない(`console` を使わない)。
 */
import {
  shopSearchInputSchema,
  shopSearchResponseSchema,
  type ShopSearchResponse,
} from '@harema/shared/shop-search'

/** 権限なし。`search_shops` は、改定に同意していない時にこの SQLSTATE で断る。 */
const INSUFFICIENT_PRIVILEGE = '42501'

/** web の口の本文の byte の上限(100 字は、全部を \u の形で書いても 1,200 byte)。 */
export const SHOP_SEARCH_BODY_MAX_BYTES = 4096

export type ShopSearchDeps = {
  /** 本人が改定に同意しているか(`shop_fields_open()`)。 */
  readOpen(): Promise<{ data: unknown; error: unknown }>
  /** 候補を探す(`search_shops(p_query)`)。 */
  search(query: string): Promise<{ data: unknown; error: { code?: string } | null }>
}

export type ShopSearchResult = { status: number; body: ShopSearchResponse }

type FailureReason = Extract<ShopSearchResponse, { ok: false }>['reason']

function failure(status: number, reason: FailureReason): ShopSearchResult {
  return { status, body: { ok: false, reason } }
}

/** 入力の検証 → 同意 → 検索 → 戻りの形の確かめ。ログインの確かめは呼び出し側が先に済ませる。 */
export async function runShopSearch(body: unknown, deps: ShopSearchDeps): Promise<ShopSearchResult> {
  const input = shopSearchInputSchema.safeParse(body)
  if (!input.success) return failure(400, 'invalid_input')
  try {
    const open = await deps.readOpen()
    // 読めなかった時を「同意していない」と読まない(同意した人に、お知らせを出し直してしまう)
    if (open.error) return failure(500, 'failed')
    if (open.data !== true) return failure(403, 'consent_required')

    const found = await deps.search(input.data.query)
    if (found.error) {
      return found.error.code === INSUFFICIENT_PRIVILEGE ? failure(403, 'consent_required') : failure(500, 'failed')
    }
    const row = found.data
    if (typeof row !== 'object' || row === null) return failure(500, 'failed')
    const response = shopSearchResponseSchema.safeParse({ ...row, ok: true })
    return response.success ? { status: 200, body: response.data } : failure(500, 'failed')
  } catch {
    return failure(500, 'failed')
  }
}

export type ShopSearchPostInput = {
  origin: string | null
  contentType: string | null
  /** 本文を読む(上限を超えたら null)。ログインが通った後にだけ呼ばれる。 */
  readBody: () => Promise<string | null>
}

export type ShopSearchPostDeps = {
  appUrl: string
  isSignedIn(): Promise<boolean>
  makeDeps(): Promise<ShopSearchDeps>
}

/** web の口の順そのもの: Origin(403)→ JSON(415)→ ログイン(401)→ 本文(413・400)→ `runShopSearch`。 */
export async function runShopSearchPost(
  input: ShopSearchPostInput,
  deps: ShopSearchPostDeps,
): Promise<ShopSearchResult> {
  try {
    if (input.origin !== new URL(deps.appUrl).origin) return failure(403, 'invalid_input')
    if (!/^application\/json\s*(;|$)/i.test(input.contentType ?? '')) return failure(415, 'invalid_input')
    if (!(await deps.isSignedIn())) return failure(401, 'unauthenticated')

    let body: unknown
    try {
      const text = await input.readBody()
      if (text === null) return failure(413, 'invalid_input')
      body = JSON.parse(text)
    } catch {
      return failure(400, 'invalid_input')
    }
    return await runShopSearch(body, await deps.makeDeps())
  } catch {
    // 設定の誤り・ログインの確かめの例外。確かめられないので先へ進まない
    return failure(500, 'failed')
  }
}
