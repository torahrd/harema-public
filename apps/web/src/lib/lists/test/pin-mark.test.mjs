// S-3・S-4・S-5: ピンの頭の印(pinMarkFor)とモノトーンのピンの値。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { pinIconFor, pinMarkFor } from '../../../../../../packages/shared/lists/index.ts'
import { MONO_PIN } from '../../../../../../packages/shared/pin-colors/index.ts'

const lists = [
  { id: 'b', icon: '🍜', color: '#3F8F5F', created_at: '2026-02-01T00:00:00Z' },
  { id: 'a', icon: null, color: null, created_at: '2026-01-01T00:00:00Z' },
  { id: 'c', icon: '#', color: '#C9463D', created_at: '2026-03-01T00:00:00Z' },
  { id: 'd', icon: '☕', color: null, created_at: '2026-01-15T00:00:00Z' },
  { id: 'e', icon: null, color: '#112233', created_at: '2026-01-20T00:00:00Z' },
]
const inputs = [
  [[], null], [['a'], null], [['a', 'b'], null], [['c'], null], [['b', 'c'], null], [['a', 'd'], null], [['a', 'e'], null],
  [['b'], 'b'], [['b', 'c'], 'c'], [['a'], 'a'], [['x'], null], [['b'], 'zzz'], [[], 'b'],
]

describe('S-3 アイコンのモードは pinIconFor と同じ答え', () => {
  it('全ての入力で、icon の答え(null は basic)になる', () => {
    for (const [ids, selected] of inputs) {
      const icon = pinIconFor(ids, lists, selected)
      const mark = pinMarkFor(ids, lists, selected, 'icon')
      assert.deepEqual(mark, icon === null ? { kind: 'basic' } : { kind: 'icon', icon }, JSON.stringify([ids, selected]))
    }
  })
})

describe('S-4 色のモードの決め方(pinIconFor と同じ決め方で color を見る)', () => {
  it('絞っている時はそのリストの color(null なら basic)', () => {
    assert.deepEqual(pinMarkFor(['b', 'c'], lists, 'c', 'color'), { kind: 'mono', color: '#C9463D' })
    assert.deepEqual(pinMarkFor(['a'], lists, 'a', 'color'), { kind: 'basic' })
    assert.deepEqual(pinMarkFor(['d'], lists, 'd', 'color'), { kind: 'basic' })
    assert.deepEqual(pinMarkFor(['b'], lists, 'zzz', 'color'), { kind: 'basic' })
  })
  it('絞っていない時は古い順で最初の色ありのリスト', () => {
    // b(2026-02)・c(2026-03)では b が古い
    assert.deepEqual(pinMarkFor(['c', 'b'], lists, null, 'color'), { kind: 'mono', color: '#3F8F5F' })
    // a(色なし・01-01)・d(色なし・01-15)・e(色あり・01-20)・b → 色ありで一番古いのは e
    assert.deepEqual(pinMarkFor(['a', 'b', 'd', 'e'], lists, null, 'color'), { kind: 'mono', color: '#112233' })
  })
  it('どのリストにも無い店は basic', () => {
    assert.deepEqual(pinMarkFor([], lists, null, 'color'), { kind: 'basic' })
    assert.deepEqual(pinMarkFor(['x'], lists, null, 'color'), { kind: 'basic' })
  })
  it('アイコンだけのリスト(色なし)の店は basic(色のモードではアイコンを出さない)', () => {
    assert.deepEqual(pinMarkFor(['d'], lists, null, 'color'), { kind: 'basic' })
    assert.deepEqual(pinMarkFor(['a', 'd'], lists, null, 'color'), { kind: 'basic' })
  })
  it('絞りに依らない色のないリストの店も、色のモードでは icon を返さない', () => {
    for (const [ids, selected] of inputs) {
      assert.notEqual(pinMarkFor(ids, lists, selected, 'color').kind, 'icon')
    }
  })
})

describe('S-5 モノトーンのピンの値は Issue #438 の 3 の数値のとおり', () => {
  const edge = (color, opacity) => ({ color, opacity, width: 0.7 })
  it('明るい外観の行きたい', () => {
    assert.deepEqual(MONO_PIN.light.want_to_go, {
      fill: '#FFFFFF', stroke: '#171918', strokeWidth: 1.7, under: null, dot: { r: 5.6, edge: edge('#171918', 0.35) },
    })
  })
  it('明るい外観のまた行きたい', () => {
    assert.deepEqual(MONO_PIN.light.visit_again, {
      fill: '#2A2D2B', stroke: '#171918', strokeWidth: 1, under: { r: 6.9, fill: '#FFFFFF' }, dot: { r: 5.6, edge: null },
    })
  })
  it('暗い外観の行きたい', () => {
    assert.deepEqual(MONO_PIN.dark.want_to_go, {
      fill: '#2A2D2B', stroke: '#FAFAFA', strokeWidth: 1.7, under: null, dot: { r: 5.6, edge: edge('#FAFAFA', 0.5) },
    })
  })
  it('暗い外観のまた行きたい', () => {
    assert.deepEqual(MONO_PIN.dark.visit_again, {
      fill: '#FAFAFA', stroke: '#171918', strokeWidth: 1, under: null, dot: { r: 5.6, edge: edge('#171918', 0.35) },
    })
  })
})
