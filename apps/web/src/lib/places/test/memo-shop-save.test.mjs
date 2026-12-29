// S: メモ型の画面の店の保存の核(memo-shop/save-core.ts)と店データの読み(shop-data.ts)。偽の依存だけ。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { saveMemoShopInputSchema } from '@harema/shared/validations'
import { runSaveMemoShop } from '../../memo-shop/save-core.ts'
import { fetchShopData } from '../../memo-shop/shop-data.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const SAVE_ID = '22222222-2222-4222-8222-222222222222'
const LIST = '33333333-3333-4333-8333-333333333333'
const SHOP = { shopName: '店データの店', genre: '鮨', area: '恵比寿', latitude: 35.1, longitude: 139.1 }
const EMPTY = {
  id: null, placeId: null, shopDataId: null, shopName: null, genre: null, area: null, shopLatitude: null, shopLongitude: null,
  status: 'want_to_go', memo: null, sourceText: null, sourceTitle: null, listIds: [],
}

function makeDeps(over = {}) {
  const calls = []
  const rows = []
  const record = (name, value) => async (...args) => {
    calls.push(name)
    return typeof value === 'function' ? value(...args) : value
  }
  return {
    calls,
    rows,
    deps: {
      readGate: record('readGate', over.gate ?? 'open'),
      fetchShop: record('fetchShop', over.shop ?? { ok: true, shop: SHOP }),
      fetchPlaceLocation: record('fetchPlaceLocation', 'place' in over ? over.place : { googlePlaceId: 'g', latitude: 1, longitude: 2 }),
      upsertVerifiedPlace: record('upsertVerifiedPlace', over.upsert ?? 'place-uuid'),
      saveRow: record('saveRow', (row) => {
        rows.push(row)
        return over.saved ?? { ok: true, id: ID, outcome: 'created' }
      }),
    },
  }
}
const run = async (input, over) => {
  const made = makeDeps(over)
  return { ...made, out: await runSaveMemoShop(saveMemoShopInputSchema.parse(input), made.deps) }
}

describe('S 3 通りの保存', () => {
  it('書いた文字のまま: 門も Google も見ずに関数へ(門は関数が見る)', async () => {
    const { calls, rows, out } = await run({ shopName: ' 店 ', genre: '', memo: 'メモ', status: 'visit_again', listIds: [LIST] })
    assert.deepEqual(calls, ['saveRow'])
    assert.deepEqual(rows, [{ ...EMPTY, shopName: '店', memo: 'メモ', status: 'visit_again', listIds: [LIST] }])
    assert.deepEqual(out, { result: { ok: true, id: ID, mode: 'created' }, linkId: null, titleJob: null })
  })
  it('Google の候補(名前つき): 門 → 実在の確かめ → places → 関数。結ぶ仕事は無い', async () => {
    const { calls, rows, out } = await run({ googlePlaceId: 'g', shopName: '書いた名前', area: '津' })
    assert.deepEqual(calls, ['readGate', 'fetchPlaceLocation', 'upsertVerifiedPlace', 'saveRow'])
    assert.deepEqual(rows, [{ ...EMPTY, placeId: 'place-uuid', shopName: '書いた名前', area: '津' }])
    assert.equal(out.linkId, null)
  })
  it('Google の候補で名前などの値が無い時は、門を読まずに保存へ進む(null と空の字も値が無い)', async () => {
    for (const fields of [{}, { shopName: null, genre: '', area: ' ' }]) {
      const { calls, out } = await run({ googlePlaceId: 'g', ...fields }, { gate: 'closed' })
      assert.deepEqual(calls, ['fetchPlaceLocation', 'upsertVerifiedPlace', 'saveRow'])
      assert.equal(out.result.ok, true)
    }
  })
  it('店データの候補: 渡さない項目は店データの値・座標は店データの値・結ぶ仕事が出る', async () => {
    const { calls, rows, out } = await run({ shopDataId: '123' })
    assert.deepEqual(calls, ['fetchShop', 'saveRow'])
    assert.deepEqual(rows, [{ ...EMPTY, shopDataId: '123', shopName: '店データの店', genre: '鮨', area: '恵比寿', shopLatitude: 35.1, shopLongitude: 139.1 }])
    assert.equal(out.linkId, ID)
  })
  it('店データの候補: ジャンルと場所の null・空は空欄、名前の null は店データの名前、書いた値はその値', async () => {
    const cleared = await run({ shopDataId: '123', shopName: null, genre: null, area: '' })
    assert.deepEqual([cleared.rows[0].shopName, cleared.rows[0].genre, cleared.rows[0].area], ['店データの店', null, null])
    const written = await run({ shopDataId: '123', shopName: '直した名前', genre: '麺', area: '港' })
    assert.deepEqual([written.rows[0].shopName, written.rows[0].genre, written.rows[0].area], ['直した名前', '麺', '港'])
  })
  it('saveId は id に渡り、省けば null', async () => {
    assert.equal((await run({ shopName: '店', saveId: SAVE_ID })).rows[0].id, SAVE_ID)
    assert.equal((await run({ shopName: '店' })).rows[0].id, null)
  })
})

