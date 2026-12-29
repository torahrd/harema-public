// 取り込みの画面の表(V-1〜V-4)。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { importPlacesInputSchema } from '@harema/shared/validations'
import {
  endLines,
  endSections,
  importedCount,
  importLimit,
  leavesWhenClosed,
  pickBlocks,
  sharedListIsFull,
  startWindows,
  toImportInput,
} from '../../place-import/view.ts'

const UNTIL = '2026-12-25T08:00:00+00:00'
const id = (n) => `ChIJ${String(n).padStart(23, '0')}`
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (n, extra = {}) => ({ placeId: id(n), name: `店${n}`, memo: '', memoCut: false, ...extra })
const LIST = { kind: 'list', id: uuid(1) }
const SHARED = { kind: 'shared', id: uuid(2) }
const NEW_LIST = { kind: 'new_list', name: '旅', icon: null, color: null, knownIds: [] }
const NEW_SHARED = { kind: 'new_shared', name: '忘年会', days: 7, knownIds: [] }
const ok = (kind, added, full = 0) => ({ state: 'ok', kind, id: uuid(3), name: '旅', added, full })
const state = ({ userDayLeft = 15, allDayLeft = 15, userTotalLeft = 100, allTotalLeft = 100 } = {}) => ({
  open: true,
  userDayLeft,
  allDayLeft,
  userTotalLeft,
  allTotalLeft,
  dayLeft: Math.min(userDayLeft, allDayLeft),
  totalLeft: Math.min(userTotalLeft, allTotalLeft),
  resetsAt: UNTIL,
})
/** 結果の語の並びから、終わった取り込みを作る(店 1 から順)。 */
const done = (outcomes, { target = null, answer = null, reason = null, rows } = {}) => ({
  rows: rows ?? outcomes.map((_, index) => row(index + 1)),
  target,
  result: { outcomes, reason, target: answer },
})

describe('V-1 上限の理由', () => {
  it('4 つの残りのうち一番小さい物。本人の 1 日には使った件数、合計は 1 人と全員を分けない', () => {
    assert.deepEqual(importLimit(state({ userDayLeft: 5 })), { limit: 'user_day', left: 5, used: 10 })
    assert.deepEqual(importLimit(state({ allDayLeft: 5 })), { limit: 'all_day', left: 5 })
    assert.deepEqual(importLimit(state({ userTotalLeft: 3 })), { limit: 'total', left: 3 })
    assert.deepEqual(importLimit(state({ allTotalLeft: 3 })), { limit: 'total', left: 3 })
  })
  it('同じ数なら、合計 → 自分の 1 日 → 全員', () => {
    assert.equal(importLimit(state({ userDayLeft: 5, allDayLeft: 5, allTotalLeft: 5 })).limit, 'total')
    assert.equal(importLimit(state({ allDayLeft: 5, allTotalLeft: 5 })).limit, 'total')
    assert.deepEqual(importLimit(state()), { limit: 'user_day', left: 15, used: 0 })
    assert.equal(importLimit(state({ userDayLeft: 0, allDayLeft: 0, userTotalLeft: 0 })).limit, 'total')
  })
})

describe('V-2 「次へ」を押せない時', () => {
  it('選べる数ちょうどなら押せる', () => {
    assert.deepEqual(pickBlocks(15, state()), [])
    assert.deepEqual(pickBlocks(5, state({ userDayLeft: 5 })), [])
    assert.deepEqual(pickBlocks(1, state()), [])
  })
  it('選んだ数が、選べる数を超えたら押せない(今日の残り・全員の残り・合計の残りのどれでも)', () => {
    for (const left of [{ userDayLeft: 5 }, { allDayLeft: 5 }, { userTotalLeft: 5 }, { allTotalLeft: 5 }]) {
      assert.deepEqual(pickBlocks(6, state(left)), [{ block: 'over' }])
    }
  })
  it('0 件・今日の残り 0(戻る時刻つき)・合計の残り 0', () => {
    assert.deepEqual(pickBlocks(0, state()), [{ block: 'empty' }])
    assert.deepEqual(pickBlocks(0, state({ allDayLeft: 0 })), [{ block: 'empty' }, { block: 'day', resetsAt: UNTIL }])
    assert.deepEqual(pickBlocks(0, state({ userTotalLeft: 0 })), [{ block: 'empty' }, { block: 'total' }])
    assert.deepEqual(pickBlocks(1, state({ userDayLeft: 0, allTotalLeft: 0 })), [
      { block: 'day', resetsAt: UNTIL },
      { block: 'total' },
      { block: 'over' },
    ])
  })
})

