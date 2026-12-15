// WS-1〜WS-6・WH-1: 地図の検索の条件つきの 2 本目(日本全体に寄せた問い直し)の純粋な関数と、web の hook の配線。harema#411
// 実行: `pnpm --filter web test`(source は文字列で読む。関数は直接呼ぶ)。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { JAPAN_BIAS_BOUNDS } from '@harema/shared/constants'
import {
  SUGGESTION_LIMIT,
  matchesQuery,
  mergeWideSuggestions,
  needsWideSearch,
  normalizeForMatch,
  searchWithWideFallback,
} from '@harema/shared/search-scope'

const item = (placeId, mainText, secondaryText = '日本、東京都', rank = 0) => ({ placeId, mainText, secondaryText, rank })
const groups = (food = [], location = []) => ({ food, location })
/** 1 本目の候補を、飲食だけの rank 0.. の並びで作る。 */
const foods = (...pairs) => groups(pairs.map(([id, main, secondary], i) => item(id, main, secondary, i)))

const STARBUCKS_KYOTO = item('k1', 'スターバックス コーヒー 京都三条大橋店', '日本、京都府京都市中京区中島町１１３')
const STARBUCKS_GINZA = item('g1', 'スターバックス コーヒー 銀座店', '日本、東京都中央区銀座')

describe('WS-1 normalizeForMatch と matchesQuery', () => {
  it('全角英数・半角カナ・大文字をそろえる(ひらがなとカタカナは同じにしない)', () => {
    assert.equal(normalizeForMatch('ＡＢＣ１２３'), 'abc123')
    assert.equal(normalizeForMatch('ﾊﾟﾝ'), 'パン')
    assert.notEqual(normalizeForMatch('ぱん'), normalizeForMatch('パン'))
  })
  it('入力を空白(全角を含む)で語に分け、全ての語が店名+住所の行に含まれる時に真', () => {
    assert.equal(matchesQuery('スターバックス 京都', STARBUCKS_KYOTO), true)
    assert.equal(matchesQuery('スターバックス　京都', STARBUCKS_KYOTO), true)
    assert.equal(matchesQuery('スターバックス 京都', STARBUCKS_GINZA), false)
  })
  it('1 語でも含まれなければ偽・空の語は捨てる', () => {
    assert.equal(matchesQuery('スターバックス 大阪', STARBUCKS_KYOTO), false)
    assert.equal(matchesQuery('  スターバックス   ', STARBUCKS_KYOTO), true)
  })
  it('店名だけに含まれる 1 語の入力は真(今の 1 語の例の結果が変わらない)', () => {
    assert.equal(matchesQuery('パンとエスプレッソと', item('p', 'パンとエスプレッソと芝浦ギャラリー')), true)
    assert.equal(matchesQuery('パンとエスプレッソと', item('p', '別の店')), false)
  })
  it('「京都」は「東京都」の部分の文字に当たらない(東京の店の住所の行が京都の入力に当たると見ない)', () => {
    assert.equal(matchesQuery('京都', item('g', '銀座の店', '日本、東京都中央区')), false)
    assert.equal(matchesQuery('東京都', item('g', '銀座の店', '日本、東京都中央区')), true)
    assert.equal(matchesQuery('東京', item('g', '銀座の店', '日本、東京都中央区')), true)
    assert.equal(matchesQuery('京都', item('k', '嵐山の店', '日本、京都府京都市')), true)
  })
  it('店名と住所の行の空白は照らす時に無いものとする', () => {
    assert.equal(matchesQuery('コーヒー京都', STARBUCKS_KYOTO), true)
  })
})

describe('WS-2 needsWideSearch', () => {
  it('(a) 東京の 5 件(店名に打った文字を含む)→ 偽', () => {
    const local = foods(
      ['t1', 'パンとエスプレッソと東京＆TOKYO'],
      ['t2', 'EMBASSY TOKYO with BREAD,ESPRESSO&'],
      ['t3', 'パンとエスプレッソと'],
      ['t4', 'パンとエスプレッソと芝浦ギャラリー'],
      ['t5', 'パンとエスプレッソと まちあわせ'],
    )
    assert.equal(needsWideSearch('パンとエスプレッソと', local), false)
  })
  it('(b) どの候補も打った文字に当たらない → 真', () => {
    const local = foods(['t1', '芝浦ギャラリー'], ['t2', 'まちあわせ'], ['t3', 'パンとエスプレッソと'])
    assert.equal(needsWideSearch('パンとエスプレッソと嵐山庭園', local), true)
  })
  it('(c) 1 本目が 0 件 → 真', () => {
    assert.equal(needsWideSearch('嵐山庭園', groups()), true)
  })
  it('(d) 打った文字が全角、店名が半角でも当たると見る', () => {
    assert.equal(needsWideSearch('ＢＲＥＡＤ', foods(['t1', 'bread house'])), false)
  })
  it('(e) 場所の候補が当たる時も偽', () => {
    assert.equal(needsWideSearch('渋谷', groups([], [item('s1', '渋谷駅', '日本、東京都', 0)])), false)
  })
  it('(f) 1 本目に「スターバックス コーヒー 京都三条大橋店」(住所の行に京都)・入力「スターバックス 京都」→ 偽', () => {
    assert.equal(needsWideSearch('スターバックス 京都', foods(['k1', STARBUCKS_KYOTO.mainText, STARBUCKS_KYOTO.secondaryText])), false)
  })
  it('(g) 1 本目が東京の「スターバックス コーヒー 銀座店」だけ・入力「スターバックス 京都」→ 真(「京都」が当たらない)', () => {
    assert.equal(needsWideSearch('スターバックス 京都', foods(['g1', STARBUCKS_GINZA.mainText, STARBUCKS_GINZA.secondaryText])), true)
  })
})

