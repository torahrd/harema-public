// W-5: ログインの後の戻り先(pending-return.ts)。/s/<64 字> だけ通す・読んだら消す・期限。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  isSharedListReturnPath,
  putPendingSharedListReturn,
  SHARED_LIST_RETURN_KEY,
  takePendingSharedListReturn,
} from '../pending-return.ts'

const T = '0123456789abcdef'.repeat(4)
const PATH = `/s/${T}`

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    map,
  }
}

describe('W-5 戻り先', () => {
  it('/s/<64 字の 16 進> だけ通す', () => {
    assert.equal(isSharedListReturnPath(PATH), true)
    for (const bad of [`/s/${T.toUpperCase()}`, `/s/${T.slice(1)}`, `/s/${T}a`, `/s/${T}/x`, `//evil`, `https://evil/s/${T}`, `/s/${T}?x=1`, `/share`, '', null, 3]) {
      assert.equal(isSharedListReturnPath(bad), false, String(bad))
    }
  })

  it('置いて読むと道が返り、読んだら消える', () => {
    const s = memoryStorage()
    putPendingSharedListReturn(PATH, () => s, 1000)
    assert.equal(takePendingSharedListReturn(() => s, 2000), PATH)
    assert.equal(s.map.size, 0)
    assert.equal(takePendingSharedListReturn(() => s, 2000), null)
  })

  it('外れた道は置かない', () => {
    const s = memoryStorage()
    putPendingSharedListReturn('//evil', () => s)
    putPendingSharedListReturn('https://evil.example/', () => s)
    assert.equal(s.map.size, 0)
  })

  it('期限(10 分)を過ぎた物・先の時刻の物は null で、消える', () => {
    const s = memoryStorage()
    putPendingSharedListReturn(PATH, () => s, 1000)
    assert.equal(takePendingSharedListReturn(() => s, 1000 + 10 * 60 * 1000 + 1), null)
    assert.equal(s.map.size, 0)
    putPendingSharedListReturn(PATH, () => s, 10_000_000)
    assert.equal(takePendingSharedListReturn(() => s, 1000), null)
  })

  it('storage に別の道・壊れた JSON が入っていても通さない', () => {
    const s = memoryStorage()
    s.setItem(SHARED_LIST_RETURN_KEY, JSON.stringify({ v: 1, path: '//evil', createdAt: 1000 }))
    assert.equal(takePendingSharedListReturn(() => s, 1000), null)
    s.setItem(SHARED_LIST_RETURN_KEY, '{oops')
    assert.equal(takePendingSharedListReturn(() => s, 1000), null)
    s.setItem(SHARED_LIST_RETURN_KEY, JSON.stringify({ v: 2, path: PATH, createdAt: 1000 }))
    assert.equal(takePendingSharedListReturn(() => s, 1000), null)
  })

  it('storage が投げても投げない', () => {
    const broken = () => {
      throw new Error('no storage')
    }
    assert.doesNotThrow(() => putPendingSharedListReturn(PATH, broken))
    assert.equal(takePendingSharedListReturn(broken), null)
  })
})
