// 店の画面の純粋な計算(memo/shop/shop-text.ts)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dropLineBreaks, isLeaveEnter, limitEdit, orderShopLists, shareContent } from '../shop-text.ts'

const count = (text) => [...text].length

describe('字数の上限', () => {
  it('上限までは、そのまま', () => {
    assert.deepEqual(limitEdit('あ', 'あい', 2, 2), { text: 'あい', caret: 2 })
  })
  it('末尾に書き足した分だけを落とす', () => {
    assert.deepEqual(limitEdit('あい', 'あいうえ', 4, 3), { text: 'あいう', caret: 3 })
  })
  it('絵文字を割らない(コードポイントで数える)', () => {
    const { text, caret } = limitEdit('', '🍜🍣🍺', 6, 2)
    assert.equal(text, '🍜🍣')
    assert.equal(count(text), 2)
    assert.equal(caret, 4)
    assert.ok(text.isWellFormed())
  })
  it('上限の字の途中に書き足しても、前から在る末尾の字は消えない', () => {
    assert.deepEqual(limitEdit('あいう', 'あxいう', 2, 3), { text: 'あいう', caret: 1 })
    assert.deepEqual(limitEdit('🍜いう', '🍜🍣いう', 4, 3), { text: '🍜いう', caret: 2 })
  })
  it('隣と同じ字を書き足した時も、上限で止まり、カーソルが進まない', () => {
    assert.deepEqual(limitEdit('ああ', 'あああ', 2, 2), { text: 'ああ', caret: 1 })
  })
  it('途中に長い字を貼ると、入る分だけが入る', () => {
    assert.deepEqual(limitEdit('あう', 'あいいいいう', 5, 4), { text: 'あいいう', caret: 3 })
  })
  it('全部を選んで、上限を越える字を貼ると、頭から上限まで', () => {
    assert.deepEqual(limitEdit('あいう', 'かきくけこ', 5, 3), { text: 'かきく', caret: 3 })
  })
  it('前から上限を越えていても、上限までにする', () => {
    assert.equal(limitEdit('あいうえお', 'あいうえおか', 6, 3).text, 'あいう')
    assert.equal(count(limitEdit('あいうえお', 'xあいうえお', 1, 3).text), 3)
  })
})

describe('改行を除く', () => {
  it('貼り付けた改行を全部除き、カーソルも合わせる', () => {
    assert.deepEqual(dropLineBreaks('甲\r\n乙\n丙', 5), { text: '甲乙丙', caret: 2 })
    assert.deepEqual(dropLineBreaks('甲\u2028乙\u2029', 4), { text: '甲乙', caret: 2 })
  })
})

describe('欄を離れる Enter', () => {
  it('ふだんの Enter で離れる', () => {
    assert.equal(isLeaveEnter({ key: 'Enter', keyCode: 13, isComposing: false }), true)
  })
  it('変換を確定する Enter では離れない(変換の途中・Safari の 229)', () => {
    assert.equal(isLeaveEnter({ key: 'Enter', keyCode: 13, isComposing: true }), false)
    assert.equal(isLeaveEnter({ key: 'Enter', keyCode: 229, isComposing: false }), false)
  })
  it('ほかの鍵では離れない', () => {
    assert.equal(isLeaveEnter({ key: 'a', keyCode: 65, isComposing: false }), false)
  })
})

describe('リストの並び', () => {
  const list = (id, day) => ({ id, created_at: `2026-12-0${day}T00:00:00Z` })
  const lists = [list('c', 3), list('a', 1), list('b', 2)]
  const ids = (listIds) => orderShopLists(lists, listIds).map((item) => `${item.list.id}${item.selected ? '*' : ''}`)
  it('選んだリストが左、残りが右。どちらも作った順', () => {
    assert.deepEqual(ids([]), ['a', 'b', 'c'])
    assert.deepEqual(ids(['c']), ['c*', 'a', 'b'])
    assert.deepEqual(ids(['c', 'b']), ['b*', 'c*', 'a'])
  })
})

describe('シェア', () => {
  it('渡すのは店の名前と URL の 2 項目だけ', () => {
    const shop = { name: '見本の店', url: 'https://www.google.com/maps/x', memo: '友人のメモ', status: 'no_thanks' }
    assert.deepEqual(shareContent(shop), { text: '見本の店', url: 'https://www.google.com/maps/x' })
  })
})
