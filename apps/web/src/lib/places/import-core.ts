/**
 * Google マップの保存リストの取り込みの核(Server Action `importPlaces`。harema#119)。選んだ全部を、1 回の呼び出しで終わりまで進める。
 *
 * 順序に意味がある:
 *   1. 本人の確かめ(`getUser` = 署名・iss・aud・期限を検証した ID トークンの `sub`)
 *   2. 入力の検証(shared の Zod)
 *   3. 本人が既に保存した店を分ける(件数も Google も使わない)
 *   4. 追加先が一時リストの時だけ、一時リストの門と同意(`readSharedGate`)。件数を使う前に断る
 *   5. 件数を取る(`claim`。取り込みの門もここ。DB の `claim_place_import`)。**取れた数だけ** Google に出る。取った件数は失敗しても戻さない
 *   6. 店を確かめる(同時 5 本)。飲食店だけを `places` に書く(検証済みの座標・用途限定の admin 関数)
 *   7. `save`(DB の `save_imported_places`)で、保存と追加先への追加を 1 つのトランザクションで行う。失敗と例外は、同じ引数で 1 回だけ呼び直す
 *      (DB の関数は、同じ入力で同じ結果になるので、二重に作らない)
 *
 * 追加しない・リスト: 「行きたい」に保存する(既にある行は変えない)。一時リスト: 一時リストにだけ入れ、保存しない。
 * 結果は入力の並びのとおり 1 対 1。`saved_places` の識別子を返さない。DB・Google・cookie は依存として受け、値の import は shared だけ。
 */
import { isFoodPlaceType } from '@harema/shared/constants'
import {
  importPlacesInputSchema,
  type ImportLimitReason,
  type ImportTarget,
  type ImportTargetResult,
} from '@harema/shared/validations'
import type { ResolvedPlace } from './details'
import type { ImportDetailsResult } from './import-details'

const DETAILS_CONCURRENCY = 5

/**
 * 1 店ごとの結果。
 * - `saved` 保存した・`already` 前から保存していた(変えていない)。追加先が一時リストの時は、どちらも出ない
 * - `added` 終わった時に、追加先の一時リストに在る(前から在った店も)・`not_added` 確かめは通ったが、一時リストに入らなかった(理由は `target`)
 * - `not_food` 飲食店でない・`not_found` Google が知らない・`failed` 一時の失敗(通信・書込)
 * - `quota` Google の上限(429)・`limit` 取り込みの件数の上限で、Google に確かめていない
 */
export type ImportPlaceOutcome =
  | 'saved'
  | 'already'
  | 'added'
  | 'not_added'
  | 'not_food'
  | 'not_found'
  | 'failed'
  | 'quota'
  | 'limit'

export type ImportPlacesResult =
  | {
      ok: true
      outcomes: ImportPlaceOutcome[]
      /** 件数が足りなかった理由(一部だけ取れた時も入る)。足りた時・件数を取らなかった時は null。 */
      reason: ImportLimitReason | null
      /** 追加先の結果。追加しない・入れる店が 0 件・書込の失敗は null。 */
      target: ImportTargetResult | null
    }
  /** `consent_required` は、追加先が一時リストの時だけ。 */
  | { ok: false; reason: 'unauthenticated' | 'invalid_input' | 'closed' | 'consent_required' | 'failed' }

/** 書込に渡す 1 店。`saved` = 始めた時に本人が保存していた(DB は保存し直さない)。 */
export type ImportSavePlace = { placeId: string; memo: string | null; saved: boolean }

export type ImportSaved = {
  /** `saved_places` に新しく入った店(`places.id`)。 */
  newPlaceIds: string[]
  /** 渡した店のうち、追加先の一時リストに在る店(`places.id`)。 */
  sharedPlaceIds: string[]
  target: ImportTargetResult | null
}

export type ImportDeps = {
  /** 渡した ID のうち、本人が既に保存している店。 */
  findSaved: (args: {
    userId: string
    googlePlaceIds: string[]
  }) => Promise<{ ok: true; rows: { googlePlaceId: string; placeId: string }[] } | { ok: false }>
  /** 保存していない店を一時リストに入れてよいか(門と同意)。 */
  readSharedGate: () => Promise<'open' | 'closed' | 'consent_required'>
  /** 件数を取る。門が閉じている(改定に未同意・適用の前)は `closed`。 */
  claim: (
    count: number,
  ) => Promise<
    { ok: true; granted: number; reason: ImportLimitReason | null } | { ok: false; reason: 'closed' | 'failed' }
  >
  fetchDetails: (googlePlaceId: string) => Promise<ImportDetailsResult>
  /** 検証済みの座標を places に書き、`places.id` を返す。投げることがある。 */
  upsertVerifiedPlace: (place: ResolvedPlace) => Promise<string>
  /** 保存と追加先への追加(1 つのトランザクション)。本人は DB が JWT から決める。投げることがある。 */
  save: (args: {
    places: ImportSavePlace[]
    target: ImportTarget | null
  }) => Promise<({ ok: true } & ImportSaved) | { ok: false }>
}

