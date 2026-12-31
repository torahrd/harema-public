// メモの画面の重なりと、履歴・URL の対応。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fromHistoryState, fromSearch, leaveHours, stepsBack, toHistoryState, toSearch } from '../memo-history.ts'

const ID = '0b6f2c1e-3f52-4f0e-9a51-1d2c3b4a5f60'
const SUB = 'user-a'
const LIST = '7a1d9c44-8f0b-4c7e-8d55-2e3f4a5b6c70'
const draft = {
  shopName: 'ためしの店',
  genre: null,
  area: '恵比寿',
  position: { lat: 35.6, lng: 139.7 },
  shopDataId: '12',
  googlePlaceId: null,
  listIds: [LIST],
  status: 'want_to_go',
}

describe('履歴の状態', () => {
  it('書く行と、その上の詳細を、そのまま戻せる(Next.js が足す印は無視する)', () => {
    const history = { layers: [{ kind: 'write', key: 1, at: { afterId: ID, status: 'visit_again' } }, { kind: 'draft', key: 2, draft }], depth: 2 }
    assert.deepEqual(fromHistoryState({ ...toHistoryState(history, SUB), __NA: true }, SUB), history)
  })
  it('別の人が置いた物は null(同じタブで別の人がログインした後の「戻る」で、前の人の下書きを出さない)', () => {
    const history = { layers: [{ kind: 'draft', key: 1, draft }], depth: 1 }
    assert.equal(fromHistoryState(toHistoryState(history, 'other'), SUB), null)
  })
  it('設定とリストの画面も、同じ人なら戻る(作る画面は id が null)', () => {
    const history = {
      layers: [{ kind: 'settings', key: 1 }, { kind: 'list', key: 2, id: LIST }, { kind: 'list', key: 3, id: null }],
      depth: 9,
    }
    assert.deepEqual(fromHistoryState(toHistoryState(history, SUB), SUB), history)
  })
  it('別の人が置いた設定とリストの画面も null', () => {
    const history = { layers: [{ kind: 'settings', key: 1 }, { kind: 'list', key: 2, id: LIST }], depth: 2 }
    assert.equal(fromHistoryState(toHistoryState(history, 'other'), SUB), null)
  })
  it('この画面が書いていない物・壊れた物は null', () => {
    for (const state of [null, undefined, {}, { memo: 1 }, { memo: { sub: SUB, layers: [{ kind: 'shop', key: 3, id: 'x' }], depth: 1 } }]) {
      assert.equal(fromHistoryState(state, SUB), null)
    }
  })
})

describe('閉じる時に戻す履歴の数', () => {
  const settings = { kind: 'settings', key: 1 }
  const list = { kind: 'list', key: 2, id: LIST }
  it('普通の重なりは、閉じる枚数だけ戻す', () => {
    assert.equal(stepsBack({ layers: [settings, list], depth: 2 }, 1), 1)
    assert.equal(stepsBack({ layers: [settings, list], depth: 2 }, 0), 2)
  })
  it('消えたリストを落とした後は、落とした分も一緒に戻す', () => {
    assert.equal(stepsBack({ layers: [settings], depth: 2 }, 0), 2)
  })
  it('画面を残す時は、閉じる枚数だけ戻す(消えた店の項目が下に在っても、残す画面に着く)', () => {
    // 店を消す → 「進む」(店が落ちて、項目だけが 1 つ残る)→ 設定 → リスト。
    const overGoneShop = { layers: [settings, list], depth: 3 }
    assert.equal(stepsBack(overGoneShop, 1), 1)
    assert.equal(stepsBack(overGoneShop, 0), 3)
  })
  it('URL で直に開いた店は、戻る先が無い(上に開いた画面だけは戻せる)', () => {
    const shop = { kind: 'shop', key: 0, id: ID }
    assert.equal(stepsBack({ layers: [shop], depth: 0 }, 0), null)
    assert.equal(stepsBack({ layers: [shop, list], depth: 1 }, 1), 1)
    assert.equal(stepsBack({ layers: [shop, list], depth: 1 }, 0), null)
  })
})

describe('URL', () => {
  it('一覧は query なし。地図・リスト・店の画面だけを写す', () => {
    assert.equal(toSearch({ view: 'list', listId: null, layers: [] }), '')
    assert.equal(
      toSearch({ view: 'map', listId: LIST, layers: [{ kind: 'shop', key: 3, id: ID }] }),
      `?view=map&list=${LIST}&shop=${ID}`,
    )
  })
  it('書いている字は URL に出さない', () => {
    assert.equal(toSearch({ view: 'list', listId: null, layers: [{ kind: 'draft', key: 2, draft }] }), '')
  })
  it('設定とリストの画面は URL を替えない(店の上なら、店のまま)', () => {
    const over = [{ kind: 'list', key: 5, id: null }]
    assert.equal(toSearch({ view: 'list', listId: null, layers: [{ kind: 'settings', key: 4 }, ...over] }), '')
    assert.equal(toSearch({ view: 'list', listId: null, layers: [{ kind: 'shop', key: 3, id: ID }, ...over] }), `?shop=${ID}`)
  })
  it('不正な値は無いものとして読む', () => {
    assert.deepEqual(fromSearch(new URLSearchParams('view=x&shop=1')), { view: 'list', shopId: null, temp: null })
    assert.deepEqual(fromSearch(new URLSearchParams(`view=map&shop=${ID}`)), { view: 'map', shopId: ID, temp: null })
    assert.equal(fromSearch(new URLSearchParams('temp=1')).temp, null)
  })
  it('一時リストの画面と「送る前の確かめ」は写す。「一時リスト」の画面・選ぶ間・店を開いている間は写さない', () => {
    const at = (...layers) => toSearch({ view: 'list', listId: null, layers: layers.map((layer, key) => ({ key, ...layer })) })
    assert.equal(at({ kind: 'settings' }, { kind: 'temps' }, { kind: 'temp', id: ID }), `?temp=${ID}`)
    assert.equal(at({ kind: 'tempPick', into: null, from: 'list' }, { kind: 'tempSend' }), '?temp=send')
    assert.equal(at({ kind: 'settings' }, { kind: 'temps' }), '')
    assert.equal(at({ kind: 'tempPick', into: null, from: 'list' }), '')
    for (const temp of [ID, 'send']) assert.equal(fromSearch(new URLSearchParams(`temp=${temp}`)).temp, temp)
  })
})

describe('営業時間から戻る', () => {
  it('戻るのは 1 つ。戻し終えたら、また戻れる', () => {
    let backs = 0
    const window = Object.assign(new EventTarget(), { history: { back: () => (backs += 1) } })
    globalThis.window = window
    try {
      leaveHours()
      leaveHours()
      assert.equal(backs, 1)
      window.dispatchEvent(new Event('popstate'))
      leaveHours()
      assert.equal(backs, 2)
      window.dispatchEvent(new Event('popstate'))
    } finally {
      delete globalThis.window
    }
  })
})