describe('S 止まる所', () => {
  it('名前が在り、門が閉じている時に Google を呼ばない → consent_required', async () => {
    for (const fields of [{ shopName: '店' }, { genre: '鮨' }, { area: '津' }]) {
      const { calls, out } = await run({ googlePlaceId: 'g', ...fields }, { gate: 'closed' })
      assert.deepEqual(calls, ['readGate'])
      assert.deepEqual(out, { result: { ok: false, reason: 'consent_required' }, linkId: null, titleJob: null })
    }
  })
  it('名前が在り、門が読めない時に Google を呼ばない → failed', async () => {
    const { calls, out } = await run({ googlePlaceId: 'g', shopName: '店' }, { gate: 'failed' })
    assert.deepEqual(calls, ['readGate'])
    assert.equal(out.result.reason, 'failed')
  })
  it('店データに無い番号 → shop_not_found・引けない → failed。どちらも保存しない', async () => {
    const missing = await run({ shopDataId: '9' }, { shop: { ok: true, shop: null } })
    assert.deepEqual([missing.calls, missing.out.result.reason], [['fetchShop'], 'shop_not_found'])
    const broken = await run({ shopDataId: '9' }, { shop: { ok: false } })
    assert.deepEqual([broken.calls, broken.out.result.reason], [['fetchShop'], 'failed'])
  })
  it('Google に無い店 → place_not_found(places も書かない)・places の書込の失敗 → failed', async () => {
    const missing = await run({ googlePlaceId: 'g' }, { place: null })
    assert.deepEqual([missing.calls, missing.out.result.reason], [['fetchPlaceLocation'], 'place_not_found'])
    const broken = await run({ googlePlaceId: 'g' }, { upsert: () => { throw new Error('x') } })
    assert.deepEqual([broken.calls, broken.out.result.reason], [['fetchPlaceLocation', 'upsertVerifiedPlace'], 'failed'])
  })
  const errors = [
    ['42501', 'consent_required', 'consent_required'],
    ['42501', 'new row violates row-level security policy "list_places_insert_own" for table "list_places"', 'failed'],
    ['P0001', 'not authenticated', 'unauthenticated'],
    ['P0001', 'save_memo_shop conflict', 'failed'],
    ['23503', 'x', 'failed'],
    ['23514', 'x', 'failed'],
    ['22023', 'invalid lists', 'failed'],
    ['PGRST202', 'Could not find the function', 'failed'],
    [null, null, 'failed'],
  ]
  for (const [code, message, reason] of errors) {
    it(`DB の誤り ${code}・${message} → ${reason}(応答の後の仕事なし)`, async () => {
      const { out } = await run({ shopDataId: '1', sourceText: 'https://example.com/a' }, { saved: { ok: false, code, message } })
      assert.deepEqual(out, { result: { ok: false, reason }, linkId: null, titleJob: null })
    })
  }
})

describe('S 応答の後の仕事', () => {
  const url = 'https://example.com/a'
  it('題を取るのは、新しく作った行の、題の無い URL だけ', async () => {
    assert.deepEqual((await run({ shopName: '店', sourceText: url })).out.titleJob, { savedPlaceId: ID, sourceText: url })
    assert.equal((await run({ shopName: '店', sourceText: url, sourceTitle: '題' })).out.titleJob, null)
    assert.equal((await run({ shopName: '店', sourceText: '雑誌' })).out.titleJob, null)
    assert.equal((await run({ shopName: '店' })).out.titleJob, null)
    assert.equal((await run({ shopName: '店', sourceText: url }, { saved: { ok: true, id: ID, outcome: 'exists' } })).out.titleJob, null)
  })
  it('exists は店データの店なら結ぶ仕事だけ出る', async () => {
    const { out } = await run({ shopDataId: '1' }, { saved: { ok: true, id: ID, outcome: 'exists' } })
    assert.deepEqual(out, { result: { ok: true, id: ID, mode: 'exists' }, linkId: ID, titleJob: null })
  })
  it('already_saved は id を返し、仕事は無い', async () => {
    const { out } = await run({ shopDataId: '1', sourceText: url }, { saved: { ok: true, id: ID, outcome: 'already_saved' } })
    assert.deepEqual(out, { result: { ok: false, reason: 'already_saved', id: ID }, linkId: null, titleJob: null })
  })
})

describe('S 店データの読み(get_shop)', () => {
  const client = (answer) => ({ calls: [], async rpc(name, args) { this.calls.push([name, args]); return typeof answer === 'function' ? answer() : answer } })
  const row = { shop_name: '店', genre: null, area: '津', latitude: 35.1, longitude: 139.1 }
  it('1 行 → 店・番号は文字のまま渡す', async () => {
    const supabase = client({ data: [row], error: null })
    assert.deepEqual(await fetchShopData(supabase, '9007199254740991'), {
      ok: true, shop: { shopName: '店', genre: null, area: '津', latitude: 35.1, longitude: 139.1 },
    })
    assert.deepEqual(supabase.calls, [['get_shop', { p_shop_id: '9007199254740991' }]])
  })
  it('0 行 → shop: null', async () => {
    assert.deepEqual(await fetchShopData(client({ data: [], error: null }), '1'), { ok: true, shop: null })
  })
  it('関数が無い DB・例外・形の違い → failed(ok: false)', async () => {
    const bad = [
      { data: null, error: { code: 'PGRST202' } },
      () => { throw new Error('x') },
      { data: null, error: null },
      { data: [{ ...row, latitude: null }], error: null },
      { data: [{ ...row, latitude: 91 }], error: null },
      { data: [{ ...row, shop_name: '' }], error: null },
      { data: [row, row], error: null },
    ]
    for (const answer of bad) assert.deepEqual(await fetchShopData(client(answer), '1'), { ok: false })
  })
})
