// 取り込みの追加先(入力 → 送る形)。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { importPlacesInputSchema } from '@harema/shared/validations'
import { INITIAL_TARGET_FORM, chosenTargetId, resolveTarget } from '../../place-import/target.ts'

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LISTS = [{ id: uuid(1) }, { id: uuid(2) }]
const SHARED = [{ id: uuid(5), placeCount: 3 }]
const resolve = (form = {}, env = {}) =>
  resolveTarget(
    { ...INITIAL_TARGET_FORM, ...form },
    { lists: LISTS, sharedLists: SHARED, count: 15, firstName: '京都旅行', colorMode: false, ...env },
  )

describe('T-1 使う追加先', () => {
  const free = (n) => ({ id: uuid(n), full: false })
  const full = (n) => ({ id: uuid(n), full: true })
  it('選んだ物が使えればそれ・初めは新しい物', () => {
    assert.equal(chosenTargetId([free(1), free(2)], uuid(2), 3), uuid(2))
    assert.equal(chosenTargetId([free(1)], null, 3), null)
    assert.equal(chosenTargetId([], null, 3), null)
  })
  it('選んだ物が無くなった・入りきらない時は、新しい物。作れなければ、使える先頭の物', () => {
    assert.equal(chosenTargetId([free(1)], uuid(9), 2), null)
    assert.equal(chosenTargetId([full(1)], uuid(1), 2), null)
    assert.equal(chosenTargetId([full(1), free(2)], uuid(1), 2), uuid(2))
    assert.equal(chosenTargetId([free(1), free(2), free(3)], null, 3), uuid(1))
  })
  it('作れず、どれも入りきらない時は選べない', () => {
    assert.equal(chosenTargetId([full(1), full(2)], null, 2), undefined)
  })
})

describe('T-2 送る形', () => {
  it('初めは「追加しない」= null', () => {
    assert.equal(resolve().target, null)
  })
  it('新しいリスト: 名前は触るまで初めの値・アイコンか色は、分け方の片方だけ・今の id を全部渡す', () => {
    const knownIds = [uuid(1), uuid(2)]
    assert.deepEqual(resolve({ face: 'list' }).target, { kind: 'new_list', name: '京都旅行', icon: null, color: null, knownIds })
    assert.deepEqual(resolve({ face: 'list', name: ' 旅 ', icon: '🍵', color: '#C56373' }).target, {
      kind: 'new_list',
      name: '旅',
      icon: '🍵',
      color: null,
      knownIds,
    })
    assert.deepEqual(resolve({ face: 'list', icon: '🍵', color: '#C56373' }, { colorMode: true }).target, {
      kind: 'new_list',
      name: '京都旅行',
      icon: null,
      color: '#C56373',
      knownIds,
    })
  })
  it('新しい一時リスト: 名前と日数', () => {
    assert.deepEqual(resolve({ face: 'shared' }).target, { kind: 'new_shared', name: '京都旅行', days: 30, knownIds: [uuid(5)] })
  })
  it('今ある物: id だけ(名前などの入力が足りなくても始められる)', () => {
    assert.deepEqual(resolve({ face: 'list', listId: uuid(2), name: '' }).target, { kind: 'list', id: uuid(2) })
    assert.deepEqual(resolve({ face: 'shared', sharedId: uuid(5), daysText: '' }).target, { kind: 'shared', id: uuid(5) })
  })
  it('入力が足りない時は undefined(始められない)', () => {
    assert.equal(resolve({ face: 'list', name: '' }).target, undefined)
    assert.equal(resolve({ face: 'list', icon: 'ab' }).target, undefined)
    assert.equal(resolve({ face: 'list' }, { colorMode: true }).target, undefined)
    assert.equal(resolve({ face: 'shared', daysText: '0' }).target, undefined)
    assert.equal(resolve({ face: 'shared', daysText: '91' }).target, undefined)
    assert.equal(resolve({ face: 'shared' }, { firstName: '' }).target, undefined)
  })
  it('一時リストが 2 個で、どちらにも入りきらない時・門が閉じた時は、選んでいても始められない', () => {
    const sharedLists = [{ id: uuid(5), placeCount: 6 }, { id: uuid(6), placeCount: 20 }]
    const choice = resolve({ face: 'shared' }, { sharedLists })
    assert.equal(choice.sharedId, undefined)
    assert.equal(choice.target, undefined)
    assert.equal(resolve({ face: 'shared' }, { sharedLists: null }).target, undefined)
    assert.equal(resolve({ face: 'list' }, { lists: null }).target, undefined)
  })
  it('送る形は、サーバの入力の検査を通る', () => {
    const places = [{ googlePlaceId: `ChIJ${'0'.repeat(23)}`, memo: null }]
    for (const form of [{}, { face: 'list' }, { face: 'shared' }, { face: 'list', listId: uuid(1) }, { face: 'shared', sharedId: uuid(5) }]) {
      assert.ok(importPlacesInputSchema.safeParse({ places, target: resolve(form).target }).success, JSON.stringify(form))
    }
  })
})
