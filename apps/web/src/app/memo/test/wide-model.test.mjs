// 広い画面の計算: どこを押せるか・「徒歩圏内だけ」の一覧の行・サーバでの形。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { isCovered, topLayer, viewState } from '../../../../../../packages/shared/memo/index.ts'
import { mapShops } from '../../../../../../packages/shared/memo-map/index.ts'
import { useMemoForm } from '../use-memo-wide.ts'
import { walkRows, wideState } from '../wide-model.ts'

const layer = {
  shop: { kind: 'shop', key: 1, id: 'a' },
  settings: { kind: 'settings', key: 2 },
  list: { kind: 'list', key: 3, id: null },
  write: { kind: 'write', key: 4, at: { afterId: null, status: 'want_to_go' } },
  draft: { kind: 'draft', key: 5, draft: {} },
}
const STACKS = {
  空: [],
  店: [layer.shop],
  設定: [layer.settings],
  詳細: [layer.draft],
  リスト: [layer.list],
  書く: [layer.write],
  '書く + 詳細': [layer.write, layer.draft],
  '書く + 店': [layer.write, layer.shop],
  '店 + リスト': [layer.shop, layer.list],
}
const at = (name, form, held = false) => {
  const { list, bar, map } = wideState(form, STACKS[name], held)
  return [list, bar, map]
}

describe('どこを押せるか [一覧, 帯, 地図]', () => {
  it('電話の形は、今の決まりと同じ', () => {
    for (const [name, layers] of Object.entries(STACKS)) {
      for (const held of [false, true]) {
        const now = [
          viewState('list', 'list', layers).active,
          !isCovered(layers) && topLayer(layers, 'write') === undefined,
          viewState('map', 'map', layers).active,
        ]
        assert.deepEqual(at(name, 'phone', held), now, name)
      }
    }
  })
  it('横の画面が無ければ、全部押せる', () => {
    for (const form of ['two', 'three']) assert.deepEqual(at('空', form), [true, true, true])
  })
  it('店の横の一覧は押せる(2 つの形では、店の画面が一覧と帯を隠す)', () => {
    for (const name of ['店', '設定']) {
      assert.deepEqual(at(name, 'three'), [true, true, true], name)
      assert.deepEqual(at(name, 'two'), [false, false, true], name)
    }
  })
  it('書いている間、地図は押せない(帯も)', () => {
    for (const form of ['two', 'three']) assert.deepEqual(at('書く', form), [true, false, false], form)
  })
  it('書いた字の在る画面が重なっている間は、その画面だけ', () => {
    for (const form of ['two', 'three']) {
      for (const name of ['詳細', 'リスト', '書く + 詳細', '書く + 店', '店 + リスト']) {
        assert.deepEqual(at(name, form), [false, false, false], `${form} ${name}`)
      }
    }
  })
  it('窓が出ている間は、横の画面だけ', () => {
    for (const form of ['two', 'three']) {
      for (const name of ['店', '設定']) assert.deepEqual(at(name, form, true), [false, false, false], `${form} ${name}`)
    }
  })
})

describe('「徒歩圏内だけ」の一覧', () => {
  const HERE = { lat: 35.68, lng: 139.76 }
  const north = (m) => ({ lat: HERE.lat + (m / 6_371_000) * (180 / Math.PI), lng: HERE.lng })
  const row = (id, position, status = 'want_to_go') => ({ id, position, status, listIds: [], genre: null, createdAt: '2026-01-01T00:00:00Z' })
  const rows = [
    row('近い', north(100)),
    row('遠い', north(3000)),
    row('場所なし', null),
    row('もういい', north(200), 'no_thanks'),
    row('また', north(500), 'visit_again'),
  ]
  const ids = (list) => list.map(({ id }) => id)

  it('「もういい」のほかは、地図に出る店と同じ', () => {
    const map = mapShops(rows, { listId: null, genres: [], walkOnly: true, from: HERE })
    const kept = walkRows(rows, HERE)
    assert.deepEqual(ids(kept.filter(({ status }) => status !== 'no_thanks')).sort(), ids(map).sort())
    assert.deepEqual(ids(kept), ['近い', 'もういい', 'また'])
  })
  it('場所の無い店は出さない', () => {
    assert.deepEqual(walkRows([row('場所なし', null)], HERE), [])
  })
})

describe('幅の形', () => {
  it('サーバでは電話の形', () => {
    const Form = () => useMemoForm()
    assert.equal(renderToString(createElement(Form)), 'phone')
  })
})
