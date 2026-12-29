/**
 * 店データの店を Google の店と結ぶ核(harema#454)。確かめられない時は結ばない(違う店の営業時間を出さない)。
 * 純粋: Google・DB・時計は依存として受ける。
 *
 * 候補の 1 日の上限は店を探す全員と共用なので、結べなかった行には時刻(`google_checked_at`)を書き、30 日は引き直さない。
 * 失敗(通信・時間切れ)の時は書かない(次に開いた時にやり直す)。
 */
import {
  resolveMemoGooglePlaceIdInputSchema,
  type ResolveMemoGooglePlaceIdResult,
} from '@harema/shared/validations'
import type { MatchGooglePlaceResult, ShopToMatch } from '../places/match-core'
import type { FetchShopDataResult, ShopData } from './shop-data'

const RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000

export type LinkMemoShopRow = {
  /** 結べた店の Google の識別子(まだなら null)。 */
  googlePlaceId: string | null
  shopDataId: string | null
  hasShopLocation: boolean
  googleCheckedAt: string | null
}

export type LinkMemoShopDeps = {
  readGate: () => Promise<'open' | 'closed' | 'failed'>
  /** 本人の行。無ければ `row: null`。 */
  readRow: (savedPlaceId: string) => Promise<{ ok: true; row: LinkMemoShopRow | null } | { ok: false }>
  fetchShop: (shopDataId: string) => Promise<FetchShopDataResult>
  match: (shop: ShopToMatch) => Promise<MatchGooglePlaceResult>
  /** places の行を用意する。投げることがある。 */
  ensurePlaceId: (googlePlaceId: string) => Promise<string>
  /** `place_id` が空の時だけ書く。`linked: false` = 0 行。`conflict` = 同じ店の行が別に在る(23505)。 */
  linkRow: (args: { savedPlaceId: string; placeId: string }) => Promise<{ ok: true; linked: boolean } | { ok: false; conflict: boolean }>
  /** 今の時刻を書く。書けなくても(門を読んだ後に閉じた時など)投げずに終わる。 */
  markChecked: (savedPlaceId: string) => Promise<void>
  now: () => number
}

/**
 * どこから呼んだか。`after_save` = 保存の応答の後(識別子を受け取る画面が無い)・`screen` = 店の画面から。サーバのコードだけが渡す。
 * 分けるのは、同じ店の Google の行が別に在って結べない時だけ: `after_save` で時刻を書くと、本人が 1 回も営業時間を開けないまま 30 日たつ。
 */
export type LinkOrigin = 'after_save' | 'screen'

const found = (googlePlaceId: string | null): ResolveMemoGooglePlaceIdResult => ({ ok: true, googlePlaceId })
const FAILED: ResolveMemoGooglePlaceIdResult = { ok: false, reason: 'failed' }

const toMatch = (shop: ShopData): ShopToMatch => ({
  name: shop.shopName,
  latitude: shop.latitude,
  longitude: shop.longitude,
})

function checkedRecently(checkedAt: string | null, now: number): boolean {
  if (checkedAt === null) return false
  const time = Date.parse(checkedAt)
  return !Number.isNaN(time) && now - time < RETRY_AFTER_MS
}

/** 保存した行を結ぶ。 */
export async function runLinkMemoShop(
  savedPlaceId: string,
  origin: LinkOrigin,
  deps: LinkMemoShopDeps,
): Promise<ResolveMemoGooglePlaceIdResult> {
  const read = await deps.readRow(savedPlaceId)
  if (!read.ok) return FAILED
  const { row } = read
  if (row === null) return { ok: false, reason: 'not_found' }
  if (row.googlePlaceId !== null) return found(row.googlePlaceId)
  if (row.shopDataId === null || !row.hasShopLocation) return found(null)
  if (checkedRecently(row.googleCheckedAt, deps.now())) return found(null)

  // 門が閉じていると時刻を書けず、30 日の止めが効かない。だから Google を呼ぶ前に見る
  const gate = await deps.readGate()
  if (gate !== 'open') return { ok: false, reason: gate === 'closed' ? 'consent_required' : 'failed' }

  // 行の名前は本人が書き直せるので、照らすのは店データの名前だけ
  const fetched = await deps.fetchShop(row.shopDataId)
  if (!fetched.ok) return FAILED
  if (fetched.shop === null) return found(null)

  const matched = await deps.match(toMatch(fetched.shop))
  if (matched.kind === 'failed') return FAILED
  if (matched.kind === 'none') {
    await deps.markChecked(savedPlaceId)
    return found(null)
  }

  let placeId: string
  try {
    placeId = await deps.ensurePlaceId(matched.placeId)
  } catch {
    return FAILED
  }
  const linked = await deps.linkRow({ savedPlaceId, placeId })
  if (!linked.ok) {
    if (!linked.conflict) return FAILED
    if (origin === 'after_save') return found(null)
    await deps.markChecked(savedPlaceId)
    return found(matched.placeId)
  }
  if (linked.linked) return found(matched.placeId)

  // 0 行: 同時の別の要求が先に結んだか、行が消えた
  const again = await deps.readRow(savedPlaceId)
  if (!again.ok) return FAILED
  if (again.row === null) return { ok: false, reason: 'not_found' }
  return again.row.googlePlaceId === null ? FAILED : found(again.row.googlePlaceId)
}

/** 保存の前の店データの店を照らす。行・places・時刻のどれにも書かない。 */
async function runMatchShopData(shopDataId: string, deps: LinkMemoShopDeps): Promise<ResolveMemoGooglePlaceIdResult> {
  const gate = await deps.readGate()
  if (gate !== 'open') return { ok: false, reason: gate === 'closed' ? 'consent_required' : 'failed' }
  const fetched = await deps.fetchShop(shopDataId)
  if (!fetched.ok) return FAILED
  if (fetched.shop === null) return { ok: false, reason: 'not_found' }
  const matched = await deps.match(toMatch(fetched.shop))
  if (matched.kind === 'failed') return FAILED
  return found(matched.kind === 'match' ? matched.placeId : null)
}

/** 画面から呼ぶ 2 つの口(Server Action と受け口)の手順。Zod → `openDeps()`(中で利用者を確かめ、偽なら null)→ 照らし。 */
export async function runResolveMemoGooglePlaceId(
  input: unknown,
  openDeps: () => Promise<LinkMemoShopDeps | null> | LinkMemoShopDeps,
): Promise<ResolveMemoGooglePlaceIdResult> {
  const parsed = resolveMemoGooglePlaceIdInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const deps = await openDeps()
  if (deps === null) return { ok: false, reason: 'unauthenticated' }
  return 'savedPlaceId' in parsed.data
    ? await runLinkMemoShop(parsed.data.savedPlaceId, 'screen', deps)
    : await runMatchShopData(parsed.data.shopDataId, deps)
}
