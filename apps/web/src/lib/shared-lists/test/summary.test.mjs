// 一時リストの入口の状態(summary.ts): 門が閉じている・読みの失敗は入口を出さない。リンクの値は client へ渡さない。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { toSharedListsState } from '../summary.ts'

const own = [
  { id: 'a', name: '忘年会の候補', token: 'f'.repeat(64), expiresAt: '2027-01-08T11:00:00Z', createdAt: '2026-12-09T11:00:00Z', placeCount: 12 },
]

describe('toSharedListsState', () => {
  it('門が閉じている・読みの失敗は入口を出さない(閉じる側)', () => {
    assert.deepEqual(toSharedListsState(false, own), { open: false })
    assert.deepEqual(toSharedListsState(true, null), { open: false })
    assert.deepEqual(toSharedListsState(false, null), { open: false })
  })
  it('開いていれば自分の一時リストを渡す(0 個でも open)・リンクの値は含めない', () => {
    const state = toSharedListsState(true, own)
    assert.equal(state.open, true)
    assert.deepEqual(state.lists, [
      { id: 'a', name: '忘年会の候補', placeCount: 12, expiresAt: '2027-01-08T11:00:00Z', createdAt: '2026-12-09T11:00:00Z' },
    ])
    assert.ok(!JSON.stringify(state).includes('token'))
    assert.deepEqual(toSharedListsState(true, []), { open: true, lists: [] })
  })
})
