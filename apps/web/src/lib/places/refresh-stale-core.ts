/**
 * 座標が消えた(29 日を超えた)保存の店を取り直す核(spec §4.3)。純粋: Places・admin・DB・時計・乱数は依存として受ける。
 * `server-only` の `refresh-stale.ts` が実物の依存(`fetchPlaceLocation`・`upsertVerifiedPlace`・`Date.now`・`Math.random`)を渡す。
 *
 * - `refreshTargets`: 本人の行から、その scope の取り直しの対象を選ぶ。web の `/map`・`/saved` と iPhone の受け口が同じ関数を通る
 *   (対象の選び方が片方だけ変わる漏れを防ぐ)。
 * - `runStaleRefresh`: 古い行を無作為に `PLACE_REFRESH_BATCH_LIMIT` 件まで取り直す(判定・抽出は従来の `refreshStalePlaces` のまま)。
 * - `runMobileRefreshStale`: iPhone の受け口の核。Zod → 本人の行の読み取り → 対象の選び方 → 取り直し → 件数だけ返す。
 *   本文は `scope` だけで、端末から来た ID では Google を呼ばない(読んだ行の ID だけが渡る)。
 *
 * 値の import は shared の定数と Zod だけ。
 */
import { PLACE_CACHE_TTL_DAYS, PLACE_REFRESH_BATCH_LIMIT } from '@harema/shared/constants'
import type { ResolvedPlace } from './details'
import {
  isStatusInRefreshScope,
  refreshStaleRequestSchema,
  type RefreshStaleResponse,
  type RefreshStaleScope,
} from '@harema/shared/validations'

/** リフレッシュに要る最小の行。呼び出し側の行型はこれを含んでいればよい。 */
export type RefreshablePlace = {
  google_place_id: string
  cached_at: string
}

/** 対象を選ぶ元の行(`saved_places` の `status` と、join した `places`)。 */
export type RefreshSourceRow = {
  status: string
  /** 店データの座標(scope `memo` の時だけ読む)。在る行は、Google の座標を使わないので取り直さない。 */
  shop_latitude?: number | null
  places: RefreshablePlace | null
}

/** places の無い行は落とし、scope の状態の行だけを返す。`memo` は、自分の座標(店データ)を持つ行も落とす。 */
export function refreshTargets(
  rows: readonly RefreshSourceRow[],
  scope: RefreshStaleScope,
): RefreshablePlace[] {
  return rows.flatMap((row) => {
    if (row.places === null || !isStatusInRefreshScope(row.status, scope)) return []
    if (scope === 'memo' && typeof row.shop_latitude === 'number') return []
    return [row.places]
  })
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

function isStale(place: RefreshablePlace, now: number): boolean {
  const cachedAt = Date.parse(place.cached_at)
  // 解釈できない cached_at は「古い」に倒す(黙って新しい扱いにすると更新されなくなる)。
  if (Number.isNaN(cachedAt)) return true
  return now - cachedAt > PLACE_CACHE_TTL_DAYS * MS_PER_DAY
}

/**
 * 無作為に `limit` 件まで取る。要素ごとに乱数キーを 1 つ引いてから並べ替える形なので、
 * 比較関数の中で乱数を返す(順序が非推移的になり分布が偏る)書き方とは別物。
 */
function sampleUpTo<T>(items: readonly T[], limit: number, random: () => number): T[] {
  if (items.length <= limit) return [...items]
  return items
    .map((item) => ({ item, key: random() }))
    .sort((left, right) => left.key - right.key)
    .slice(0, limit)
    .map(({ item }) => item)
}

export type StaleRefreshDeps = {
  /** 実在すれば座標つき、無い・失敗なら null(`fetchPlaceLocation`)。 */
  fetchLocation: (googlePlaceId: string) => Promise<ResolvedPlace | null>
  /** 検証済みの座標で places を更新する(`upsertVerifiedPlace`)。 */
  upsert: (place: ResolvedPlace) => Promise<unknown>
  now: () => number
  random: () => number
}

export type StaleRefreshResult = {
  /** 取り直しに選んだ件数(最大 `PLACE_REFRESH_BATCH_LIMIT`)。 */
  picked: number
  /** upsert が通った件数。 */
  refreshed: number
  /** fetch・upsert が投げた理由。 */
  failures: unknown[]
}

/**
 * 古い行を無作為に `PLACE_REFRESH_BATCH_LIMIT` 件まで取り直す。**古い順に切らない**(失敗した行は `cached_at` が更新されず、
 * 古い順では以後も先頭に居座り、健全な行に順番が回らなくなる)。fetch が null の行(Google から引けない店)は異常ではなく、
 * 何も書かない。1 件の失敗が他を巻き込まないよう `allSettled`。投げない(失敗は `failures` に入れて返す)。
 */
export async function runStaleRefresh(
  places: readonly RefreshablePlace[],
  deps: StaleRefreshDeps,
): Promise<StaleRefreshResult> {
  const now = deps.now()
  const stale = sampleUpTo(
    places.filter((place) => isStale(place, now)),
    PLACE_REFRESH_BATCH_LIMIT,
    deps.random,
  )
  if (stale.length === 0) return { picked: 0, refreshed: 0, failures: [] }

  const settled = await Promise.allSettled(
    stale.map(async (place): Promise<boolean> => {
      const resolved = await deps.fetchLocation(place.google_place_id)
      if (!resolved) return false
      await deps.upsert(resolved)
      return true
    }),
  )

  let refreshed = 0
  const failures: unknown[] = []
  for (const result of settled) {
    if (result.status === 'rejected') failures.push(result.reason)
    else if (result.value) refreshed += 1
  }
  return { picked: stale.length, refreshed, failures }
}

export type MobileRefreshStaleDeps = {
  /** 本人のトークンの client(own-only RLS)で保存の行を読む。失敗は投げる(包みが 500 にする)。 */
  readRows: (scope: RefreshStaleScope) => Promise<RefreshSourceRow[]>
  /** 対象の行を取り直す(実物は `runStaleRefresh`)。 */
  refresh: (places: readonly RefreshablePlace[]) => Promise<StaleRefreshResult>
  /** 一部が失敗したときの記録(実物は `console.error`)。応答には出さない。 */
  report: (error: AggregateError) => void
}

export type MobileRefreshStaleResult =
  | { status: 200; body: RefreshStaleResponse }
  | { status: 400; body: { ok: false; error: 'invalid_input' } }

export async function runMobileRefreshStale(
  body: unknown,
  deps: MobileRefreshStaleDeps,
): Promise<MobileRefreshStaleResult> {
  const parsed = refreshStaleRequestSchema.safeParse(body)
  if (!parsed.success) return { status: 400, body: { ok: false, error: 'invalid_input' } }

  const rows = await deps.readRows(parsed.data.scope)
  const result = await deps.refresh(refreshTargets(rows, parsed.data.scope))
  if (result.failures.length > 0) {
    deps.report(
      new AggregateError(
        result.failures,
        `30 日リフレッシュ(mobile): ${result.picked} 件中 ${result.failures.length} 件が失敗した`,
      ),
    )
  }
  return { status: 200, body: { ok: true, refreshed: result.refreshed } }
}
