/**
 * 検索の範囲(「飲食店以外を検索結果に含める」のスイッチ)の純粋な関数。
 * web と mobile の候補の枠が同じ並び・同じ出し分けを使う(react・Google の型は import しない)。
 * 出どころ: 所有者の決定 2026-11-05(UNIT.md 02:49 見出しなしで Google の順・02:50 文言)。
 */

export type SuggestionBucket = 'food' | 'location'

/**
 * 描く行の順。`store`(スイッチがオフ)は飲食だけ、`map`(オン)は飲食と場所を合わせて、
 * どちらも Google が返した順(`rank` の昇順)。見出しは無い。bucket は選んだ時の動きと注記に使う。
 */
export function suggestionRows<T extends { rank: number }>(
  mode: 'store' | 'map',
  groups: { food: readonly T[]; location: readonly T[] },
): { item: T; bucket: SuggestionBucket }[] {
  const rows: { item: T; bucket: SuggestionBucket }[] = groups.food.map((item) => ({
    item,
    bucket: 'food' as const,
  }))
  if (mode === 'map') {
    for (const item of groups.location) rows.push({ item, bucket: 'location' })
  }
  return rows.sort((a, b) => a.item.rank - b.item.rank)
}

/**
 * 候補の枠に何を描くか。行があれば 'rows'。行が 0 件でもスイッチがあれば 'switch-only'
 * (オフで地名を打つと飲食が 0 件になり、枠ごと消すとスイッチに辿り着けないため)。
 */
export function panelContent(input: {
  hasSwitch: boolean
  rowCount: number
}): 'none' | 'switch-only' | 'rows' {
  if (input.rowCount > 0) return 'rows'
  return input.hasSwitch ? 'switch-only' : 'none'
}

// ── 条件つきの 2 本目(日本全体に寄せた問い直し)。web と mobile の受け口が同じ関数を使う ──────────────────

/** 候補の枠の行の上限(今と同じ 5。Google の Autocomplete (New) が返す最大の件数)。 */
export const SUGGESTION_LIMIT = 5

/** 2 本目を判断するのに要る項目の形(`rank` は Google が返した順の 0 始まりの通し番号)。 */
export type WideSuggestion = {
  placeId: string
  mainText: string
  secondaryText: string
  rank: number
}

export type WideSuggestionGroups<T extends WideSuggestion> = {
  food: readonly T[]
  location: readonly T[]
}

/**
 * 照らすための正規化。全角・半角をそろえ(NFKC)、英字は小文字にする。ひらがなとカタカナは同じにしない。
 * 「東京都」は「東京」にする: 「京都」が「東京都」の部分の文字に当たってしまい、東京の店の住所の行(「日本、東京都…」)が
 * 「京都」を含む入力に当たると見なされて、京都の店を探す 2 本目が送られなくなるため。入力の語と候補の文の両方に同じ正規化をかける。
 */
export function normalizeForMatch(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/(東京)都/gu, '$1')
}

/**
 * 打った文字が、候補に「当たる」か。打った文字を空白(全角を含む)で語に分け、全ての語が
 * 候補の店名(`mainText`)と住所の行(`secondaryText`)をつないだ文(空白を除く)に含まれる時に真。
 * 語が 1 つも無い(空白だけの)入力は、広げても意味が無いので真。
 */
export function matchesQuery(
  input: string,
  item: Pick<WideSuggestion, 'mainText' | 'secondaryText'>,
): boolean {
  const words = input
    .split(/\s+/u)
    .map((word) => normalizeForMatch(word).replace(/\s+/gu, ''))
    .filter((word) => word.length > 0)
  if (words.length === 0) return true
  const haystack = normalizeForMatch(`${item.mainText} ${item.secondaryText}`).replace(/\s+/gu, '')
  return words.every((word) => haystack.includes(word))
}

/** 1 本目の候補(飲食と場所)のどれも打った文字に当たらない時に真(0 件も真)。2 本目を送る条件。 */
export function needsWideSearch<T extends WideSuggestion>(
  input: string,
  groups: WideSuggestionGroups<T>,
): boolean {
  return ![...groups.food, ...groups.location].some((item) => matchesQuery(input, item))
}

function rowsByRank<T extends WideSuggestion>(
  groups: WideSuggestionGroups<T>,
): { item: T; bucket: SuggestionBucket }[] {
  return suggestionRows('map', groups)
}

/**
 * 1 本目の候補(`local`)の後ろに、2 本目(`wide`)のうち打った文字に当たる店を足す。
 * 1 本目に同じ `placeId` がある店・当たらない店は足さない。合わせて `SUGGESTION_LIMIT` 行まで
 * (足す分だけ 1 本目の下から外す)。`rank` は 0 から通し番号に振り直す。飲食と場所の分けは、元の分けのまま。
 */
export function mergeWideSuggestions<T extends WideSuggestion>(
  input: string,
  local: WideSuggestionGroups<T>,
  wide: WideSuggestionGroups<T>,
): { food: T[]; location: T[] } {
  const localRows = rowsByRank(local)
  const seen = new Set(localRows.map((row) => row.item.placeId))
  const added: { item: T; bucket: SuggestionBucket }[] = []
  for (const row of rowsByRank(wide)) {
    if (added.length >= SUGGESTION_LIMIT) break
    if (seen.has(row.item.placeId) || !matchesQuery(input, row.item)) continue
    seen.add(row.item.placeId)
    added.push(row)
  }
  if (added.length === 0) return { food: [...local.food], location: [...local.location] }

  const merged = [...localRows.slice(0, SUGGESTION_LIMIT - added.length), ...added]
  const result: { food: T[]; location: T[] } = { food: [], location: [] }
  merged.forEach((row, index) => {
    result[row.bucket].push({ ...row.item, rank: index })
  })
  return result
}

async function fetchOrNull<T extends WideSuggestion, B>(
  fetchGroups: (bias: B) => Promise<WideSuggestionGroups<T> | null>,
  bias: B,
): Promise<WideSuggestionGroups<T> | null> {
  try {
    return await fetchGroups(bias)
  } catch {
    return null
  }
}

/**
 * 地図の検索の流れ(web の hook と mobile の受け口が同じ物を使う)。
 *   1. `fetchGroups(biases.local)` で 1 本目。失敗(null・投げた)なら 2 本目を呼ばずに null を返す。
 *   2. 1 本目のどの候補も打った文字に当たらない時だけ(`needsWideSearch`)、`shouldSendWide` が偽でなければ
 *      `fetchGroups(biases.wide)` で 2 本目。
 *   3. 2 本目が失敗(null・投げた)なら、黙って 1 本目を返す。取れたら `mergeWideSuggestions`。
 * `fetchGroups` は同じ入力・同じセッションの札で、寄せだけを変えて呼ぶ。
 */
export async function searchWithWideFallback<T extends WideSuggestion, B>(
  input: string,
  biases: { local: B; wide: B },
  fetchGroups: (bias: B) => Promise<WideSuggestionGroups<T> | null>,
  options: { shouldSendWide?: () => boolean } = {},
): Promise<{ food: T[]; location: T[] } | null> {
  const first = await fetchOrNull(fetchGroups, biases.local)
  if (first === null) return null
  const firstGroups = { food: [...first.food], location: [...first.location] }
  if (!needsWideSearch(input, first)) return firstGroups
  if (options.shouldSendWide !== undefined && !options.shouldSendWide()) return firstGroups
  const second = await fetchOrNull(fetchGroups, biases.wide)
  if (second === null) return firstGroups
  return mergeWideSuggestions(input, first, second)
}
