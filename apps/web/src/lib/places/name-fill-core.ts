/**
 * 名前の無い保存した店に、公開の店データの名前・ジャンル・場所を付ける核(harema#454)。純粋: DB・Google は依存として受ける。
 * `server-only` の `name-fill.ts` が実物の依存(RPC 2 つと `matchGooglePlace`)を渡す。
 *
 * - 同じ店だと決めるのは、店データの店で引いた Google の id が、保存した店の Google の id と同じ時だけ。
 * - 保存した店ごとに、返った順(近い順)に 1 軒ずつ確かめ、同じ店が見つかったら残りは確かめない。店どうしは同時 `concurrency` 店まで。
 * - 失敗(`failed`・例外)した店は、合わなかったと記録せずに飛ばす(後でまた同じ軒から確かめる)。
 *   失敗が 2 店になったら、Google の上限や障害と見て、新しい店を始めない。もう始めた店は最後まで進める。
 *
 * 値の import は 0 件(型だけ)。
 */
import type { MatchGooglePlaceResult, ShopToMatch } from './match-place'

/** 確かめる店データ 1 軒(DB の `claim_shop_name_checks` の 1 行)。 */
export type NameFillShop = {
  savedPlaceId: string
  /** 保存した店の Google の id。 */
  googlePlaceId: string
  /** 店データの番号。 */
  shopId: number
  name: string
  latitude: number
  longitude: number
}

export type NameFillDeps = {
  /** 本人の、確かめる店を取る。返った軒数は 1 日の数に入っている。失敗は投げる。 */
  claim: () => Promise<NameFillShop[]>
  /** 店データの店で Google の候補を引く(`matchGooglePlace`)。 */
  match: (shop: ShopToMatch) => Promise<MatchGooglePlaceResult>
  /** 結果を書く。`shopId` が null なら、どれでもなかった。埋めた時だけ真。失敗は投げる。 */
  finish: (savedPlaceId: string, shopId: number | null) => Promise<boolean>
}

/** 件数だけ(識別子・店名・座標を入れない)。 */
export type NameFillResult = {
  /** 取った保存した店。 */
  places: number
  /** `match` を呼んだ回数。 */
  calls: number
  /** 名前を付けた店。 */
  filled: number
  /** 返った軒のどれでもなかった店。 */
  unmatched: number
  /** 失敗して飛ばした店。 */
  failed: number
  /** `claim` の失敗か、2 店目の失敗で、新しい店を始めるのをやめた。 */
  stopped: boolean
}

const STOP_AFTER_FAILED_PLACES = 2

/** 投げない。 */
export async function runNameFill(
  deps: NameFillDeps,
  options: { concurrency: number },
): Promise<NameFillResult> {
  const result: NameFillResult = { places: 0, calls: 0, filled: 0, unmatched: 0, failed: 0, stopped: false }

  const groups = new Map<string, NameFillShop[]>()
  try {
    for (const shop of await deps.claim()) {
      const group = groups.get(shop.savedPlaceId)
      if (group) group.push(shop)
      else groups.set(shop.savedPlaceId, [shop])
    }
  } catch {
    result.stopped = true
    return result
  }
  const queue = [...groups]
  result.places = queue.length

  /** 1 店を終わりまで進める。偽 = 失敗(何も記録しない)。 */
  async function checkPlace(savedPlaceId: string, shops: readonly NameFillShop[]): Promise<boolean> {
    try {
      for (const { googlePlaceId, shopId, name, latitude, longitude } of shops) {
        result.calls += 1
        const matched = await deps.match({ name, latitude, longitude })
        if (matched.kind === 'failed') return false
        if (matched.kind === 'match' && matched.placeId === googlePlaceId) {
          if (await deps.finish(savedPlaceId, shopId)) result.filled += 1
          return true
        }
      }
      await deps.finish(savedPlaceId, null)
      result.unmatched += 1
      return true
    } catch {
      return false
    }
  }

  let next = 0
  async function worker(): Promise<void> {
    while (!result.stopped) {
      const entry = queue[next]
      next += 1
      if (entry === undefined) return
      if (await checkPlace(entry[0], entry[1])) continue
      result.failed += 1
      if (result.failed >= STOP_AFTER_FAILED_PLACES) result.stopped = true
    }
  }

  const workers = Math.max(1, Math.min(options.concurrency, queue.length))
  await Promise.all(Array.from({ length: workers }, () => worker()))
  return result
}
