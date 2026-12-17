// 足す途中の帯で入れて詳細へ戻った時の「一時リストに入れました。」の合図(added-notice.ts)。置く → 読んだら消える・60 秒・同じ一時リストだけ。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  markSharedAddedNotice,
  SHARED_ADDED_NOTICE_KEY,
  SHARED_ADDED_NOTICE_MAX_AGE_MS,
  takeSharedAddedNotice,
} from '../added-notice.ts'

const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    map,
  }
}

describe('added-notice: 足す途中の帯の後に詳細で出す合図', () => {
  it('置いて同じ一時リストの詳細が読むと true で、読んだら消える(2 回目は false)', () => {
    const s = memoryStorage()
    markSharedAddedNotice(ID, () => s, 1000)
    assert.equal(takeSharedAddedNotice(ID, () => s, 2000), true)
    assert.equal(s.map.size, 0)
    assert.equal(takeSharedAddedNotice(ID, () => s, 2000), false)
  })
  it('置いていなければ false(詳細を普通に開いた時は出さない)', () => {
    assert.equal(takeSharedAddedNotice(ID, () => memoryStorage(), 1000), false)
  })
  it('別の一時リストの詳細では出さず、合図は消える(古い印を後で拾わない)', () => {
    const s = memoryStorage()
    markSharedAddedNotice(ID, () => s, 1000)
    assert.equal(takeSharedAddedNotice(OTHER, () => s, 1500), false)
    assert.equal(s.map.size, 0)
    assert.equal(takeSharedAddedNotice(ID, () => s, 1500), false)
  })
  it('60 秒を超えた物・先の時刻の物は false で、消える', () => {
    const s = memoryStorage()
    markSharedAddedNotice(ID, () => s, 1000)
    assert.equal(takeSharedAddedNotice(ID, () => s, 1000 + SHARED_ADDED_NOTICE_MAX_AGE_MS + 1), false)
    assert.equal(s.map.size, 0)
    markSharedAddedNotice(ID, () => s, 1000 + SHARED_ADDED_NOTICE_MAX_AGE_MS)
    assert.equal(takeSharedAddedNotice(ID, () => s, 1000 + SHARED_ADDED_NOTICE_MAX_AGE_MS), true)
    markSharedAddedNotice(ID, () => s, 5000)
    assert.equal(takeSharedAddedNotice(ID, () => s, 1000), false)
  })
  it('壊れた値・形の違う値は false', () => {
    const s = memoryStorage()
    for (const raw of ['{oops', 'null', '3', JSON.stringify({ id: ID }), JSON.stringify({ id: 3, t: 1000 }), JSON.stringify({ id: ID, t: 'x' })]) {
      s.setItem(SHARED_ADDED_NOTICE_KEY, raw)
      assert.equal(takeSharedAddedNotice(ID, () => s, 1000), false, raw)
      assert.equal(s.map.size, 0)
    }
  })
  it('保存が使えない環境(storage が投げる)でも投げない', () => {
    const broken = () => {
      throw new Error('no storage')
    }
    assert.doesNotThrow(() => markSharedAddedNotice(ID, broken))
    assert.equal(takeSharedAddedNotice(ID, broken), false)
  })
  it('値は置いた時刻と一時リストの ID だけ(利用者を識別する物を入れない)', () => {
    const s = memoryStorage()
    markSharedAddedNotice(ID, () => s, 1000)
    assert.deepEqual(JSON.parse(s.getItem(SHARED_ADDED_NOTICE_KEY)), { id: ID, t: 1000 })
  })
})
