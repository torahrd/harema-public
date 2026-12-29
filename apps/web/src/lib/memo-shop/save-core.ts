/**
 * メモ型の画面の、店の保存の核(harema#454)。Server Action `saveMemoShop` と受け口 `POST /api/mobile/v1/memo-shops` が同じ手順を通る。
 *
 * 元は 3 通り: 店データの候補(`shopDataId`)・Google の候補(`googlePlaceId`)・書いた文字のまま(どちらも無い)。
 * 保存とリストへの追加は、DB の関数 `save_memo_shop` が 1 つのトランザクションで行う(途中で失敗したら何も残らない)。
 * 純粋: 通信と DB は依存として受ける。入力の検証と利用者の確かめは、呼び出し側が先に済ませる。
 */
import type { SaveMemoShopParsed, SaveMemoShopResult } from '@harema/shared/validations'
import type { ResolvedPlace } from '../places/details'
import type { FetchShopDataResult } from './shop-data'
import { sourceTitleJobOf, type SourceTitleJob } from './title-core'

/** `save_memo_shop` に渡す値(利用者の ID は入れない。関数がトークンの `sub` を使う)。 */
export type MemoShopRow = {
  id: string | null
  placeId: string | null
  shopDataId: string | null
  shopName: string | null
  genre: string | null
  area: string | null
  shopLatitude: number | null
  shopLongitude: number | null
  status: SaveMemoShopParsed['status']
  memo: string | null
  sourceText: string | null
  sourceTitle: string | null
  listIds: string[]
}

export type SaveMemoShopRowResult =
  | { ok: true; id: string; outcome: 'created' | 'exists' | 'already_saved' }
  | { ok: false; code: string | null; message: string | null }

export type SaveMemoShopDeps = {
  readGate: () => Promise<'open' | 'closed' | 'failed'>
  fetchShop: (shopDataId: string) => Promise<FetchShopDataResult>
  fetchPlaceLocation: (googlePlaceId: string) => Promise<ResolvedPlace | null>
  upsertVerifiedPlace: (place: ResolvedPlace) => Promise<string>
  saveRow: (row: MemoShopRow) => Promise<SaveMemoShopRowResult>
}

export type SaveMemoShopRun = {
  result: SaveMemoShopResult
  /** 応答の後に Google の店と結びに行く行(店データの店だけ)。 */
  linkId: string | null
  /** 応答の後に題を取りに行く行(新しく作った時だけ)。 */
  titleJob: SourceTitleJob | null
}

type Failure = Exclude<Extract<SaveMemoShopResult, { ok: false }>['reason'], 'already_saved'>

const fail = (reason: Failure): SaveMemoShopRun => ({ result: { ok: false, reason }, linkId: null, titleJob: null })

/** DB の誤りの読み替え。他人・無いリストの 42501(RLS)は、同意の門の 42501 と文で分ける。 */
function failureOf(error: { code: string | null; message: string | null }): Failure {
  if (error.code === '42501' && error.message === 'consent_required') return 'consent_required'
  if (error.message === 'not authenticated') return 'unauthenticated'
  return 'failed'
}

export async function runSaveMemoShop(input: SaveMemoShopParsed, deps: SaveMemoShopDeps): Promise<SaveMemoShopRun> {
  const row: MemoShopRow = {
    id: input.saveId ?? null,
    placeId: null,
    shopDataId: null,
    shopName: input.shopName ?? null,
    genre: input.genre ?? null,
    area: input.area ?? null,
    shopLatitude: null,
    shopLongitude: null,
    status: input.status,
    memo: input.memo,
    sourceText: input.sourceText,
    sourceTitle: input.sourceTitle,
    listIds: input.listIds,
  }

  if (input.shopDataId !== null) {
    const fetched = await deps.fetchShop(input.shopDataId)
    if (!fetched.ok) return fail('failed')
    const { shop } = fetched
    if (shop === null) return fail('shop_not_found')
    row.shopDataId = input.shopDataId
    row.shopName = input.shopName ?? shop.shopName
    // 渡さない(undefined)= 店データの値・null = 空欄
    if (input.genre === undefined) row.genre = shop.genre
    if (input.area === undefined) row.area = shop.area
    row.shopLatitude = shop.latitude
    row.shopLongitude = shop.longitude
  } else if (input.googlePlaceId !== null) {
    // 名前などを付ける時だけ、Google を呼ぶ前に門を見る(同意していない人の保存で、課金だけが起きるのを防ぐ)
    if (row.shopName !== null || row.genre !== null || row.area !== null) {
      const gate = await deps.readGate()
      if (gate !== 'open') return fail(gate === 'closed' ? 'consent_required' : 'failed')
    }
    const resolved = await deps.fetchPlaceLocation(input.googlePlaceId)
    if (resolved === null) return fail('place_not_found')
    try {
      row.placeId = await deps.upsertVerifiedPlace(resolved)
    } catch {
      return fail('failed')
    }
  }

  const saved = await deps.saveRow(row)
  if (!saved.ok) return fail(failureOf(saved))
  if (saved.outcome === 'already_saved') {
    return { result: { ok: false, reason: 'already_saved', id: saved.id }, linkId: null, titleJob: null }
  }
  return {
    result: { ok: true, id: saved.id, mode: saved.outcome },
    linkId: input.shopDataId !== null ? saved.id : null,
    titleJob:
      saved.outcome === 'created'
        ? sourceTitleJobOf({ savedPlaceId: saved.id, sourceText: input.sourceText, sourceTitle: input.sourceTitle })
        : null,
  }
}