describe('WS-3 mergeWideSuggestions', () => {
  const local5 = foods(['t1', '東京の店 1'], ['t2', '東京の店 2'], ['t3', '東京の店 3'], ['t4', '東京の店 4'], ['t5', '東京の店 5'])

  it('2 本目の当たる店を 1 本目の後ろに足す(「スターバックス 京都」)・rank は 0 から通し', () => {
    const local = foods(['g1', STARBUCKS_GINZA.mainText, STARBUCKS_GINZA.secondaryText])
    const wide = foods(['k1', STARBUCKS_KYOTO.mainText, STARBUCKS_KYOTO.secondaryText], ['g1', STARBUCKS_GINZA.mainText, STARBUCKS_GINZA.secondaryText])
    const merged = mergeWideSuggestions('スターバックス 京都', local, wide)
    assert.deepEqual(merged.food.map((x) => [x.placeId, x.rank]), [['g1', 0], ['k1', 1]])
    assert.deepEqual(merged.location, [])
  })
  it('1 本目と同じ placeId・打った文字に当たらない店は足さない', () => {
    const local = foods(['t1', '東京の店'])
    const wide = foods(['t1', '嵐山庭園 東京'], ['x1', '無関係の店'])
    assert.deepEqual(mergeWideSuggestions('嵐山庭園', local, wide), local)
  })
  it('1 本目 5 件 + 足す 1 件 → 1 本目の 5 件目が外れ、5 行', () => {
    const merged = mergeWideSuggestions('嵐山庭園', local5, foods(['k1', '嵐山庭園', '日本、京都府']))
    assert.equal(SUGGESTION_LIMIT, 5)
    assert.deepEqual(merged.food.map((x) => x.placeId), ['t1', 't2', 't3', 't4', 'k1'])
    assert.deepEqual(merged.food.map((x) => x.rank), [0, 1, 2, 3, 4])
  })
  it('1 本目 3 件 + 足す 1 件 → 4 行', () => {
    const local = foods(['t1', '東京の店 1'], ['t2', '東京の店 2'], ['t3', '東京の店 3'])
    const merged = mergeWideSuggestions('嵐山庭園', local, foods(['k1', '嵐山庭園', '日本、京都府']))
    assert.deepEqual(merged.food.map((x) => x.placeId), ['t1', 't2', 't3', 'k1'])
  })
  it('足す店の bucket(飲食・場所)は 2 本目の分けのまま・追加の項目(prediction など)は運ぶ', () => {
    const local = foods(['t1', '東京の店'])
    const wideStation = { ...item('s9', '嵐山駅', '日本、京都府', 0), prediction: { id: 'keep' } }
    const merged = mergeWideSuggestions('嵐山', local, groups([], [wideStation]))
    assert.deepEqual(merged.food.map((x) => x.placeId), ['t1'])
    assert.deepEqual(merged.location.map((x) => [x.placeId, x.rank]), [['s9', 1]])
    assert.deepEqual(merged.location[0].prediction, { id: 'keep' })
  })
  it('足す店が多くても合わせて 5 行まで', () => {
    const wide = foods(...Array.from({ length: 5 }, (_, i) => [`k${i}`, `嵐山庭園 ${i}`, '日本、京都府']))
    const merged = mergeWideSuggestions('嵐山庭園', local5, wide)
    assert.equal(merged.food.length + merged.location.length, 5)
  })
})

describe('WS-4 当たる時は fetchGroups を 1 回だけ呼び、1 本目をそのまま返す', () => {
  it('同じ順・同じ rank', async () => {
    const local = foods(['t1', 'パンとエスプレッソと'], ['t2', 'パンとエスプレッソと まちあわせ'])
    const calls = []
    const result = await searchWithWideFallback('パンとエスプレッソと', { local: 'L', wide: 'W' }, async (bias) => {
      calls.push(bias)
      return local
    })
    assert.deepEqual(calls, ['L'])
    assert.deepEqual(result, local)
  })
})

