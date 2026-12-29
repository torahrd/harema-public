// 取り込む店の選び(K-1〜K-3)。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canToggleList,
  canTogglePlace,
  dropImported,
  initialPick,
  initialTargetName,
  listMark,
  mergeSelections,
  pickMax,
  toggleList,
  togglePlace,
} from '../../place-import/pick.ts'

const id = (n) => `ChIJ${String(n).padStart(23, '0')}`
const shop = (n, memo = '', name = `店${n}`) => ({ placeId: id(n), name, memo })
const list = (name, places, extra = {}) => ({ name, places, unresolved: [], memoCut: 0, ...extra })
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const listOf = (from, to) => list('A', range(from, to).map((n) => shop(n)))
const numbers = (picked) => [...picked].map((placeId) => Number(placeId.slice(4))).sort((a, b) => a - b)
const pickedOf = (...ns) => new Set(ns.map(id))
const context = ({ saved = [], shared = [], max = 15 } = {}) => ({ saved: pickedOf(...saved), shared: pickedOf(...shared), max })
const NONE = new Set()

describe('K-1 選べる数', () => {
  it('今日の残りと合計の残りの、小さい方。0 より下にならない', () => {
    assert.equal(pickMax({ dayLeft: 15, totalLeft: 100 }), 15)
    assert.equal(pickMax({ dayLeft: 15, totalLeft: 3 }), 3)
    assert.equal(pickMax({ dayLeft: 0, totalLeft: 3 }), 0)
    assert.equal(pickMax({ dayLeft: -1, totalLeft: 3 }), 0)
  })
  it('達したら足せない。外すと、また足せる', () => {
    const at2 = context({ max: 2 })
    const full = togglePlace(id(2), togglePlace(id(1), initialPick(), at2), at2)
    assert.equal(canTogglePlace(id(3), full, at2), false)
    assert.equal(togglePlace(id(3), full, at2), full)
    assert.equal(canTogglePlace(id(1), full, at2), true)
    assert.deepEqual(numbers(togglePlace(id(3), togglePlace(id(1), full, at2), at2)), [2, 3])
  })
  it('保存済みの店は選べない。一時リストに在る店は選べて、1 件と数える。両方に在れば選べない', () => {
    const c = context({ saved: [1, 3], shared: [2, 3], max: 1 })
    assert.equal(canTogglePlace(id(1), NONE, c), false)
    assert.equal(togglePlace(id(1), NONE, c), NONE)
    assert.equal(canTogglePlace(id(3), NONE, c), false)
    const picked = togglePlace(id(2), NONE, c)
    assert.deepEqual(numbers(picked), [2])
    assert.equal(canTogglePlace(id(4), picked, c), false)
  })
})