describe('V-2 追加先と、始める前', () => {
  it('一時リスト: 今の件数 + 選んだ数が 20 ちょうどは入り、21 は入らない。新しい物は 15 件でも入る', () => {
    assert.equal(sharedListIsFull(5, 15), false)
    assert.equal(sharedListIsFull(6, 15), true)
    assert.equal(sharedListIsFull(20, 1), true)
    assert.equal(sharedListIsFull(0, 15), false)
  })
  it('窓: 一時リストは、お知らせが先(新しい物も今ある物も)。「共有の前に」は新しい一時リストだけ', () => {
    const due = { noticeDue: true, agreed: false }
    assert.deepEqual(startWindows(NEW_SHARED, due), ['notice', 'share_consent'])
    assert.deepEqual(startWindows(SHARED, due), ['notice'])
    for (const settled of [{ noticeDue: true, agreed: true }, { noticeDue: false, agreed: false }]) {
      assert.deepEqual(startWindows(NEW_SHARED, settled), ['share_consent'])
      assert.deepEqual(startWindows(SHARED, settled), [])
    }
    for (const target of [null, LIST, NEW_LIST]) assert.deepEqual(startWindows(target, due), [])
  })
  it('送る形: 店名を入れず、メモは一時リストの時だけ全部 null。サーバの形に合う', () => {
    const rows = [row(1, { memo: 'メモ' }), row(2)]
    for (const target of [null, LIST, NEW_LIST, SHARED, NEW_SHARED]) {
      const memo = target === SHARED || target === NEW_SHARED ? null : 'メモ'
      const input = toImportInput(rows, target)
      assert.deepEqual(input, {
        places: [{ googlePlaceId: id(1), memo }, { googlePlaceId: id(2), memo: null }],
        target,
      })
      assert.equal(importPlacesInputSchema.safeParse(input).success, true)
    }
  })
})

