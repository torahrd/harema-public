// L: 店データの店を Google の店と結ぶ核(memo-shop/link-core.ts)。DB の行を 1 つ持つ偽の依存で見る。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runLinkMemoShop, runResolveMemoGooglePlaceId } from '../../memo-shop/link-core.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const NOW = Date.parse('2027-01-31T00:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const daysAgo = (days) => new Date(NOW - days * DAY).toISOString()
const SHOP = { shopName: '店データの店', genre: null, area: null, latitude: 35.1, longitude: 139.1 }
const ROW = { googlePlaceId: null, shopDataId: '7', hasShopLocation: true, googleCheckedAt: null }

function makeDeps(over = {}) {
  const state = { row: 'row' in over ? over.row : { ...ROW } }
  const calls = []
  const step = (name, answer) => async (...args) => {
    calls.push(name)
    return typeof answer === 'function' ? answer(...args) : answer
  }
  return {
    state,
    calls,
    deps: {
      readGate: step('readGate', over.gate ?? 'open'),
      readRow: step('readRow', over.readRow ?? (() => ({ ok: true, row: state.row === null ? null : { ...state.row } }))),
      fetchShop: step('fetchShop', over.shop ?? { ok: true, shop: SHOP }),
      match: step('match', (shop) => {
        state.matched = shop
        return over.match ?? { kind: 'match', placeId: 'g1' }
      }),
      ensurePlaceId: step('ensurePlaceId', over.ensure ?? 'place-uuid'),
      linkRow: step('linkRow', over.link ?? (() => {
        state.row.googlePlaceId = 'g1'
        return { ok: true, linked: true }
      })),
      markChecked: step('markChecked', () => {
        // 門を読んだ後に閉じた時は DB が 42501 で止める(実物の依存は無視する)
        if (!over.markBlocked) state.row.googleCheckedAt = new Date(NOW).toISOString()
      }),
      now: () => NOW,
    },
  }
}
const link = async (over, origin = 'screen') => {
  const made = makeDeps(over)
  return { ...made, out: await runLinkMemoShop(ID, origin, made.deps) }
}
const id = (googlePlaceId) => ({ ok: true, googlePlaceId })
const FULL = ['readRow', 'readGate', 'fetchShop', 'match', 'ensurePlaceId', 'linkRow']
const CONFLICT = { link: { ok: false, conflict: true } }

describe('L 保存した行を結ぶ', () => {
  it('合えば places の行を用意して結ぶ。照らすのは店データの名前と座標', async () => {
    const { calls, out, state } = await link()
    assert.deepEqual([calls, out], [FULL, id('g1')])
    assert.deepEqual(state.matched, { name: '店データの店', latitude: 35.1, longitude: 139.1 })
  })
  it('Google を呼ばない行: もう結べている・名前だけ・座標が無い・30 日以内に引いた・無い行', async () => {
    const cases = [
      [{ ...ROW, googlePlaceId: 'g0' }, id('g0')],
      [{ ...ROW, shopDataId: null, hasShopLocation: false }, id(null)],
      [{ ...ROW, hasShopLocation: false }, id(null)],
      [{ ...ROW, googleCheckedAt: daysAgo(29) }, id(null)],
      [null, { ok: false, reason: 'not_found' }],
    ]
    for (const [row, expected] of cases) {
      const { calls, out } = await link({ row })
      assert.deepEqual([calls, out], [['readRow'], expected])
    }
  })
  it('門が閉じていれば Google を呼ばない → consent_required・読めない時も呼ばない → failed(どちらも何も書かない)', async () => {
    for (const origin of ['after_save', 'screen']) {
      const closed = await link({ gate: 'closed' }, origin)
      assert.deepEqual([closed.calls, closed.out], [['readRow', 'readGate'], { ok: false, reason: 'consent_required' }])
      const failed = await link({ gate: 'failed' }, origin)
      assert.deepEqual([failed.calls, failed.out], [['readRow', 'readGate'], { ok: false, reason: 'failed' }])
    }
  })
  it('もう結べた行は、門が閉じていても識別子を返す・名前だけの行と 30 日以内の行は null のまま', async () => {
    const cases = [
      [{ ...ROW, googlePlaceId: 'g0' }, id('g0')],
      [{ ...ROW, shopDataId: null, hasShopLocation: false }, id(null)],
      [{ ...ROW, googleCheckedAt: daysAgo(29) }, id(null)],
    ]
    for (const [row, expected] of cases) {
      const { calls, out } = await link({ row, gate: 'closed' })
      assert.deepEqual([calls, out], [['readRow'], expected])
    }
  })
  it('30 日を過ぎた行・読めない時刻は引き直す', async () => {
    for (const googleCheckedAt of [daysAgo(30), 'x']) {
      assert.deepEqual((await link({ row: { ...ROW, googleCheckedAt } })).calls, FULL)
    }
  })
  for (const origin of ['after_save', 'screen']) {
    it(`none は時刻を書いて null・次は 30 日の間呼ばない(${origin})`, async () => {
      const { calls, out, deps } = await link({ match: { kind: 'none' } }, origin)
      assert.deepEqual([calls, out], [['readRow', 'readGate', 'fetchShop', 'match', 'markChecked'], id(null)])
      calls.length = 0
      assert.deepEqual([await runLinkMemoShop(ID, 'screen', deps), calls], [id(null), ['readRow']])
    })
  }
  it('failed は書かない → failed', async () => {
    const { calls, out } = await link({ match: { kind: 'failed' } })
    assert.deepEqual([calls, out], [['readRow', 'readGate', 'fetchShop', 'match'], { ok: false, reason: 'failed' }])
  })
  it('get_shop の誤りでは Google を呼ばない → failed・0 行は null。どちらも時刻を書かない', async () => {
    const broken = await link({ shop: { ok: false } })
    assert.deepEqual([broken.calls, broken.out], [['readRow', 'readGate', 'fetchShop'], { ok: false, reason: 'failed' }])
    const gone = await link({ shop: { ok: true, shop: null } })
    assert.deepEqual([gone.calls, gone.out], [['readRow', 'readGate', 'fetchShop'], id(null)])
  })
  it('screen の 23505 は識別子を返し、時刻を書く → 次は null', async () => {
    const { calls, out, deps } = await link(CONFLICT)
    assert.deepEqual([calls, out], [[...FULL, 'markChecked'], id('g1')])
    calls.length = 0
    assert.deepEqual([await runLinkMemoShop(ID, 'screen', deps), calls], [id(null), ['readRow']])
  })
  it('after_save の 23505 は時刻を書かず、続く screen で識別子が返り、時刻が書かれ、その次は null', async () => {
    const { calls, deps, state } = await link(CONFLICT, 'after_save')
    assert.deepEqual([calls, state.row.googleCheckedAt], [FULL, null])
    assert.deepEqual(await runLinkMemoShop(ID, 'screen', deps), id('g1'))
    assert.notEqual(state.row.googleCheckedAt, null)
    assert.deepEqual(await runLinkMemoShop(ID, 'screen', deps), id(null))
  })
  it('時刻を書けなくても、結果は同じ', async () => {
    assert.deepEqual((await link({ match: { kind: 'none' }, markBlocked: true })).out, id(null))
    assert.deepEqual((await link({ ...CONFLICT, markBlocked: true })).out, id('g1'))
  })
  it('places の用意・行の書込・行の読みの失敗 → failed(時刻を書かない)', async () => {
    for (const over of [{ ensure: () => { throw new Error('x') } }, { link: { ok: false, conflict: false } }, { readRow: { ok: false } }]) {
      const { calls, out } = await link(over)
      assert.deepEqual(out, { ok: false, reason: 'failed' })
      assert.ok(!calls.includes('markChecked'))
    }
  })
  it('0 行なら読み直す: 先に結ばれていた → その識別子・消えていた → not_found・まだ空 → failed', async () => {
    const reread = (again) => {
      let first = true
      return () => {
        const row = first ? { ...ROW } : again
        first = false
        return { ok: true, row }
      }
    }
    const zero = { ok: true, linked: false }
    assert.deepEqual((await link({ link: zero, readRow: reread({ ...ROW, googlePlaceId: 'g9' }) })).out, id('g9'))
    assert.equal((await link({ link: zero, readRow: reread(null) })).out.reason, 'not_found')
    assert.equal((await link({ link: zero })).out.reason, 'failed')
  })
})

