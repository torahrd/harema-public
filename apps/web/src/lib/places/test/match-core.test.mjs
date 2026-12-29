// M: 店データの店と Google の候補の照らし(match-core.ts)。偽の通信だけ。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { isSameShopName, runMatchGooglePlace } from '../match-core.ts'

const SHOP = { name: 'AFURI', latitude: 35.6467, longitude: 139.7101 }
const suggestion = (placeId, name, types = ['restaurant', 'food']) => ({
  placePrediction: { placeId, types, structuredFormat: { mainText: { text: name }, secondaryText: { text: '住所' } } },
})
const json = (body, status = 200) => async () => new Response(JSON.stringify(body), { status })
function makeDeps(fetch) {
  const calls = { fetch: [], onCall: 0, order: [] }
  return {
    calls,
    deps: {
      fetch: async (url, init) => {
        calls.fetch.push({ url, init })
        calls.order.push('fetch')
        return await fetch(url, init)
      },
      apiKey: () => 'KEY',
      onCall: (...args) => {
        assert.equal(args.length, 0)
        calls.onCall += 1
        calls.order.push('onCall')
      },
    },
  }
}
const match = async (shopName, suggestions) =>
  await runMatchGooglePlace({ ...SHOP, name: shopName }, makeDeps(json({ suggestions })).deps)

describe('M 名前の照らし', () => {
  const same = [
    ['Bar', 'Bar'],
    ['はし', 'はし'],
    ['ＡＦＵＲＩ', 'afuri'],
    ['AFURI', 'AFURI 恵比寿'],
    ['AFURI', 'AFURI・恵比寿'],
    ['そば処 さくら', 'さくら そば処 本店の隣 そば処 さくら'],
    ["McDonald's", 'mcdonald’s'],
    ['ラーメン 太郎', 'ラーメン太郎'],
    ['ラーメン太郎', 'ラーメン 太郎 本店'],
  ]
  for (const [a, b] of same) {
    it(`「${a}」と「${b}」は合う(両向き)`, async () => {
      assert.equal(isSameShopName(a, b), true)
      assert.equal(isSameShopName(b, a), true)
      assert.deepEqual(await match(a, [suggestion('p1', b)]), { kind: 'match', placeId: 'p1' })
      assert.deepEqual(await match(b, [suggestion('p1', a)]), { kind: 'match', placeId: 'p1' })
    })
  }
  const different = [
    ['さくら', 'さくら水産'],
    ['さくら', '隣の別の店'],
    ['Bar', 'Bar Martha'],
    ['鮨', '鮨 さいとう'],
    ['はし', 'はし 本店'],
    ['居酒屋', '居酒屋 花'],
    ['うどん', 'うどん 花'],
    ['CAFE & BAR', 'Cafe Bar 花'],
  ]
  for (const [a, b] of different) {
    it(`「${a}」と「${b}」は合わない(両向き)→ none`, async () => {
      assert.equal(isSameShopName(a, b), false)
      assert.equal(isSameShopName(b, a), false)
      assert.deepEqual(await match(a, [suggestion('p1', b)]), { kind: 'none' })
      assert.deepEqual(await match(b, [suggestion('p1', a)]), { kind: 'none' })
    })
  }
  it('空になる名前どうしは合わない', () => {
    assert.equal(isSameShopName('・', '!'), false)
  })
})

describe('M 候補の数と型', () => {
  it('合わない候補が混ざっていても、合う物が 1 つなら match', async () => {
    assert.deepEqual(await match('AFURI', [suggestion('x', '別の店'), suggestion('p1', 'AFURI 恵比寿')]), { kind: 'match', placeId: 'p1' })
  })
  it('同じ名前が 2 つ → none(決められない)', async () => {
    assert.deepEqual(await match('AFURI', [suggestion('p1', 'AFURI'), suggestion('p2', 'AFURI')]), { kind: 'none' })
  })
  it('同じ識別子が 2 回出ても 1 つに数える', async () => {
    assert.deepEqual(await match('AFURI', [suggestion('p1', 'AFURI'), suggestion('p1', 'AFURI 恵比寿')]), { kind: 'match', placeId: 'p1' })
  })
  it('飲食でない型 → none', async () => {
    assert.deepEqual(await match('AFURI', [suggestion('p1', 'AFURI', ['clothing_store'])]), { kind: 'none' })
    assert.deepEqual(await match('恵比寿', [suggestion('p1', '恵比寿', ['locality', 'political'])]), { kind: 'none' })
  })
  it('0 件(suggestions が無い・空)→ none', async () => {
    assert.deepEqual(await runMatchGooglePlace(SHOP, makeDeps(json({})).deps), { kind: 'none' })
    assert.deepEqual(await match('AFURI', []), { kind: 'none' })
  })
})

describe('M 失敗', () => {
  const cases = {
    '500': json({}, 500),
    '429(上限)': json({}, 429),
    '時間切れ・通信の失敗': async () => { throw new DOMException('timeout', 'TimeoutError') },
    '形の違い(配列)': json([]),
    '形の違い(suggestions が文字)': json({ suggestions: 'x' }),
    'JSON でない': async () => new Response('<html>'),
  }
  for (const [name, fetch] of Object.entries(cases)) {
    it(`${name} → failed`, async () => {
      assert.deepEqual(await runMatchGooglePlace(SHOP, makeDeps(fetch).deps), { kind: 'failed' })
    })
  }
})

describe('M 要求', () => {
  it('円の中だけを探す本文・mask・鍵・no-store・締切。1 回だけ呼び、直前に 1 回だけ数える', async () => {
    const { deps, calls } = makeDeps(json({}))
    await runMatchGooglePlace(SHOP, deps)
    assert.deepEqual(calls.order, ['onCall', 'fetch'])
    const [{ url, init }] = calls.fetch
    assert.equal(url, 'https://places.googleapis.com/v1/places:autocomplete')
    assert.equal(init.method, 'POST')
    assert.equal(init.cache, 'no-store')
    assert.ok(init.signal instanceof AbortSignal)
    assert.equal(init.headers['X-Goog-Api-Key'], 'KEY')
    assert.equal(
      init.headers['X-Goog-FieldMask'],
      'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types',
    )
    assert.deepEqual(JSON.parse(init.body), {
      input: 'AFURI',
      languageCode: 'ja',
      regionCode: 'JP',
      locationRestriction: { circle: { center: { latitude: 35.6467, longitude: 139.7101 }, radius: 200 } },
    })
  })
  it('記号だけの名前は Google を呼ばず none', async () => {
    const { deps, calls } = makeDeps(json({}))
    assert.deepEqual(await runMatchGooglePlace({ ...SHOP, name: ' ・! ' }, deps), { kind: 'none' })
    assert.deepEqual(calls.order, [])
  })
  it('実物の記録は固定の 1 行だけ(名前・座標・識別子を出さない)', () => {
    const src = readFileSync(new URL('../match-place.ts', import.meta.url), 'utf8')
    assert.deepEqual(src.match(/console\.\w+\([^)]*\)/g), ["console.log('places.autocomplete.match_call')"])
    assert.ok(!/console\./.test(readFileSync(new URL('../match-core.ts', import.meta.url), 'utf8')))
  })
})