describe('K-1 リストの「すべて」', () => {
  const press = (target, picked, c) => toggleList(target, picked, c)
  it('選べる数まで選んで止まり、もう一度で外れる。印は「一部」', () => {
    const big = listOf(1, 36)
    const once = press(big, NONE, context())
    assert.deepEqual(numbers(once), range(1, 15))
    assert.equal(listMark(big, once, NONE), 'some')
    assert.deepEqual(numbers(press(big, once, context())), [])
  })
  it('全部が入るなら「全部」になり、もう一度で外れる。ほかのリストの選びは残る', () => {
    const small = listOf(1, 3)
    const once = press(small, pickedOf(2, 9), context())
    assert.deepEqual(numbers(once), [1, 2, 3, 9])
    assert.equal(listMark(small, once, NONE), 'all')
    assert.deepEqual(numbers(press(small, once, context())), [9])
  })
  it('残りの枠は、ほかのリストで選んだ分を引く', () => {
    const others = pickedOf(...range(101, 111))
    assert.deepEqual(numbers(press(listOf(1, 36), others, context())).slice(0, 4), [1, 2, 3, 4])
    assert.equal(press(listOf(1, 36), others, context()).size, 15)
  })
  it('頭の 15 件のうち 3 件だけ保存済み: 最後の保存済みの次から始まる', () => {
    assert.deepEqual(numbers(press(listOf(1, 36), NONE, context({ saved: [2, 5, 14] }))), range(15, 29))
  })
  it('下が足りなければ頭へ戻る。保存済みは飛ばす', () => {
    assert.deepEqual(numbers(press(listOf(1, 20), NONE, context({ saved: [2, 14] }))), [1, 3, 4, 5, 6, 7, 8, 9, 10, ...range(15, 20)])
  })
  it('頭の 15 件が全部一時リストの店だけなら、16 件目から始まる', () => {
    assert.deepEqual(numbers(press(listOf(1, 36), NONE, context({ shared: range(1, 15) }))), range(16, 30))
  })
  it('始まる所は、保存済みと一時リストの、下の方の次', () => {
    assert.deepEqual(numbers(press(listOf(1, 10), NONE, context({ saved: [6], shared: [3], max: 2 }))), [7, 8])
    assert.deepEqual(numbers(press(listOf(1, 10), NONE, context({ saved: [3], shared: [6], max: 2 }))), [7, 8])
  })
  it('一時リストの店を飛ばした間は「一部」。手で選ぶと「全部」になり、「すべて」で一緒に外れる', () => {
    const target = listOf(1, 3)
    const c = context({ shared: [2] })
    const once = press(target, NONE, c)
    assert.deepEqual([numbers(once), listMark(target, once, NONE)], [[1, 3], 'some'])
    const withShared = togglePlace(id(2), once, c)
    assert.equal(listMark(target, withShared, NONE), 'all')
    assert.deepEqual(numbers(press(target, withShared, c)), [])
  })
  it('保存済みの店は、印の分母に入らない', () => {
    const target = listOf(1, 3)
    const c = context({ saved: [1] })
    assert.equal(listMark(target, press(target, NONE, c), c.saved), 'all')
    assert.equal(listMark(target, NONE, c.saved), 'none')
  })
  it('足せる店も選んだ店も 0 件(一時リストの店だけ・保存済みの店だけ・空)なら押せない。一時リストの店は 1 件ずつ選べる', () => {
    const target = listOf(1, 3)
    for (const c of [context({ shared: [1, 2, 3] }), context({ saved: [1, 2, 3] }), context({ saved: [1, 2], shared: [3] })]) {
      assert.equal(canToggleList(target, NONE, c), false)
      assert.equal(press(target, NONE, c), NONE)
    }
    assert.equal(canToggleList(list('空', [], { unresolved: ['番号なし'] }), NONE, context()), false)
    const c = context({ shared: [1, 2, 3] })
    const one = togglePlace(id(2), NONE, c)
    assert.deepEqual(numbers(one), [2])
    assert.equal(canToggleList(target, one, c), true)
    assert.deepEqual(numbers(press(target, one, c)), [])
  })
  it('上限に達した時: 1 件も選んでいないリストは押せず、選んだ店の在るリストは外せる(選べる数を超えていても)', () => {
    for (const max of [15, 5]) {
      const full = pickedOf(...range(1, 15))
      assert.equal(canToggleList(listOf(20, 30), full, context({ max })), false)
      assert.equal(press(listOf(20, 30), full, context({ max })), full)
      assert.deepEqual(numbers(press(listOf(1, 36), full, context({ max }))), [])
    }
  })
})

describe('K-1 頁を取り直した後の選び', () => {
  it('保存済みか一時リストの店が増えたら、その店だけ外れる', () => {
    const picked = pickedOf(1, 2, 3, 4)
    assert.deepEqual(numbers(dropImported(picked, context(), context({ saved: [2] }))), [1, 3, 4])
    assert.deepEqual(numbers(dropImported(picked, context(), context({ shared: [3, 4] }))), [1, 2])
    assert.deepEqual(numbers(dropImported(picked, context(), context())), [1, 2, 3, 4])
  })
  it('前から一時リストに在り、手で選んだ店は残る。それが保存済みになったら外れる', () => {
    const before = context({ shared: [1, 2] })
    assert.deepEqual(numbers(dropImported(pickedOf(1, 2, 3), before, context({ shared: [1, 2, 3], saved: [2] }))), [1])
  })
})

