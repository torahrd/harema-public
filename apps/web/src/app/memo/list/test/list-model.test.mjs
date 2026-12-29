// メモの一覧の計算(packages/shared/memo/placements.ts と list-model.ts)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  INITIAL_SORT,
  applyNear,
  chooseSort,
  createRequestGate,
  onlyGenre,
  pageKeyOf,
  placementAfterWrite,
  revealOf,
  slotAfter,
  startNear,
  toggleGenre,
  writeAtFromPen,
  writeAtFromPoint,
} from '../list-model.ts'
import { MEMO_SORTS, applyPlacements, groupMemo, sortMemo } from '../../../../../../../packages/shared/memo/index.ts'

const row = (id, over = {}) => ({
  id,
  status: 'want_to_go',
  createdAt: `2026-12-0${id}T00:00:00Z`,
  googlePlaceId: null,
  shopDataId: null,
  position: null,
  listIds: [],
  shopName: id,
  genre: null,
  area: null,
  ...over,
})
const at = (id, afterId) => ({ id, afterId })
const ids = (rows) => rows.map((r) => r.id).join('')
const show = (groups) => [groups.want, groups.again, groups.noThanks].map(ids).join('/')

describe('書いた店を押した所に残す', () => {
  // 新しい順で 9 8 3 2 1 / 6 5 / 7
  const rows = [
    row('9'),
    row('8'),
    row('7', { status: 'no_thanks' }),
    row('6', { status: 'visit_again' }),
    row('5', { status: 'visit_again' }),
    row('3'),
    row('2'),
    row('1'),
  ]
  const groups = groupMemo(sortMemo(rows, 'newest', null))

  it('覚えた物が無ければ、並びのまま', () => {
    assert.equal(show(applyPlacements(groups, [], 'newest')), '98321/65/7')
  })
  it('途中の行のすぐ下', () => {
    assert.equal(show(applyPlacements(groups, [at('9', '2')], 'newest')), '83291/65/7')
  })
  it('頭から書いた店(null)は、並べ替えの位置のまま。ほかの店は当てる', () => {
    assert.equal(show(applyPlacements(groups, [at('8', null), at('5', null)], 'newest')), '98321/65/7')
    assert.equal(show(applyPlacements(groups, [at('8', null), at('9', '2')], 'newest')), '83291/65/7')
  })
  it('同じ行の下に 2 回書くと、後の物が行のすぐ下', () => {
    assert.equal(show(applyPlacements(groups, [at('8', '2'), at('9', '2')], 'newest')), '32981/65/7')
  })
  it('書いた店の下にもう 1 つ', () => {
    assert.equal(show(applyPlacements(groups, [at('8', '2'), at('9', '8')], 'newest')), '32891/65/7')
  })
  it('押した所の行がその頁に無い時は、並べ替えの位置のまま', () => {
    assert.equal(show(applyPlacements(groups, [at('9', '4')], 'newest')), '98321/65/7')
  })
  it('書いた店がその頁に無い時は、何もしない', () => {
    assert.equal(show(applyPlacements(groups, [at('4', '2')], 'newest')), '98321/65/7')
  })
  it('状態を変えて別の固まりになった時は、並べ替えの位置のまま', () => {
    assert.equal(show(applyPlacements(groups, [at('6', '2')], 'newest')), '98321/65/7')
  })
  it('新しい順と古い順は押した行のすぐ下、ほかの 3 つは並びのまま。元の固まりを変えない', () => {
    const expected = {
      newest: ['98321/65/7', '83291/65/7'],
      oldest: ['12389/56/7', '12938/56/7'],
      near: ['98321/65/7', '98321/65/7'],
      area: ['98321/65/7', '98321/65/7'],
      genre: ['98321/65/7', '98321/65/7'],
    }
    assert.deepEqual(MEMO_SORTS.toSorted(), Object.keys(expected).toSorted())
    for (const sort of MEMO_SORTS) {
      const sorted = groupMemo(sortMemo(rows, sort, null))
      const placed = show(applyPlacements(sorted, [at('9', '2')], sort))
      assert.deepEqual([show(sorted), placed], expected[sort], sort)
    }
  })
})

describe('書き足す所', () => {
  // 高さ 73 の行が 2 つと、見出しをはさんだ「また行きたい」「もういい」の 1 つずつ。
  const boxes = [
    { id: 'a', status: 'want_to_go', top: 190, height: 73 },
    { id: 'b', status: 'want_to_go', top: 263, height: 73 },
    { id: 'c', status: 'visit_again', top: 460, height: 73 },
    { id: 'd', status: 'no_thanks', top: 640, height: 73 },
  ]
  const cases = [
    ['1 行目より上', 100, null, 'want_to_go'],
    ['1 行目の上寄り(0.4 まで)', 219, null, 'want_to_go'],
    ['1 行目の 0.4 を越えた所', 220, 'a', 'want_to_go'],
    ['行の間', 263, 'a', 'want_to_go'],
    ['見出しの所は、その上の行', 400, 'b', 'want_to_go'],
    ['「また行きたい」の行', 500, 'c', 'visit_again'],
    ['「もういい」の中', 700, 'd', 'no_thanks'],
    ['末尾より下', 2000, 'd', 'no_thanks'],
  ]
  for (const [name, y, afterId, status] of cases) {
    it(name, () => assert.deepEqual(writeAtFromPoint(boxes, y), { afterId, status }))
  }
  it('店が無い時は、頭に「行きたい」', () => {
    assert.deepEqual(writeAtFromPoint([], 500), { afterId: null, status: 'want_to_go' })
    assert.deepEqual(writeAtFromPen([]), { afterId: null, status: 'want_to_go' })
  })
  it('末尾のペンは、「行きたい」の最後の行の下', () => {
    assert.deepEqual(writeAtFromPen([row('1'), row('2')]), { afterId: '2', status: 'want_to_go' })
  })
  it('書く行は押した行のすぐ下。無い行・null・店が無い時は 1 行目の前', () => {
    const shown = [row('1'), row('2')]
    const slot = (afterId, rows = shown) => slotAfter(rows, { afterId, status: 'want_to_go' })
    assert.deepEqual([slot('2'), slot('9'), slot(null), slot('2', [])], ['2', null, null, null])
  })
})