export type ImportCoreEnv = {
  /** 検証済みの利用者。偽・判定不能なら null。 */
  getUser: () => Promise<{ id: string } | null>
  /** 要求ごとの依存。本人の確かめと入力の検証が通った後にだけ呼ぶ。 */
  openDeps: () => Promise<ImportDeps> | ImportDeps
}

/** 確かめて、飲食店なら places に書く。書込へ進める店だけ `placeId` を持つ。 */
async function checkPlace(
  googlePlaceId: string,
  deps: ImportDeps,
): Promise<{ placeId: string } | { outcome: ImportPlaceOutcome }> {
  try {
    const details = await deps.fetchDetails(googlePlaceId)
    if (details.kind !== 'ok') return { outcome: details.kind }
    if (!isFoodPlaceType(details.types)) return { outcome: 'not_food' }
    // 応答の id は送った ID と違うことがある(公式の仕様)。今の保存と同じく、応答の id で書く
    return { placeId: await deps.upsertVerifiedPlace(details.place) }
  } catch {
    return { outcome: 'failed' }
  }
}

/** 書く。失敗と例外は、同じ引数で 1 回だけ呼び直す。2 回とも失敗なら null。投げない。 */
async function saveOnceMore(
  args: Parameters<ImportDeps['save']>[0],
  deps: ImportDeps,
): Promise<(ImportSaved & { retried: boolean }) | null> {
  for (const retried of [false, true]) {
    try {
      const result = await deps.save(args)
      if (result.ok) return { ...result, retried }
    } catch {
      // 下の呼び直しか、null へ
    }
  }
  return null
}

export async function runImportPlaces(input: unknown, env: ImportCoreEnv): Promise<ImportPlacesResult> {
  const user = await env.getUser()
  if (!user) return { ok: false, reason: 'unauthenticated' }
  const parsed = importPlacesInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid_input' }
  const { places, target } = parsed.data
  const intoShared = target?.kind === 'shared' || target?.kind === 'new_shared'
  const deps = await env.openDeps()

  const found = await deps.findSaved({ userId: user.id, googlePlaceIds: places.map((place) => place.googlePlaceId) })
  if (!found.ok) return { ok: false, reason: 'failed' }
  const savedIds = new Map(found.rows.map((row) => [row.googlePlaceId, row.placeId]))

  if (intoShared) {
    const gate = await deps.readSharedGate()
    if (gate !== 'open') return { ok: false, reason: gate }
  }

  /** 書込に渡せる店(入力と 1 対 1。渡せない店は null)。 */
  const ready: (ImportSavePlace | null)[] = places.map(({ googlePlaceId, memo }) => {
    const placeId = savedIds.get(googlePlaceId)
    return placeId === undefined ? null : { placeId, memo, saved: true }
  })
  const outcomes: ImportPlaceOutcome[] = ready.map((place) => (place === null ? 'limit' : 'already'))
  const unsaved = places.flatMap((place, index) => (ready[index] ? [] : [{ ...place, index }]))

  let reason: ImportLimitReason | null = null
  if (unsaved.length > 0) {
    const claim = await deps.claim(unsaved.length)
    if (!claim.ok) return { ok: false, reason: claim.reason }
    reason = claim.reason
    const checking = unsaved.slice(0, claim.granted)
    for (let start = 0; start < checking.length; start += DETAILS_CONCURRENCY) {
      await Promise.all(
        checking.slice(start, start + DETAILS_CONCURRENCY).map(async ({ googlePlaceId, memo, index }) => {
          const checked = await checkPlace(googlePlaceId, deps)
          if ('outcome' in checked) outcomes[index] = checked.outcome
          else ready[index] = { placeId: checked.placeId, memo, saved: false }
        }),
      )
    }
  }

  const saving = ready.filter((place) => place !== null)
  // 書く物が無い(追加先が無ければ、保存済みの店だけの時も)。空のリストは作らない
  if (target === null ? saving.every((place) => place.saved) : saving.length === 0) {
    return { ok: true, outcomes, reason, target: null }
  }

  const result = await saveOnceMore({ places: saving, target }, deps)
  if (result === null) {
    ready.forEach((place, index) => {
      // 保存済みの店は、前のまま残っている。一時リストの時は、どこにも入っていないので失敗
      if (place !== null && (intoShared || !place.saved)) outcomes[index] = 'failed'
    })
    return { ok: true, outcomes, reason, target: null }
  }

  if (intoShared) {
    const inList = new Set(result.sharedPlaceIds)
    ready.forEach((place, index) => {
      if (place !== null) outcomes[index] = inList.has(place.placeId) ? 'added' : 'not_added'
    })
  } else {
    const newIds = new Set(result.newPlaceIds)
    // 別の ID を送った 2 店が同じ店に行き着いたら、先の 1 つだけを「保存した」と数える
    const counted = new Set(saving.filter((place) => place.saved).map((place) => place.placeId))
    ready.forEach((place, index) => {
      if (place === null || place.saved) return
      // 呼び直した時は、1 回目が実は入っていて、2 回目の「新しく入った店」に出ないことがある
      const isNew = !counted.has(place.placeId) && (result.retried || newIds.has(place.placeId))
      outcomes[index] = isNew ? 'saved' : 'already'
      counted.add(place.placeId)
    })
  }
  return { ok: true, outcomes, reason, target: result.target }
}