describe('L 画面からの口', () => {
  const resolve = async (input, over) => {
    const made = makeDeps(over)
    return { ...made, out: await runResolveMemoGooglePlaceId(input, () => made.deps) }
  }
  it('savedPlaceId は screen で結ぶ(23505 で時刻を書く)', async () => {
    const { calls, out } = await resolve({ savedPlaceId: ID }, CONFLICT)
    assert.deepEqual([calls, out], [[...FULL, 'markChecked'], id('g1')])
  })
  const noWrite = [
    ['門が閉じている', { gate: 'closed' }, ['readGate'], { ok: false, reason: 'consent_required' }],
    ['門が読めない', { gate: 'failed' }, ['readGate'], { ok: false, reason: 'failed' }],
    ['get_shop の 0 行', { shop: { ok: true, shop: null } }, ['readGate', 'fetchShop'], { ok: false, reason: 'not_found' }],
    ['get_shop の誤り', { shop: { ok: false } }, ['readGate', 'fetchShop'], { ok: false, reason: 'failed' }],
    ['match', {}, ['readGate', 'fetchShop', 'match'], id('g1')],
    ['none', { match: { kind: 'none' } }, ['readGate', 'fetchShop', 'match'], id(null)],
    ['failed', { match: { kind: 'failed' } }, ['readGate', 'fetchShop', 'match'], { ok: false, reason: 'failed' }],
  ]
  for (const [name, over, steps, expected] of noWrite) {
    it(`shopDataId は何も書かない: ${name}`, async () => {
      const { calls, out } = await resolve({ shopDataId: '7' }, over)
      assert.deepEqual([calls, out], [steps, expected])
    })
  }
  it('両方・どちらも無し・余分な鍵・不正な値は invalid_input(deps を開かない)・利用者が無い → unauthenticated', async () => {
    const never = () => assert.fail('開いた')
    for (const input of [{ savedPlaceId: ID, shopDataId: '7' }, {}, null, { shopDataId: '7', origin: 'after_save' }, { shopDataId: '0' }, { savedPlaceId: 'x' }]) {
      assert.deepEqual(await runResolveMemoGooglePlaceId(input, never), { ok: false, reason: 'invalid_input' })
    }
    assert.deepEqual(await runResolveMemoGooglePlaceId({ shopDataId: '7' }, () => null), { ok: false, reason: 'unauthenticated' })
  })
  it('実物の行の書き方: 結ぶのは place_id が空の本人の行だけ', () => {
    const src = readFileSync(new URL('../../memo-shop/link-deps.ts', import.meta.url), 'utf8')
    assert.match(src, /\.update\(\{ place_id: placeId \}\)\s*\.eq\('user_id', userId\)\s*\.eq\('id', savedPlaceId\)\s*\.is\('place_id', null\)/)
    assert.match(src, /UNIQUE_VIOLATION = '23505'/)
  })
})