describe('押した所を覚える', () => {
  const write = { afterId: '2', status: 'visit_again' }
  const before = (over = {}) => ({ write, freshId: null, startRows: [row('1'), row('2')], ...over })
  it('書いている所から戻った回に新しい店が届いたら覚える', () => {
    assert.deepEqual(placementAfterWrite(before(), null, '3'), { id: '3', afterId: '2' })
  })
  it('前から在る店・やめた時・書く所を通らない保存・まだ書いている間は覚えない', () => {
    assert.equal(placementAfterWrite(before(), null, '1'), null)
    assert.equal(placementAfterWrite(before(), null, null), null)
    assert.equal(placementAfterWrite(before({ freshId: '3' }), null, '3'), null)
    assert.equal(placementAfterWrite(before({ write: null }), null, '3'), null)
    assert.equal(placementAfterWrite(before(), write, '3'), null)
  })
})

describe('書いた店を見せる手順', () => {
  const now = { write: null, active: true, listId: null, genres: [] }
  const plan = (over, state = {}) => revealOf(row('1', over), { ...now, ...state })
  it('見えている頁に在れば、移らず外さない', () => {
    assert.deepEqual(plan({}), { id: '1', leaveList: false, clearGenres: false, openNoThanks: false })
    assert.equal(plan({ listIds: ['l1'] }, { listId: 'l1' }).leaveList, false)
    assert.equal(plan({ genre: '鮨' }, { genres: ['鮨', '麺'] }).clearGenres, false)
  })
  it('今のタブに無ければ「すべて」へ・絞り込みに合わなければ外す・「もういい」なら開く', () => {
    assert.equal(plan({}, { listId: 'l1' }).leaveList, true)
    assert.equal(plan({}, { genres: ['鮨'] }).clearGenres, true)
    assert.equal(plan({ genre: '麺' }, { genres: ['鮨'] }).clearGenres, true)
    assert.equal(plan({ status: 'no_thanks' }).openNoThanks, true)
  })
  it('書いている間と、一覧が前に出ていない間は、何もしない', () => {
    assert.equal(plan({}, { write: { afterId: null, status: 'want_to_go' } }), null)
    assert.equal(plan({}, { active: false }), null)
  })
})

describe('並べ替えと位置の答え', () => {
  const here = { lat: 35, lng: 139 }
  it('別の並びを選ぶと番号が増える(押した所に残した店を落とす)。同じ並びなら何も替わらない', () => {
    assert.deepEqual(chooseSort(INITIAL_SORT, 'area'), { ...INITIAL_SORT, sort: 'area', epoch: 1 })
    assert.equal(chooseSort(INITIAL_SORT, 'newest'), INITIAL_SORT)
  })
  it('近い順は、位置が取れるまで番号を増やさない', () => {
    const waiting = startNear({ ...INITIAL_SORT, denied: true })
    assert.deepEqual(waiting, { sort: 'near', here: null, epoch: 0, denied: false })
    assert.deepEqual(applyNear(waiting, { kind: 'here', here }), { sort: 'near', here, epoch: 1, denied: false })
  })
  it('取れない時は前の並びへ戻り、番号は増えない。帯は拒まれた時だけ', () => {
    const waiting = startNear({ ...INITIAL_SORT, sort: 'oldest' })
    assert.deepEqual(applyNear(waiting, { kind: 'denied', back: 'oldest' }), { sort: 'oldest', here: null, epoch: 0, denied: true })
    assert.deepEqual(applyNear(waiting, { kind: 'failed', back: 'oldest' }), { sort: 'oldest', here: null, epoch: 0, denied: false })
  })
  it('待つ間に次の要求か別の並びが来たら、前の答えは古い', () => {
    const gate = createRequestGate()
    const first = gate.start()
    assert.equal(gate.isCurrent(first), true)
    const second = gate.start()
    assert.deepEqual([gate.isCurrent(first), gate.isCurrent(second)], [false, true])
    gate.cancel()
    assert.equal(gate.isCurrent(second), false)
  })
})

describe('頁とジャンル', () => {
  it('「すべて」の頁の鍵', () => {
    assert.deepEqual([pageKeyOf(null), pageKeyOf('x')], ['all', 'x'])
  })
  it('行のジャンルを押すとそれだけ。もうそれだけなら外す', () => {
    assert.deepEqual(onlyGenre([], '鮨'), ['鮨'])
    assert.deepEqual(onlyGenre(['鮨'], '鮨'), [])
    assert.deepEqual(onlyGenre(['鮨', '麺'], '鮨'), ['鮨'])
  })
  it('選ぶ一覧は、押すたびに足す・外す', () => {
    assert.deepEqual(toggleGenre(['鮨'], '麺'), ['鮨', '麺'])
    assert.deepEqual(toggleGenre(['鮨', '麺'], '鮨'), ['麺'])
  })
})
