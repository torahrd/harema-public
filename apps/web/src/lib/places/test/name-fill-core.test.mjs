// C1〜C7: 保存した店に店データの名前を付ける核(name-fill-core.ts)。偽の依存だけ。ネットワーク・DB は使わない。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runNameFill } from '../name-fill-core.ts'

const tick = () => new Promise((resolve) => setTimeout(resolve, 1))
const none = { kind: 'none' }
const failed = { kind: 'failed' }
const match = (placeId) => ({ kind: 'match', placeId })

/** 保存した店 `id`(Google の id は `g-<id>`)の近くに在る `count` 軒。店の名前は `<id>/<k>`。 */
const shopsOf = (id, count) =>
  Array.from({ length: count }, (_, i) => ({
    savedPlaceId: id,
    googlePlaceId: `g-${id}`,
    shopId: i + 1,
    name: `${id}/${i + 1}`,
    latitude: 35.123,
    longitude: 139.456,
  }))

/** `answers[名前]` を `match` の答えにする(無ければ none。関数なら呼ぶ)。呼んだ順を `log` に残す。 */
function setup(shops, answers = {}, finish = async (_id, shopId) => shopId !== null) {
  const log = []
  return {
    log,
    matched: () => log.filter((e) => e[0] === 'match').map((e) => e[1]),
    finished: () => log.filter((e) => e[0] === 'finish').map((e) => [e[1], e[2]]),
    deps: {
      claim: async () => shops,
      match: async (shop) => {
        log.push(['match', shop.name, shop])
        await tick()
        const answer = answers[shop.name] ?? none
        return typeof answer === 'function' ? answer() : answer
      },
      finish: async (id, shopId) => {
        log.push(['finish', id, shopId])
        return finish(id, shopId)
      },
    },
  }
}
const boom = () => {
  throw new Error('秘密の本文')
}

describe('同じ店を決める', () => {
  it('C1 別の placeId・none なら、finish に番号を渡さない', async () => {
    const t = setup(shopsOf('a', 2), { 'a/1': match('g-other'), 'a/2': none })
    const r = await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(t.finished(), [['a', null]])
    assert.deepEqual(r, { places: 1, calls: 2, filled: 0, unmatched: 1, failed: 0, stopped: false })
  })
  it('C2 一致したら残りの軒を確かめず、その番号で 1 回だけ finish する', async () => {
    const t = setup(shopsOf('a', 4), { 'a/1': match('g-other'), 'a/2': match('g-a') })
    const r = await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(t.matched(), ['a/1', 'a/2'])
    assert.deepEqual(t.finished(), [['a', 2]])
    assert.deepEqual(r, { places: 1, calls: 2, filled: 1, unmatched: 0, failed: 0, stopped: false })
  })
  it('C2 finish が偽(本人が先に書いた・番号の重なり)なら、付けた数に入れない', async () => {
    const t = setup(shopsOf('a', 1), { 'a/1': match('g-a') }, async () => false)
    const r = await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(r, { places: 1, calls: 1, filled: 0, unmatched: 0, failed: 0, stopped: false })
  })
  it('C3 全部違えば finish(null) を 1 回', async () => {
    const t = setup(shopsOf('a', 4))
    await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(t.matched(), ['a/1', 'a/2', 'a/3', 'a/4'])
    assert.deepEqual(t.finished(), [['a', null]])
  })
  it('C4 claim が 0 行なら、match も finish も 0 回', async () => {
    const t = setup([])
    const r = await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(t.log, [])
    assert.deepEqual(r, { places: 0, calls: 0, filled: 0, unmatched: 0, failed: 0, stopped: false })
  })
  it('match に渡すのは名前と座標だけ', async () => {
    const t = setup(shopsOf('a', 1))
    await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(t.log[0][2], { name: 'a/1', latitude: 35.123, longitude: 139.456 })
  })
})

