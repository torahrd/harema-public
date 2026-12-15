// MA-1〜MA-6: mobile の受け口の Autocomplete の流れ(1 本目 → 条件つきの 2 本目)。fake の send だけ。ネットワークは使わない。
// 実行: `pnpm --filter web test`(register-ts-resolve.mjs を --import する)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  FIRST_TIMEOUT_MS,
  WIDE_MIN_REMAINING_MS,
  WIDE_TIMEOUT_MAX_MS,
  runMobileAutocomplete,
} from '../mobile-autocomplete-flow.ts'
import { AUTOCOMPLETE_FIELD_MASK } from '../mobile-places-core.ts'

const TOKEN36 = 'a'.repeat(36)
const tokyo = { south: 35.6712, west: 139.7571, north: 35.6912, east: 139.7771 }
const request = (input) => ({ input, sessionToken: TOKEN36, language: 'ja', locationBias: tokyo })

const prediction = (placeId, main, secondary = '日本、東京都', types = ['restaurant', 'food']) => ({
  placePrediction: {
    placeId,
    types,
    structuredFormat: { mainText: { text: main }, secondaryText: { text: secondary } },
  },
})
const json = (...predictions) => ({ suggestions: predictions })

/** 呼び出しを記録する fake の send。responses は 1 本目・2 本目の順の応答(Error は投げる・null は失敗)。 */
function makeSend(responses) {
  const calls = []
  const send = async (built, timeoutMs) => {
    calls.push({ built, timeoutMs })
    const next = responses[calls.length - 1]
    if (next instanceof Error) throw next
    return next ?? null
  }
  return { send, calls }
}

function makeClock({ elapsed = 0 } = {}) {
  const log = { wide: 0 }
  return {
    log,
    clock: { startedAt: 1_000, now: () => 1_000 + elapsed, onWideCall: () => (log.wide += 1) },
  }
}

describe('MA-1 1 本目が打った文字に当たる → 2 本目を送らない', () => {
  it('send は 1 回・応答は今と同じ形(1 本目の中身そのまま)', async () => {
    const { send, calls } = makeSend([json(prediction('p1', 'パンとエスプレッソと'), prediction('p2', '別の店'))])
    const { clock, log } = makeClock()
    const result = await runMobileAutocomplete(request('パンとエスプレッソと'), send, clock)
    assert.equal(calls.length, 1)
    assert.equal(log.wide, 0)
    assert.deepEqual(result, {
      food: [
        { placeId: 'p1', mainText: 'パンとエスプレッソと', secondaryText: '日本、東京都', rank: 0 },
        { placeId: 'p2', mainText: '別の店', secondaryText: '日本、東京都', rank: 1 },
      ],
      location: [],
    })
    assert.equal(calls[0].timeoutMs, FIRST_TIMEOUT_MS)
    assert.equal(FIRST_TIMEOUT_MS, 5000)
  })
})

describe('MA-2 1 本目のどれも当たらない → 日本全体の矩形で 2 本目', () => {
  it('send は 2 回・2 回目の矩形が日本全体・input・sessionToken・languageCode・regionCode・mask は 1 回目と同じ', async () => {
    const input = 'パンとエスプレッソと嵐山庭園'
    const { send, calls } = makeSend([
      json(prediction('t1', 'パンとエスプレッソと まちあわせ')),
      json(prediction('k1', 'パンとエスプレッソと嵐山庭園『エスプレッソと』', '日本、京都府京都市右京区')),
    ])
    const { clock, log } = makeClock()
    const result = await runMobileAutocomplete(request(input), send, clock)
    assert.equal(calls.length, 2)
    assert.equal(log.wide, 1)
    const [first, second] = calls.map((call) => call.built)
    assert.deepEqual(first.body.locationBias.rectangle, {
      low: { latitude: 35.6712, longitude: 139.7571 },
      high: { latitude: 35.6912, longitude: 139.7771 },
    })
    assert.deepEqual(second.body.locationBias.rectangle, {
      low: { latitude: 20, longitude: 122 },
      high: { latitude: 46, longitude: 154 },
    })
    // 寄せ以外の鍵は 1 回目と一字違わない
    assert.deepEqual({ ...second.body, locationBias: null }, { ...first.body, locationBias: null })
    assert.equal(second.body.input, input)
    assert.equal(second.body.sessionToken, TOKEN36)
    assert.equal(second.fieldMask, first.fieldMask)
    assert.equal(second.fieldMask, AUTOCOMPLETE_FIELD_MASK)
    // 当たる京都の店が 1 本目の後ろに足され、1 本目(当たらない)は下に残る
    assert.deepEqual(
      result.food.map((item) => [item.placeId, item.rank]),
      [
        ['t1', 0],
        ['k1', 1],
      ],
    )
  })
})

