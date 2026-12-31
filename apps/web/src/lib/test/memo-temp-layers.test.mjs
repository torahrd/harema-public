// 一時リストの重なりの決まり(packages/shared/memo/layers.ts。harema#509)。店・リスト・書く行の決まりは apps/mobile/src/memo/test/layers.test.mjs。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  dropGone,
  escapeCloses,
  frontView,
  goneFrom,
  keepAfterSend,
  tabChange,
  viewAfterClose,
  viewState,
} from '../../../../../packages/shared/memo/index.ts'

const settings = { kind: 'settings', key: 1 }
const temps = { kind: 'temps', key: 2 }
const temp = (id, key = 3) => ({ kind: 'temp', key, id })
const pick = (into = null, from = 'list') => ({ kind: 'tempPick', key: 4, into, from })
const tempWrite = (into = null) => ({ kind: 'tempWrite', key: 5, into })
const send = { kind: 'tempSend', key: 6 }
const write = { kind: 'write', key: 7, at: { afterId: null, status: 'want_to_go' } }
const kinds = (layers) => layers.map((layer) => layer.kind)

describe('「店を選択」は一覧と地図の中の形', () => {
  it('設定から入っても一覧と地図を隠さず、上に確かめが載ると隠れる', () => {
    assert.deepEqual(viewState('list', 'list', [settings, temps, pick()]), { front: true, active: true })
    assert.deepEqual(viewState('map', 'map', [settings, temps, pick()]), { front: true, active: true })
    assert.deepEqual(viewState('list', 'list', [settings, temps, pick(), send]), { front: true, active: false })
    assert.deepEqual(viewState('list', 'list', [settings, temps]), { front: true, active: false })
  })

  it('選んでいる間もタブを替えられ、「店を選択」の下に在る書く行は閉じない', () => {
    assert.deepEqual(tabChange('list', 'list', [settings, pick()]), { view: 'list', keep: null })
    assert.equal(frontView('map', [write, pick()]), 'map')
    assert.deepEqual(tabChange('map', 'map', [write, pick()]), { view: 'map', keep: null })
    assert.equal(tabChange('list', 'map', [pick()]), null)
  })

  it('閉じると、入る前に前に出ていた方へ戻る', () => {
    assert.equal(viewAfterClose([settings, pick(null, 'map')], 1, 'list'), 'map')
    assert.equal(viewAfterClose([pick(null, 'map'), send], 1, 'list'), 'list')
    assert.equal(viewAfterClose([settings], 0, 'map'), 'map')
  })
})

describe('送った後', () => {
  it('送った後の戻るで確かめに戻らない(選ぶ形と設定の「一時リスト」も畳む)', () => {
    const layers = [settings, temps, pick(), send]
    const keep = keepAfterSend(layers, send.key)
    assert.deepEqual(kinds([...layers.slice(0, keep), temp('a')]), ['settings', 'temp'])
    assert.equal(keepAfterSend([pick(), send], send.key), 0)
    assert.equal(keepAfterSend([send], send.key), 0)
  })

  it('答えを待つ間に確かめを閉じていれば、何も畳まない', () => {
    assert.equal(keepAfterSend([settings, temps], send.key), null)
  })
})

describe('消えた物', () => {
  const state = (lists, draft = null) => ({ lists: lists.map((id) => ({ id })), draft })

  it('手元の要約に無い一時リストは落ち、在る物は残る', () => {
    const history = { layers: [settings, temp('a')], depth: 2 }
    assert.deepEqual(kinds(dropGone(history, [], [], state(['a'])).layers), ['settings', 'temp'])
    assert.deepEqual(kinds(dropGone(history, [], [], state([])).layers), ['settings'])
    assert.equal(goneFrom([settings, temp('a')], [], [], state(['a'])), null)
    assert.equal(goneFrom([settings, temp('a')], [], [], state([])), 1)
  })

  it('下書きの無い「店を選択」・確かめ・書く所は残らない', () => {
    const layers = [pick(), send, tempWrite()]
    assert.equal(goneFrom(layers, [], [], state([], { into: null })), null)
    assert.equal(goneFrom(layers, [], [], state([])), 0)
    assert.equal(goneFrom([send], [], [], state([])), 0)
    assert.equal(goneFrom([tempWrite()], [], [], state([])), 0)
    assert.equal(goneFrom([send], [], [], state(['a'], { into: 'a' })), 0)
  })

  it('足す時は、足す先が在り、下書きの足す先が同じ間だけ残る。書く所は下書きが無くても残る', () => {
    assert.equal(goneFrom([temp('a'), pick('a')], [], [], state(['a'], { into: 'a' })), null)
    assert.equal(goneFrom([temp('a'), pick('a')], [], [], state(['a'], { into: null })), 1)
    assert.equal(goneFrom([temp('a'), tempWrite('a')], [], [], state(['a'])), null)
    assert.equal(goneFrom([tempWrite('a')], [], [], state([])), 0)
  })
})

describe('Escape', () => {
  it('外枠が閉じる物と、画面が自分で受ける書く所', () => {
    for (const layer of [temps, temp('a'), pick(), send]) assert.equal(escapeCloses([layer]), true, layer.kind)
    assert.equal(escapeCloses([tempWrite()]), false)
    assert.equal(escapeCloses([]), false)
  })
})