describe('WS-5 searchWithWideFallback の失敗の扱い', () => {
  const miss = foods(['t1', '東京の店'])
  const hit = foods(['k1', '嵐山庭園', '日本、京都府'])
  const run = (fetchGroups, options) =>
    searchWithWideFallback('嵐山庭園', { local: 'L', wide: 'W' }, fetchGroups, options)

  it('1 本目が null → null を返し、fetchGroups は 1 回', async () => {
    const calls = []
    assert.equal(await run(async (b) => (calls.push(b), null)), null)
    assert.deepEqual(calls, ['L'])
  })
  it('1 本目が投げる → null を返し、fetchGroups は 1 回', async () => {
    const calls = []
    const result = await run(async (b) => {
      calls.push(b)
      throw new Error('boom')
    })
    assert.equal(result, null)
    assert.deepEqual(calls, ['L'])
  })
  it('2 本目の失敗(投げる・null)→ 1 本目をそのまま', async () => {
    for (const fail of [() => Promise.reject(new Error('x')), () => Promise.resolve(null)]) {
      const result = await run(async (b) => (b === 'L' ? miss : fail()))
      assert.deepEqual(result, miss)
    }
  })
  it('呼ぶ順は local → wide・取れたら合わせる', async () => {
    const calls = []
    const result = await run(async (b) => (calls.push(b), b === 'L' ? miss : hit))
    assert.deepEqual(calls, ['L', 'W'])
    assert.deepEqual(result.food.map((x) => x.placeId), ['t1', 'k1'])
  })
  it('shouldSendWide が偽 → 1 本目をそのまま返し、fetchGroups は 1 回', async () => {
    const calls = []
    const result = await run(async (b) => (calls.push(b), b === 'L' ? miss : hit), { shouldSendWide: () => false })
    assert.deepEqual(calls, ['L'])
    assert.deepEqual(result, miss)
  })
  it('当たる時は shouldSendWide を呼ばない', async () => {
    let asked = 0
    await searchWithWideFallback('東京', { local: 'L', wide: 'W' }, async () => miss, {
      shouldSendWide: () => (asked += 1, true),
    })
    assert.equal(asked, 0)
  })
})

describe('WS-6 JAPAN_BIAS_BOUNDS', () => {
  it('南 20・西 122・北 46・東 154', () => {
    assert.deepEqual({ ...JAPAN_BIAS_BOUNDS }, { south: 20, west: 122, north: 46, east: 154 })
  })
})

describe('WH-1 web の hook の配線(字の照合)', () => {
  const strip = (src) =>
    src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^[ \t]*\/\/.*$/gm, '')
      .replace(/(?<!:)\/\/.*$/gm, '')
  const hook = strip(readFileSync(new URL('../use-autocomplete-suggestions.ts', import.meta.url), 'utf8'))
  const count = (src, needle) => src.split(needle).length - 1

  it('searchWithWideFallback と JAPAN_BIAS_BOUNDS を shared から使い、fetchAutocompleteSuggestions( は 1 か所', () => {
    assert.match(hook, /import \{ searchWithWideFallback \} from '@harema\/shared\/search-scope'/)
    assert.match(hook, /JAPAN_BIAS_BOUNDS,\s*SEARCH_DEBOUNCE_MS/)
    assert.equal(count(hook, 'searchWithWideFallback('), 1)
    assert.match(hook, /local: localBias, wide: JAPAN_BIAS_BOUNDS/)
    assert.equal(count(hook, 'fetchAutocompleteSuggestions('), 1)
  })
  it('1 本目の寄せは getLocationBiasRef.current()(デバウンス満了の時点)・同じセッションの札を 2 本とも使う', () => {
    assert.equal(count(hook, 'getLocationBiasRef.current()'), 1)
    assert.equal(count(hook, 'sessionToken,'), 1)
    assert.equal(count(hook, 'new places.AutocompleteSessionToken()'), 1)
  })
  it('2 本目は shouldSendWide に cancelled と requestIdRef の照らしを渡して、古い要求では送らない', () => {
    assert.match(
      hook,
      /shouldSendWide: \(\) => !cancelled && requestId === requestIdRef\.current/,
    )
    assert.equal(count(hook, 'shouldSendWide'), 1)
  })
  it('結果が null の時だけ setFetched(NO_FETCH) と onErrorRef.current() を呼ぶ(onError は 1 か所)', () => {
    assert.match(hook, /if \(grouped === null\) \{\s*setFetched\(NO_FETCH\)\s*onErrorRef\.current\(\)\s*return\s*\}/)
    assert.equal(count(hook, 'onErrorRef.current()'), 1)
  })
})