describe('C5 失敗', () => {
  for (const [label, answers, finish] of [
    ['failed', { 'a/2': failed }, undefined],
    ['match の例外', { 'a/2': boom }, undefined],
  ]) {
    it(`1 店目の失敗(${label})は、その店だけ飛ばす`, async () => {
      const t = setup([...shopsOf('a', 3), ...shopsOf('b', 1), ...shopsOf('c', 1)], { ...answers, 'c/1': match('g-c') }, finish)
      const r = await runNameFill(t.deps, { concurrency: 1 })
      assert.deepEqual(t.matched(), ['a/1', 'a/2', 'b/1', 'c/1'])
      assert.deepEqual(t.finished(), [['b', null], ['c', 1]])
      assert.deepEqual(r, { places: 3, calls: 4, filled: 1, unmatched: 1, failed: 1, stopped: false })
    })
  }
  it('1 店目の失敗(finish の例外)は、その店をやり直さず、ほかの店が進む', async () => {
    const t = setup([...shopsOf('a', 3), ...shopsOf('b', 1)], { 'a/1': match('g-a'), 'b/1': match('g-b') }, async (id) => {
      if (id === 'a') boom()
      return true
    })
    const r = await runNameFill(t.deps, { concurrency: 1 })
    assert.deepEqual(t.finished(), [['a', 1], ['b', 1]])
    assert.deepEqual(r, { places: 2, calls: 2, filled: 1, unmatched: 0, failed: 1, stopped: false })
  })
  it('2 店目の失敗の後は新しい店を始めず、もう始めた店は finish まで進む', async () => {
    // a・b はすぐ失敗する。c は同時に始まっていて、あと 2 軒ある。d・e はまだ始まっていない
    const shops = [...shopsOf('a', 1), ...shopsOf('b', 2), ...shopsOf('c', 3), ...shopsOf('d', 1), ...shopsOf('e', 1)]
    const t = setup(shops, { 'a/1': failed, 'b/1': failed, 'c/3': match('g-c') })
    const r = await runNameFill(t.deps, { concurrency: 3 })
    const started = new Set(t.matched().map((name) => name.split('/')[0]))
    assert.ok(started.has('c') && !started.has('e'))
    assert.ok(t.matched().includes('c/3'))
    assert.ok(t.finished().some(([id, shopId]) => id === 'c' && shopId === 3))
    assert.ok(!t.finished().some(([id]) => id === 'a' || id === 'b'))
    assert.equal(r.failed, 2)
    assert.equal(r.filled, 1)
    assert.equal(r.stopped, true)
  })
  it('同時 1 店なら、2 店目の失敗でちょうど止まる', async () => {
    const t = setup(['a', 'b', 'c', 'd'].flatMap((id) => shopsOf(id, 2)), { 'a/1': failed, 'c/1': failed })
    const r = await runNameFill(t.deps, { concurrency: 1 })
    assert.deepEqual(t.matched(), ['a/1', 'b/1', 'b/2', 'c/1'])
    assert.deepEqual(t.finished(), [['b', null]])
    assert.deepEqual(r, { places: 4, calls: 4, filled: 0, unmatched: 1, failed: 2, stopped: true })
  })
  it('claim の例外でも投げず、その場で止まる', async () => {
    const t = setup([])
    const r = await runNameFill({ ...t.deps, claim: async () => boom() }, { concurrency: 4 })
    assert.deepEqual(t.log, [])
    assert.deepEqual(r, { places: 0, calls: 0, filled: 0, unmatched: 0, failed: 0, stopped: true })
  })
})

describe('C6 同時の数', () => {
  it('店どうしは同時に 4 店まで・店の中は 1 軒ずつ', async () => {
    const shops = Array.from({ length: 10 }, (_, i) => shopsOf(`p${i}`, 4)).flat()
    const running = new Map()
    let max = 0
    let overlapped = false
    const t = setup(shops)
    const inner = t.deps.match
    const r = await runNameFill(
      {
        ...t.deps,
        match: async (shop) => {
          const id = shop.name.split('/')[0]
          if (running.has(id)) overlapped = true
          running.set(id, true)
          max = Math.max(max, running.size)
          const answer = await inner(shop)
          running.delete(id)
          return answer
        },
      },
      { concurrency: 4 },
    )
    assert.equal(max, 4)
    assert.equal(overlapped, false)
    assert.equal(r.calls, 40)
    assert.equal(r.unmatched, 10)
  })
})

describe('C7 結果', () => {
  it('件数と真偽だけで、識別子・店名・座標・誤りの本文が入らない', async () => {
    const t = setup([...shopsOf('saved-1', 1), ...shopsOf('saved-2', 1)], { 'saved-1/1': match('g-saved-1'), 'saved-2/1': boom })
    const r = await runNameFill(t.deps, { concurrency: 4 })
    assert.deepEqual(Object.keys(r).sort(), ['calls', 'failed', 'filled', 'places', 'stopped', 'unmatched'])
    assert.ok(Object.values(r).every((v) => typeof v === 'number' || typeof v === 'boolean'))
  })
})
