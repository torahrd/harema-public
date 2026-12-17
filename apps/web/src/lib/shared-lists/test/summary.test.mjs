// 一時リストの入口の状態(summary.ts): 門が閉じている・読みの失敗は入口を出さない。リンクの値は client へ渡さない。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { toSharedListsState } from '../summary.ts'

const own = [
  { id: 'a', name: '忘年会の候補', token: 'f'.repeat(64), expiresAt: '2027-01-08T11:00:00Z', createdAt: '2026-12-09T11:00:00Z', placeCount: 12 },
]

describe('toSharedListsState', () => {
  it('門が閉じている・読みの失敗は入口を出さない(閉じる側)', () => {
    assert.deepEqual(toSharedListsState(false, own, true), { open: false })
    assert.deepEqual(toSharedListsState(true, null, true), { open: false })
    assert.deepEqual(toSharedListsState(false, null, false), { open: false })
  })
  it('開いていれば自分の一時リストを渡す(0 個でも open)・リンクの値は含めない', () => {
    const state = toSharedListsState(true, own, false)
    assert.equal(state.open, true)
    assert.deepEqual(state.lists, [
      { id: 'a', name: '忘年会の候補', placeCount: 12, expiresAt: '2027-01-08T11:00:00Z', createdAt: '2026-12-09T11:00:00Z' },
    ])
    assert.ok(!JSON.stringify(state).includes('token'))
    assert.deepEqual(toSharedListsState(true, [], false), { open: true, lists: [], searchOpen: false })
  })
  it('searchOpen(この単位で足す入口の門)は open の時だけ載り、そのまま渡す(偽でも open は変わらない)', () => {
    assert.deepEqual(toSharedListsState(true, [], true), { open: true, lists: [], searchOpen: true })
    assert.equal(toSharedListsState(true, own, false).searchOpen, false)
    assert.equal(toSharedListsState(true, own, true).searchOpen, true)
    // 門が閉じている・読みの失敗では、searchOpen が真でも入口は出ない
    assert.equal('searchOpen' in toSharedListsState(false, own, true), false)
    assert.equal('searchOpen' in toSharedListsState(true, null, true), false)
  })
})