describe('MA-3 2 本目の締切(受け口の処理の始まりから 8 秒の残り・上限 3 秒・1 秒未満なら送らない)', () => {
  const noMatch = json(prediction('t1', '東京の店'))
  const wide = json(prediction('k1', '嵐山庭園', '日本、京都府'))
  for (const [elapsed, expected] of [
    [1000, 3000],
    [6000, 2000],
    [0, 3000],
    [7000, 1000],
  ]) {
    it(`経過 ${elapsed}ms → 2 本目の締切 ${expected}ms`, async () => {
      const { send, calls } = makeSend([noMatch, wide])
      const { clock } = makeClock({ elapsed })
      await runMobileAutocomplete(request('嵐山庭園'), send, clock)
      assert.equal(calls.length, 2)
      assert.equal(calls[0].timeoutMs, 5000)
      assert.equal(calls[1].timeoutMs, expected)
    })
  }
  it('経過 7001ms → 2 本目を送らず(send は 1 回・onWideCall は 0 回)1 本目を返す', async () => {
    const { send, calls } = makeSend([noMatch, wide])
    const { clock, log } = makeClock({ elapsed: 7001 })
    const result = await runMobileAutocomplete(request('嵐山庭園'), send, clock)
    assert.equal(calls.length, 1)
    assert.equal(log.wide, 0)
    assert.deepEqual(result.food.map((item) => item.placeId), ['t1'])
  })
  it('定数: 上限 3000・最小の残り 1000', () => {
    assert.equal(WIDE_TIMEOUT_MAX_MS, 3000)
    assert.equal(WIDE_MIN_REMAINING_MS, 1000)
  })
  it('shared の同じ関数を使う(searchWithWideFallback)', () => {
    const src = readFileSync(new URL('../mobile-autocomplete-flow.ts', import.meta.url), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    assert.match(src, /searchWithWideFallback\(/)
    assert.match(src, /from '@harema\/shared\/search-scope'/)
  })
})

describe('MA-4 2 本目の失敗は黙って 1 本目', () => {
  const noMatch = json(prediction('t1', '東京の店'))
  for (const [label, second] of [
    ['非 2xx・時間切れ(send が null)', null],
    ['投げる', new Error('timeout')],
    ['形の違う応答', { suggestions: 'x' }],
  ]) {
    it(`${label} → 1 本目を返し、onWideCall は 1 回`, async () => {
      const { send, calls } = makeSend([noMatch, second])
      const { clock, log } = makeClock()
      const result = await runMobileAutocomplete(request('嵐山庭園'), send, clock)
      assert.equal(calls.length, 2)
      assert.equal(log.wide, 1)
      assert.deepEqual(result, {
        food: [{ placeId: 't1', mainText: '東京の店', secondaryText: '日本、東京都', rank: 0 }],
        location: [],
      })
    })
  }
})

describe('MA-5 返す形(MobileSuggestionGroups)', () => {
  it('各項目が placeId・mainText・secondaryText・0 以上の整数の rank・rank は 0 から重ならない通し・合わせて 5 件まで・types を含まない', async () => {
    const local = json(
      prediction('t1', '東京の店 1'),
      prediction('t2', '東京の店 2'),
      prediction('t3', '東京駅', '日本、東京都', ['train_station']),
      prediction('t4', '東京の店 4'),
      prediction('t5', '東京の店 5'),
    )
    const wide = json(
      prediction('k1', '嵐山庭園 本店', '日本、京都府'),
      prediction('k2', '嵐山庭園 別館', '日本、京都府'),
      prediction('t1', '嵐山庭園 東京', '日本、東京都'),
    )
    const { send } = makeSend([local, wide])
    const { clock } = makeClock()
    const result = await runMobileAutocomplete(request('嵐山庭園'), send, clock)
    const items = [...result.food, ...result.location]
    assert.equal(items.length, 5)
    assert.deepEqual(
      items.map((item) => item.rank).sort((a, b) => a - b),
      [0, 1, 2, 3, 4],
    )
    for (const item of items) {
      assert.deepEqual(Object.keys(item).sort(), ['mainText', 'placeId', 'rank', 'secondaryText'])
      assert.ok(Number.isInteger(item.rank) && item.rank >= 0)
    }
    // 1 本目の先頭 3 件が残り、足した 2 件が後ろ(同じ placeId の t1 は足さない)
    assert.deepEqual(
      [...items].sort((a, b) => a.rank - b.rank).map((item) => item.placeId),
      ['t1', 't2', 't3', 'k1', 'k2'],
    )
    assert.equal(result.location.length, 1)
    assert.ok(!JSON.stringify(result).includes('types'))
  })
})

describe('MA-6 1 本目が失敗 → null(受け口は今どおり 502)', () => {
  for (const [label, first] of [
    ['send が null', null],
    ['投げる', new Error('boom')],
    ['形の違う応答', 'x'],
  ]) {
    it(`${label} → null・send は 1 回・onWideCall は 0 回`, async () => {
      const { send, calls } = makeSend([first, json(prediction('k1', '嵐山庭園'))])
      const { clock, log } = makeClock()
      assert.equal(await runMobileAutocomplete(request('嵐山庭園'), send, clock), null)
      assert.equal(calls.length, 1)
      assert.equal(log.wide, 0)
    })
  }
})

describe('MA-7 受け口の route の配線(字の照合): 締切の起点は確かめ(handleMobileApi)の前', () => {
  const src = readFileSync(
    new URL('../../../app/api/mobile/v1/places/autocomplete/route.ts', import.meta.url),
    'utf8',
  )
  it('const startedAt = Date.now() が handleMobileApi( より前にあり、fetchMobileSuggestions に startedAt を渡す', () => {
    const started = src.indexOf('const startedAt = Date.now()')
    const handle = src.indexOf('handleMobileApi(request')
    assert.ok(started >= 0 && handle >= 0 && started < handle)
    assert.ok(src.includes('fetchMobileSuggestions(parsed.data, startedAt)'))
  })
})
