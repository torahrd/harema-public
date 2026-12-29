// T5: リストの出し入れの列(place-lists.ts)。画面を閉じて開き直しても、押した順と値を守るか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPlaceLists } from '../place-lists.ts'

const OK = { ok: true }
const FAILED = { ok: false, reason: 'failed' }
const X = { id: 'x', name: '夜', icon: null, color: null, created_at: '2026-12-01T00:00:00Z' }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** 返事を手で返す受け口に付けた列。`sent` = 送った物、`reply(結果)` = いちばん古い 1 本に返す。 */
function setup(listIds = []) {
  const sent = []
  const waiting = []
  const told = { failed: [], most: 0, closed: false }
  const store = createPlaceLists({
    row: { listIds },
    send: (listId, add) => {
      sent.push(`${add ? '入' : '外'} ${listId}`)
      return new Promise((resolve) => {
        waiting.push(resolve)
        told.most = Math.max(told.most, waiting.length)
      })
    },
    isClosed: () => told.closed,
    onFailed: (reason) => told.failed.push(reason),
  })
  const reply = async (result = OK) => {
    assert.ok(waiting.length > 0, '待っている 1 本が無い')
    waiting.shift()(result)
    await tick()
  }
  return { store, sent, told, reply, ids: () => [...store.snapshot().listIds] }
}

describe('リストの列', () => {
  it('入 → 外 → 画面が外れて付き直す → 入: 押した順に 1 本ずつ送り、最後は入ったまま', async () => {
    const { store, sent, told, reply, ids } = setup()
    const leave = store.subscribe(() => {})
    store.change(['x'])
    await tick()
    store.change([])
    leave()
    store.subscribe(() => {})
    store.sync({ listIds: [] }, [])
    assert.deepEqual(ids(), [])
    store.change(['x'])
    assert.deepEqual(ids(), ['x'])
    for (let i = 0; i < 3; i++) await reply()
    assert.deepEqual(sent, ['入 x', '外 x', '入 x'])
    assert.equal(told.most, 1)
    assert.deepEqual(ids(), ['x'])
  })
  it('返事の前の古い row では押した値のまま。返事の後の row で重ねが消える', async () => {
    const { store, reply, ids } = setup()
    store.change(['x'])
    await tick()
    store.sync({ listIds: [] }, [])
    assert.deepEqual(ids(), ['x'])
    // 返事の前に、書いた後の row が先に来ても、まだ消さない
    store.sync({ listIds: ['x'] }, [])
    store.sync({ listIds: [] }, [])
    assert.deepEqual(ids(), ['x'])
    await reply()
    store.sync({ listIds: [] }, [])
    assert.deepEqual(ids(), ['x'])
    store.sync({ listIds: ['x'] }, [])
    store.sync({ listIds: [] }, [])
    assert.deepEqual(ids(), [], '重ねが消えた後は row のまま')
  })
  it('落ちたら row へ戻る', async () => {
    const { store, told, reply, ids } = setup()
    store.change(['x'])
    await tick()
    await reply(FAILED)
    assert.deepEqual(ids(), [])
    assert.deepEqual(told.failed, ['failed'])
  })
  it('前の 1 つが通っていれば、落ちた時は通った値へ戻る', async () => {
    const { store, reply, ids } = setup()
    store.change(['x'])
    store.change([])
    await tick()
    await reply()
    assert.deepEqual(ids(), [])
    await reply(FAILED)
    assert.deepEqual(ids(), ['x'])
  })
  it('pause 2 回 → resume 1 回で続きが動く。止めている間は送らず、返事も控える', async () => {
    const { store, sent, told, reply } = setup()
    store.change(['x'])
    await tick()
    store.change([])
    store.pause()
    await reply(FAILED)
    store.pause()
    assert.deepEqual(told.failed, [])
    assert.equal(sent.length, 1)
    store.resume()
    await tick()
    assert.deepEqual(told.failed, ['failed'])
    assert.deepEqual(sent, ['入 x', '外 x'])
  })
  it('閉じた印の後は送らず、知らせ 0', async () => {
    const { store, sent, told, reply } = setup()
    store.change(['x'])
    await tick()
    store.change([])
    store.pause()
    told.closed = true
    store.resume()
    await reply(FAILED)
    assert.equal(sent.length, 1)
    assert.deepEqual(told.failed, [])
  })
  it('作ったばかりのリストは、lists に出るまで created に在る', async () => {
    const { store, sent, ids } = setup()
    store.addCreated(X)
    await tick()
    assert.deepEqual(sent, ['入 x'])
    assert.deepEqual(ids(), ['x'])
    store.sync({ listIds: [] }, [])
    assert.deepEqual(store.snapshot().created, [X])
    store.sync({ listIds: [] }, [X])
    assert.deepEqual(store.snapshot().created, [])
    assert.deepEqual(ids(), ['x'])
  })
  it('変わらない間は、同じ snapshot を返し、知らせない', () => {
    const { store } = setup(['x'])
    let calls = 0
    store.subscribe(() => {
      calls += 1
    })
    const before = store.snapshot()
    store.sync({ listIds: ['x'] }, [X])
    assert.equal(store.snapshot(), before)
    assert.equal(calls, 0)
  })
})