describe('K-2 同じ店は、どのリストでも 1 つのチェック', () => {
  const lists = [
    list('A', [shop(1, '', ''), shop(2, '上のメモ')], { unresolved: ['番号なし一'] }),
    list('B', [shop(2, '下のメモ'), shop(1, 'あとのメモ', '店1'), shop(3)], { unresolved: ['番号なし二'] }),
  ]
  const marks = (picked) => lists.map((l) => listMark(l, picked, NONE))
  it('初めの選びは、いつも 0 件', () => {
    assert.equal(initialPick().size, 0)
  })
  it('片方で押すと、もう片方の印も変わる。1 件と数える', () => {
    const one = togglePlace(id(1), initialPick(), context())
    assert.equal(one.size, 1)
    assert.deepEqual(marks(one), ['some', 'some'])
    const all = toggleList(lists[1], initialPick(), context())
    assert.equal(all.size, 3)
    assert.deepEqual(marks(all), ['all', 'all'])
    assert.deepEqual(marks(togglePlace(id(2), all, context())), ['some', 'some'])
  })
  it('1 行ずつにする。名前とメモは空でない最初の物で、数は重なりを除く。状態は持たない', () => {
    const { rows, overlaps } = mergeSelections(lists, pickedOf(1, 2, 3))
    assert.deepEqual(rows, [
      { placeId: id(1), name: '店1', memo: 'あとのメモ', memoCut: false },
      { placeId: id(2), name: '店2', memo: '上のメモ', memoCut: false },
      { placeId: id(3), name: '店3', memo: '', memoCut: false },
    ])
    assert.equal(overlaps, true)
  })
  it('メモを 500 字で切った店に印が付く', () => {
    const cut = [list('A', [shop(1, 'あ'.repeat(500)), shop(2, '短い')], { memoCut: 1 })]
    assert.deepEqual(mergeSelections(cut, pickedOf(1, 2)).rows.map((row) => row.memoCut), [true, false])
  })
  it('選んでいない店は入らない。重なりは、選んだ店が 2 つ以上のリストに在る時だけ', () => {
    const { rows, overlaps } = mergeSelections(lists, pickedOf(3))
    assert.deepEqual([rows.length, overlaps], [1, false])
    assert.equal(mergeSelections(lists, pickedOf(2)).overlaps, true)
  })
  it('番号の無い行の名前は、1 店でも選んだリストの分だけ', () => {
    assert.deepEqual(mergeSelections(lists, pickedOf(3)).unresolved, ['番号なし二'])
    assert.deepEqual(mergeSelections(lists, pickedOf(1)).unresolved, ['番号なし一', '番号なし二'])
    assert.deepEqual(mergeSelections(lists, pickedOf()).unresolved, [])
  })
  it('名前の初めの値: 選んだ店が在るリストが 1 つだけならその名前(16 字は 15 字に切る)。2 つ以上・0 件なら空', () => {
    assert.equal(initialTargetName(lists, pickedOf(3)), 'B')
    assert.equal(initialTargetName(lists, pickedOf(1)), '')
    assert.equal(initialTargetName(lists, pickedOf()), '')
    const long = [list('🍣'.repeat(16), [shop(1)])]
    assert.equal(initialTargetName(long, pickedOf(1)), '🍣'.repeat(15))
  })
})

describe('K-3 行にする所では、件数を切らない', () => {
  it('501 件を切らずに返す', () => {
    assert.equal(mergeSelections([listOf(1, 501)], pickedOf(...range(1, 501))).rows.length, 501)
  })
})