describe('V-3 取り込んだ数と、結果の行', () => {
  it('追加しない: 保存した数・保存済み・メモを切った数。0 件の行は出さない', () => {
    assert.deepEqual(endLines(done(['failed'])), [])
    const mixed = done(['saved', 'saved', 'already', 'failed'], {
      rows: [row(1, { memoCut: true }), row(2), row(3, { memoCut: true }), row(4, { memoCut: true })],
    })
    assert.equal(importedCount(mixed), 2)
    assert.deepEqual(endLines(mixed), [
      { line: 'saved', count: 2 },
      { line: 'already', count: 1 },
      { line: 'memo_cut', count: 1 },
    ])
  })
  it('リスト: 追加した数は、保存済みの店も入る。{n} は保存した数', () => {
    const list = done(['saved', 'already'], { target: LIST, answer: ok('list', 2) })
    assert.equal(importedCount(list), 1)
    assert.deepEqual(endLines(list), [
      { line: 'saved', count: 1 },
      { line: 'already', count: 1 },
      { line: 'added', kind: 'list', count: 2 },
    ])
  })
  it('一時リスト: {n} は added の数。保存した数・保存済み・メモを切った数は出さない', () => {
    const shared = done(['added', 'added', 'not_added', 'not_food'], {
      target: SHARED,
      answer: ok('shared', 2, 1),
      rows: [row(1, { memoCut: true }), row(2), row(3), row(4)],
    })
    assert.equal(importedCount(shared), 2)
    assert.deepEqual(endLines(shared), [
      { line: 'added', kind: 'shared', count: 2 },
      { line: 'full', kind: 'shared', count: 1 },
    ])
  })
  it('リストの gone・limit: 店は保存した。入れられなかった数は、保存した店と保存済みの店', () => {
    for (const [line, target] of [['gone', LIST], ['limit', NEW_LIST]]) {
      assert.deepEqual(endLines(done(['saved', 'already', 'failed'], { target, answer: { state: line } })), [
        { line: 'saved', count: 1 },
        { line: 'already', count: 1 },
        { line, kind: 'list', count: 2 },
      ])
    }
  })
  it('一時リストに 1 店も入らなかった時の理由 3 つ: gone・limit は not_added の数、full は返りの数', () => {
    const outcomes = ['not_added', 'not_added', 'not_found']
    for (const [target, answer, line, count] of [
      [SHARED, { state: 'gone' }, 'gone', 2],
      [NEW_SHARED, { state: 'limit' }, 'limit', 2],
      [SHARED, ok('shared', 0, 2), 'full', 2],
    ]) {
      const none = done(outcomes, { target, answer })
      assert.equal(importedCount(none), 0)
      assert.deepEqual(endLines(none), [{ line, kind: 'shared', count }])
    }
  })
  it('追加先の答えが null: 新しい物なら「作っていない」の行。今ある物なら出さない', () => {
    assert.deepEqual(endLines(done(['not_food'], { target: NEW_LIST })), [{ line: 'not_made', kind: 'list' }])
    assert.deepEqual(endLines(done(['not_food'], { target: NEW_SHARED })), [{ line: 'not_made', kind: 'shared' }])
    for (const target of [LIST, SHARED]) assert.deepEqual(endLines(done(['not_food'], { target })), [])
  })
  it('今あるリストへの書込が失敗した時(答えが null): 選んだ店のうち、保存済みだった店の数。一時リストは出さない', () => {
    assert.deepEqual(endLines(done(['failed', 'already', 'already'], { target: LIST })), [
      { line: 'already', count: 2 },
      { line: 'not_added', kind: 'list', count: 2 },
    ])
    assert.deepEqual(endLines(done(['failed', 'failed'], { target: LIST })), [])
    assert.deepEqual(endLines(done(['failed', 'failed'], { target: SHARED })), [])
    // 追加しない・新しいリスト・答えが在る時は出さない
    for (const options of [{}, { target: NEW_LIST }, { target: LIST, answer: ok('list', 1) }, { target: LIST, answer: { state: 'gone' } }]) {
      assert.equal(endLines(done(['already'], options)).some(({ line }) => line === 'not_added'), false)
    }
  })
})

describe('V-3 取り込めなかった店の段(名前つき)', () => {
  it('理由ごとに分け、店の名前が選んだ順に出る。0 件の段は出さない', () => {
    assert.deepEqual(endSections(done(['saved', 'already']), []), [])
    const all = done(['not_food', 'saved', 'not_found', 'failed', 'limit', 'quota', 'limit'], { reason: 'all_day' })
    assert.deepEqual(endSections(all, ['番号なし']), [
      { section: 'not_food', names: ['店1'] },
      { section: 'not_found', names: ['店3'] },
      { section: 'failed', names: ['店4'] },
      { section: 'limit', reason: 'all_day', names: ['店5', '店7'] },
      { section: 'quota', names: ['店6'] },
      { section: 'unresolved', names: ['番号なし'] },
    ])
  })
  it('一時リストの 20 店を超えた店は、名前を出す。gone・limit の時は出さない(数の行で出す)', () => {
    const outcomes = ['added', 'not_added']
    assert.deepEqual(endSections(done(outcomes, { target: SHARED, answer: ok('shared', 1, 1) }), []), [
      { section: 'shared_full', names: ['店2'] },
    ])
    for (const answer of [{ state: 'gone' }, { state: 'limit' }]) {
      assert.deepEqual(endSections(done(['not_added', 'not_added'], { target: SHARED, answer }), []), [])
    }
  })
})

describe('V-4 門が閉じている時', () => {
  it('移るのは、選ぶ前・店・追加先の段だけ。始めた後の段では移らない', () => {
    const steps = ['start', 'pick', 'target', 'running', 'lost', 'ended']
    assert.deepEqual(steps.filter((step) => leavesWhenClosed(false, step)), ['start', 'pick', 'target'])
    assert.deepEqual(steps.filter((step) => leavesWhenClosed(true, step)), [])
  })
})
