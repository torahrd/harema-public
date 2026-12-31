// W-11: 一時リストを作った人の操作の核(owner-core.ts): 期限・メモ・票の数と投票者・店を入れる・外す。
// 順(Zod → getUser → open → resolvePlace(保存していない店だけ)→ openDb → DB)・日数の範囲・P0002 と 0 行 → gone・メモの文字の除き・入れる時の位置の振り方・20 件の上限。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワークは使わない)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  runAddSharedListPlaces,
  runReadSavedPlaceMemos,
  runReadSharedListVoteCounts,
  runRemoveSharedListPlace,
  runSetSharedListExpiry,
  runUpdateSharedListMemo,
} from '../owner-core.ts'

const SL = 'c0000000-0000-4000-8000-000000000009'
const sp = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const GP1 = 'ChIJ_unsaved_place_1'
const GP2 = 'ChIJ_unsaved_place_2'
const GP3 = 'ChIJ_unsaved_place_3'

// resolve: googlePlaceId → 結果の表(無い鍵は places.id を返す)。呼ばれた googlePlaceId を calls.resolve に残す。
function makeEnv({ user = { id: 'user-from-token' }, open = true, over = {}, resolve = {} } = {}) {
  const calls = { getUser: 0, open: 0, openDb: 0, resolve: [], db: [], order: [] }
  const rec = (name, result) => async (arg) => {
    calls.db.push([name, arg])
    calls.order.push(name)
    return typeof result === 'function' ? result(arg) : result
  }
  const deps = {
    setExpiry: rec('setExpiry', { ok: true, expiresAt: '2027-01-08T11:00:00+00:00' }),
    updateMemo: rec('updateMemo', { ok: true, found: true }),
    voteCounts: rec('voteCounts', { ok: true, counts: [{ position: 0, votes: 2, voters: ['たなか', 'Yuki'] }, { position: 1, votes: 0, voters: [] }] }),
    readPlaces: rec('readPlaces', { ok: true, found: true, places: [] }),
    // 保存した店の places.id は、店の id から作った値(読めた店だけ返る)
    readSavedPlaceRefs: rec('readSavedPlaceRefs', ({ savedPlaceIds }) => ({
      ok: true,
      refs: savedPlaceIds.map((id) => ({ savedPlaceId: id, placeId: `place-of-${id}`, shopId: null })),
    })),
    insertPlaces: rec('insertPlaces', ({ rows }) => ({ ok: true, added: rows.length })),
    readSavedMemos: rec('readSavedMemos', { ok: true, memos: [{ savedPlaceId: 'd0000000-0000-4000-8000-000000000001', memo: '個室あり' }] }),
    deletePlace: rec('deletePlace', { ok: true, found: true }),
    ...Object.fromEntries(Object.entries(over).map(([k, v]) => [k, rec(k, v)])),
  }
  const env = {
    getUser: async () => {
      calls.getUser += 1
      calls.order.push('getUser')
      return user
    },
    sharedListsOpen: async () => {
      calls.open += 1
      calls.order.push('open')
      return open
    },
    resolvePlace: async (googlePlaceId) => {
      calls.resolve.push(googlePlaceId)
      calls.order.push('resolve')
      return resolve[googlePlaceId] ?? { ok: true, placeId: `place-of-${googlePlaceId}` }
    },
    openDb: async () => {
      calls.openDb += 1
      calls.order.push('openDb')
      return deps
    },
  }
  return { env, calls }
}

const TWO_PLACES = {
  ok: true,
  found: true,
  places: [
    { position: 0, savedPlaceId: sp(1), placeId: `place-of-${sp(1)}`, shopId: null },
    { position: 3, savedPlaceId: sp(2), placeId: `place-of-${sp(2)}`, shopId: null },
  ],
}

/** どの操作も同じ入口(順・未ログイン・門)を通る。 */
const OPERATIONS = [
  ['期限', runSetSharedListExpiry, { sharedListId: SL, days: 30 }, 'setExpiry'],
  ['メモ', runUpdateSharedListMemo, { sharedListId: SL, position: 0, memo: '個室' }, 'updateMemo'],
  ['票の数', runReadSharedListVoteCounts, { sharedListId: SL }, 'voteCounts'],
  ['入れる', runAddSharedListPlaces, { sharedListId: SL, items: [{ kind: 'saved', savedPlaceId: sp(1) }] }, 'readPlaces'],
  // 外すは、今の店が 2 件以上ある時だけ消す(1 件なら last_place)ので、先に店を読む。
  ['外す', runRemoveSharedListPlace, { sharedListId: SL, position: 0 }, 'readPlaces', { readPlaces: TWO_PLACES }],
]

describe('W-11 共通の入口(Zod → getUser → open → openDb → DB)', () => {
  for (const [label, run, input, firstDb, over] of OPERATIONS) {
    it(`${label}: 順は getUser → open → openDb → DB・RPC やクエリの引数に利用者の ID が入らない`, async () => {
      const { env, calls } = makeEnv({ over })
      const result = await run({ ...input, userId: 'x' }, env)
      assert.equal(result.ok, true)
      assert.deepEqual(calls.order.slice(0, 4), ['getUser', 'open', 'openDb', firstDb])
      assert.ok(!JSON.stringify(calls.db).includes('user-from-token'))
      assert.ok(!JSON.stringify(calls.db).includes('"userId"'))
    })

    it(`${label}: 未ログインは unauthenticated で open にも DB にも触れない`, async () => {
      const { env, calls } = makeEnv({ user: null })
      assert.deepEqual(await run(input, env), { ok: false, reason: 'unauthenticated' })
      assert.equal(calls.open, 0)
      assert.equal(calls.openDb, 0)
    })

    it(`${label}: 門が閉じていれば DB の依存を作らず failed`, async () => {
      const { env, calls } = makeEnv({ open: false })
      assert.deepEqual(await run(input, env), { ok: false, reason: 'failed' })
      assert.equal(calls.openDb, 0)
    })

    it(`${label}: 入力の形が違えば invalid_input で getUser にも触れない`, async () => {
      for (const bad of [null, {}, { ...input, sharedListId: 'not-uuid' }]) {
        const { env, calls } = makeEnv()
        assert.deepEqual(await run(bad, env), { ok: false, reason: 'invalid_input' })
        assert.equal(calls.getUser, 0)
      }
    })
  }
})

describe('W-11 期限', () => {
  it('日数は 1〜90 の整数だけ(0・91・小数・文字は DB に触れず invalid_input)', async () => {
    for (const days of [0, 91, -1, 1.5, '30', null]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runSetSharedListExpiry({ sharedListId: SL, days }, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
    }
    for (const days of [1, 90]) {
      assert.equal((await runSetSharedListExpiry({ sharedListId: SL, days }, makeEnv().env)).ok, true)
    }
  })

  it('日数だけを送る(呼ぶ側の時刻・期限は送らない)。結果は DB が数えた期限', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runSetSharedListExpiry({ sharedListId: SL, days: 45, expiresAt: '2099-01-01' }, env), {
      ok: true,
      expiresAt: '2027-01-08T11:00:00+00:00',
    })
    assert.deepEqual(calls.db, [['setExpiry', { sharedListId: SL, days: 45 }]])
  })

  it('P0002 は gone・ほかの SQLSTATE(22023 や null)は failed', async () => {
    for (const [code, reason] of [['P0002', 'gone'], ['22023', 'failed'], ['42501', 'failed'], [null, 'failed']]) {
      const { env } = makeEnv({ over: { setExpiry: { ok: false, code } } })
      assert.deepEqual(await runSetSharedListExpiry({ sharedListId: SL, days: 30 }, env), { ok: false, reason })
    }
  })
})

describe('W-11 メモ', () => {
  it('文字を除く: CR を LF に・前後の空白を除く・禁止文字(方向制御・ゼロ幅)を除く・空は null(消す)', async () => {
    const cases = [
      ['個室あり\r\n8 人', '個室あり\n8 人'],
      ['  駅から 2 分  ', '駅から 2 分'],
      ['a‮b​c', 'abc'],
      ['', null],
      ['   \n ', null],
      [null, null],
    ]
    for (const [memo, expected] of cases) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runUpdateSharedListMemo({ sharedListId: SL, position: 3, memo }, env), { ok: true })
      assert.deepEqual(calls.db, [['updateMemo', { sharedListId: SL, position: 3, memo: expected }]])
    }
  })

  it('501 字・位置 -1 と 20 は invalid_input(500 字と位置 0・19 は通る)', async () => {
    for (const input of [
      { sharedListId: SL, position: 0, memo: 'あ'.repeat(501) },
      { sharedListId: SL, position: -1, memo: 'x' },
      { sharedListId: SL, position: 20, memo: 'x' },
    ]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runUpdateSharedListMemo(input, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
    }
    for (const input of [
      { sharedListId: SL, position: 0, memo: 'あ'.repeat(500) },
      { sharedListId: SL, position: 19, memo: 'x' },
    ]) {
      assert.deepEqual(await runUpdateSharedListMemo(input, makeEnv().env), { ok: true })
    }
  })

  it('0 行(期限切れ・持ち主でない・無い位置)は gone・DB の失敗は failed', async () => {
    const none = makeEnv({ over: { updateMemo: { ok: true, found: false } } })
    assert.deepEqual(await runUpdateSharedListMemo({ sharedListId: SL, position: 0, memo: 'x' }, none.env), { ok: false, reason: 'gone' })
    const fail = makeEnv({ over: { updateMemo: { ok: false } } })
    assert.deepEqual(await runUpdateSharedListMemo({ sharedListId: SL, position: 0, memo: 'x' }, fail.env), { ok: false, reason: 'failed' })
  })
})

describe('W-11 票の数と投票者', () => {
  it('店ごとの数と投票者のニックネーム(投票した順・0 票は空の配列)をそのまま返す。0 行は空の配列(gone にしない)', async () => {
    assert.deepEqual(await runReadSharedListVoteCounts({ sharedListId: SL }, makeEnv().env), {
      ok: true,
      counts: [{ position: 0, votes: 2, voters: ['たなか', 'Yuki'] }, { position: 1, votes: 0, voters: [] }],
    })
    const empty = makeEnv({ over: { voteCounts: { ok: true, counts: [] } } })
    assert.deepEqual(await runReadSharedListVoteCounts({ sharedListId: SL }, empty.env), { ok: true, counts: [] })
  })

  it('DB の失敗は failed', async () => {
    const fail = makeEnv({ over: { voteCounts: { ok: false } } })
    assert.deepEqual(await runReadSharedListVoteCounts({ sharedListId: SL }, fail.env), { ok: false, reason: 'failed' })
  })
})

describe('W-11 店を入れる(位置の振り方・20 件まで)', () => {
  const placeOf = (n) => `place-of-${sp(n)}`
  const places = (...pairs) => pairs.map(([position, n]) => ({ position, savedPlaceId: sp(n), placeId: placeOf(n), shopId: null }))
  const saved = (...ns) => ns.map((n) => ({ kind: 'saved', savedPlaceId: sp(n) }))
  const insertedRows = (calls) => calls.db.filter(([name]) => name === 'insertPlaces').at(-1)[1].rows
  const row = (position, n) => ({ position, place: { saved_place_id: sp(n) } })

  it('空きの若い位置から、入れる順に割り当てる(穴も使う)', async () => {
    const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places([0, 1], [2, 2], [5, 3]) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(10, 11, 12) }, env), { ok: true, added: 3 })
    assert.deepEqual(calls.db.at(-1), ['insertPlaces', { sharedListId: SL, rows: [row(1, 10), row(3, 11), row(4, 12)] }])
  })

  it('空のリストには位置 0 から。DB の insert は 1 回', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1, 2) }, env), { ok: true, added: 2 })
    assert.deepEqual(calls.db.filter(([name]) => name === 'insertPlaces').length, 1)
    assert.deepEqual(insertedRows(calls).map((r) => r.position), [0, 1])
  })

  it('既に入っている店はそのまま(入れ直さない・数えない)。全部入っていれば DB に書かず added 0', async () => {
    const some = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places([0, 1]) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1, 2) }, some.env), { ok: true, added: 1 })
    assert.deepEqual(insertedRows(some.calls), [row(1, 2)])
    const all = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places([0, 1]) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, all.env), { ok: true, added: 0 })
    assert.ok(!all.calls.order.includes('insertPlaces'))
  })

  it('今ある数 + 新しく入る数が 20 を超えるなら、何も入れずに limit。ちょうど 20 は通る', async () => {
    const eighteen = Array.from({ length: 18 }, (_, i) => [i, i + 1])
    const over = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places(...eighteen) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(100, 101, 102) }, over.env), { ok: false, reason: 'limit' })
    assert.ok(!over.calls.order.includes('insertPlaces'))
    const exact = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places(...eighteen) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(100, 101) }, exact.env), { ok: true, added: 2 })
    assert.deepEqual(insertedRows(exact.calls).map((r) => r.position), [18, 19])
  })

  it('穴のある 20 件目: 位置 0〜19 の空きが 1 つだけでも、入れる 1 件は通る', async () => {
    const nineteen = Array.from({ length: 20 }, (_, i) => [i, i + 1]).filter(([p]) => p !== 7)
    const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: true, places: places(...nineteen) } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(200) }, env), { ok: true, added: 1 })
    assert.deepEqual(insertedRows(calls), [row(7, 200)])
  })

  it('入力: 0 件・21 件・重複・uuid でない・kind の無い物・古い形(savedPlaceIds)は DB に触れず invalid_input', async () => {
    const many = saved(...Array.from({ length: 21 }, (_, i) => i + 1))
    for (const items of [[], many, [...saved(1), ...saved(1)], [{ kind: 'saved', savedPlaceId: 'x' }], [{ savedPlaceId: sp(1) }], [{ kind: 'unsaved', googlePlaceId: '' }]]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items }, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
    }
    const old = makeEnv()
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, savedPlaceIds: [sp(1)] }, old.env), { ok: false, reason: 'invalid_input' })
    assert.equal(old.calls.getUser, 0)
  })

  it('期限切れ・持ち主でない・無い一時リストは gone で書かない。読みの失敗・insert の失敗(同時の位置の取り合いの 23505 を含む)は failed・42501 は consent_required', async () => {
    const gone = makeEnv({ over: { readPlaces: { ok: true, found: false, places: [] } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, gone.env), { ok: false, reason: 'gone' })
    assert.ok(!gone.calls.order.includes('insertPlaces'))
    const readFail = makeEnv({ over: { readPlaces: { ok: false } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, readFail.env), { ok: false, reason: 'failed' })
    for (const code of ['23505', null]) {
      const { env } = makeEnv({ over: { insertPlaces: { ok: false, code } } })
      assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, env), { ok: false, reason: 'failed' })
    }
    const denied = makeEnv({ over: { insertPlaces: { ok: false, code: '42501' } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: [{ kind: 'unsaved', googlePlaceId: GP1 }] }, denied.env), {
      ok: false,
      reason: 'consent_required',
    })
  })

  it('入れた店のメモは送らない(後から直す)', async () => {
    const { env, calls } = makeEnv()
    await runAddSharedListPlaces({ sharedListId: SL, items: [{ kind: 'saved', savedPlaceId: sp(1), memo: 'x' }], memo: 'x' }, env)
    assert.ok(!JSON.stringify(calls.db.at(-1)).includes('memo'))
  })

  it('保存した店の places.id は DB(readSavedPlaceRefs)から読み、読めない(他人の行・消えた行)なら書かずに failed', async () => {
    const { env, calls } = makeEnv({ over: { readSavedPlaceRefs: { ok: true, refs: [] } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, env), { ok: false, reason: 'failed' })
    assert.ok(!calls.order.includes('insertPlaces'))
    const readFail = makeEnv({ over: { readSavedPlaceRefs: { ok: false } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: saved(1) }, readFail.env), { ok: false, reason: 'failed' })
    assert.ok(!readFail.calls.order.includes('insertPlaces'))
  })
})

describe('T-W1b 保存していない店を足す(resolvePlace・重なりを placeId で除く)', () => {
  const placeOf = (n) => `place-of-${sp(n)}`
  const un = (...gps) => gps.map((googlePlaceId) => ({ kind: 'unsaved', googlePlaceId }))
  const insertedRows = (calls) => calls.db.filter(([name]) => name === 'insertPlaces').at(-1)[1].rows

  it('順は getUser → open → resolve(保存していない店だけ)→ openDb → readPlaces → insert。行は確かめた places.id だけ', async () => {
    const { env, calls } = makeEnv()
    const result = await runAddSharedListPlaces(
      { sharedListId: SL, items: [{ kind: 'saved', savedPlaceId: sp(1) }, ...un(GP1, GP2)] },
      env,
    )
    assert.deepEqual(result, { ok: true, added: 3 })
    assert.deepEqual(calls.resolve, [GP1, GP2], '保存した店には resolvePlace を呼ばない')
    assert.deepEqual(calls.order, ['getUser', 'open', 'resolve', 'resolve', 'openDb', 'readPlaces', 'readSavedPlaceRefs', 'insertPlaces'])
    assert.deepEqual(insertedRows(calls), [
      { position: 0, place: { saved_place_id: sp(1) } },
      { position: 1, place: { place_id: `place-of-${GP1}` } },
      { position: 2, place: { place_id: `place-of-${GP2}` } },
    ])
  })

  it('保存していない店だけなら readSavedPlaceRefs を呼ばない・saved_place_id は送らない', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1) }, env), { ok: true, added: 1 })
    assert.ok(!calls.order.includes('readSavedPlaceRefs'))
    assert.deepEqual(insertedRows(calls)[0].place, { place_id: `place-of-${GP1}` })
  })

  it('既にリストにある店(同じ placeId)は入れない: 保存していない店の行にも・保存した店から入れた行にも(placeId で照らす)', async () => {
    const listed = [
      { position: 0, savedPlaceId: null, placeId: `place-of-${GP1}`, shopId: null },
      { position: 1, savedPlaceId: sp(5), placeId: 'place-listed-saved', shopId: null },
    ]
    const { env, calls } = makeEnv({
      over: { readPlaces: { ok: true, found: true, places: listed } },
      resolve: { [GP2]: { ok: true, placeId: 'place-listed-saved' } },
    })
    // GP1 は保存していない店として既にある・GP2 は保存した店から入れた行と同じ places・GP3 だけが新しい
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1, GP2, GP3) }, env), { ok: true, added: 1 })
    assert.deepEqual(insertedRows(calls), [{ position: 2, place: { place_id: `place-of-${GP3}` } }])
  })

  it('保存した店と保存していない店が同じ places を指す時は 1 つ(先の物を残す)', async () => {
    const { env, calls } = makeEnv({ resolve: { [GP1]: { ok: true, placeId: placeOf(1) } } })
    assert.deepEqual(
      await runAddSharedListPlaces({ sharedListId: SL, items: [{ kind: 'saved', savedPlaceId: sp(1) }, ...un(GP1)] }, env),
      { ok: true, added: 1 },
    )
    assert.deepEqual(insertedRows(calls), [{ position: 0, place: { saved_place_id: sp(1) } }])
  })

  it('全部入っている(保存していない店だけ)なら DB に書かず added 0', async () => {
    const { env, calls } = makeEnv({
      over: { readPlaces: { ok: true, found: true, places: [{ position: 4, savedPlaceId: null, placeId: `place-of-${GP1}`, shopId: null }] } },
    })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1) }, env), { ok: true, added: 0 })
    assert.ok(!calls.order.includes('insertPlaces'))
  })

  it('20 を超える時は limit(保存していない店も数える)・何も入れない', async () => {
    const nineteen = Array.from({ length: 19 }, (_, i) => ({ position: i, savedPlaceId: null, placeId: `place-x-${i}`, shopId: null }))
    const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: true, places: nineteen } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1, GP2) }, env), { ok: false, reason: 'limit' })
    assert.ok(!calls.order.includes('insertPlaces'))
  })

  it('resolvePlace の失敗(closed・consent_required・place_unavailable)はそのまま返し、後の店の確かめも DB の依存も作らない', async () => {
    for (const reason of ['closed', 'consent_required', 'place_unavailable']) {
      const { env, calls } = makeEnv({ resolve: { [GP1]: { ok: false, reason } } })
      assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1, GP2) }, env), { ok: false, reason })
      assert.deepEqual(calls.resolve, [GP1])
      assert.equal(calls.openDb, 0)
    }
  })

  it('未ログイン・門が閉じている時は resolvePlace に触れない', async () => {
    const anon = makeEnv({ user: null })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1) }, anon.env), { ok: false, reason: 'unauthenticated' })
    assert.deepEqual(anon.calls.resolve, [])
    const closed = makeEnv({ open: false })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1) }, closed.env), { ok: false, reason: 'failed' })
    assert.deepEqual(closed.calls.resolve, [])
  })

  it('期限切れ・持ち主でない一時リスト(gone)でも Places の確かめは先に行われる(確かめる前に DB は読まない順)。gone なら書かない', async () => {
    const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: false, places: [] } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: un(GP1) }, env), { ok: false, reason: 'gone' })
    assert.ok(!calls.order.includes('insertPlaces'))
  })
})

describe('Google の番号の無い店を足す(#509)', () => {
  const insertedRows = (calls) => calls.db.filter(([name]) => name === 'insertPlaces').at(-1)[1].rows
  it('店データは番号だけ・書いた字は名前と場所だけを渡す。確かめも保存した店の読みも呼ばない', async () => {
    const { env, calls } = makeEnv()
    const items = [{ kind: 'shop', shopDataId: '202' }, { kind: 'text', shopName: '書いた字だけの店', area: '恵比寿' }]
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items }, env), { ok: true, added: 2 })
    assert.deepEqual(calls.resolve, [])
    assert.deepEqual(insertedRows(calls), [
      { position: 0, place: { shop_id: 202 } },
      { position: 1, place: { shop_name: '書いた字だけの店', area: '恵比寿' } },
    ])
  })
  it('もう入っている店データ(保存した店から入れた行を含む)は入れない', async () => {
    const places = [{ position: 0, savedPlaceId: sp(1), placeId: null, shopId: 202 }]
    const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: true, places } } })
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items: [{ kind: 'shop', shopDataId: '202' }] }, env), { ok: true, added: 0 })
    assert.ok(!calls.order.includes('insertPlaces'))
  })
  it('番号の無い保存した店どうしは、番号が無いだけでは同じ店にしない', async () => {
    const refs = [1, 2].map((n) => ({ savedPlaceId: sp(n), placeId: null, shopId: null }))
    const { env } = makeEnv({ over: { readSavedPlaceRefs: { ok: true, refs } } })
    const items = [1, 2].map((n) => ({ kind: 'saved', savedPlaceId: sp(n) }))
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items }, env), { ok: true, added: 2 })
  })
  it('書いた字だけの同じ店(名前と場所の両方が同じ)は、押し直しても 2 行にしない。場所が違えば入る', async () => {
    const add = (item, places) => {
      const { env, calls } = makeEnv({ over: { readPlaces: { ok: true, found: true, places } } })
      return runAddSharedListPlaces({ sharedListId: SL, items: [{ kind: 'text', ...item }] }, env).then((result) => [result, calls.order.includes('insertPlaces')])
    }
    const none = { position: 0, savedPlaceId: null, placeId: null, shopId: null }
    const plain = { ...none, shopName: '書いた字だけの店', area: null }
    assert.deepEqual(await add({ shopName: ' 書いた字だけの店 ' }, [plain]), [{ ok: true, added: 0 }, false])
    assert.deepEqual(await add({ shopName: '書いた字だけの店', area: '架空町' }, [{ ...plain, area: '架空町' }]), [{ ok: true, added: 0 }, false])
    assert.deepEqual(await add({ shopName: '書いた字だけの店', area: '架空町' }, [plain]), [{ ok: true, added: 1 }, true])
  })
  it('番号の在る店の名前が同じでも、書いた字だけの店は入る', async () => {
    const row = { position: 0, savedPlaceId: null, placeId: null, shopId: null, shopName: '書いた字だけの店', area: null }
    for (const ids of [{ savedPlaceId: sp(1) }, { placeId: 'place-a' }, { shopId: 202 }]) {
      const { env } = makeEnv({ over: { readPlaces: { ok: true, found: true, places: [{ ...row, ...ids }] } } })
      const items = [{ kind: 'text', shopName: '書いた字だけの店' }]
      assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items }, env), { ok: true, added: 1 }, JSON.stringify(ids))
    }
  })
  it('依存の実体は、web も iPhone も、行の名前と場所を読む', () => {
    for (const path of ['../share-deps.ts', '../../../../../mobile/src/shared-lists/share-deps.ts']) {
      const src = readFileSync(new URL(path, import.meta.url), 'utf8')
      const fn = src.slice(src.indexOf('readPlaces: async'), src.indexOf('readSavedPlaceRefs: async'))
      assert.match(fn, /\.select\('[^']*shop_id, shop_name, area, saved_places\(/)
      assert.match(fn, /shopName: row\.shop_name,\s*area: row\.area,/)
    }
  })
  it('足した数は DB が入れた行の数(同じ店を DB が飛ばした時は少ない)', async () => {
    const { env } = makeEnv({ over: { insertPlaces: { ok: true, added: 1 } } })
    const items = [{ kind: 'text', shopName: 'a' }, { kind: 'text', shopName: 'b' }]
    assert.deepEqual(await runAddSharedListPlaces({ sharedListId: SL, items }, env), { ok: true, added: 1 })
  })
})

describe('W-11 店を外す', () => {
  it('位置で指して消す。残りの位置は詰めない(店を読んだ後の DB の呼びは delete だけ)', async () => {
    const { env, calls } = makeEnv({ over: { readPlaces: TWO_PLACES } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 3 }, env), { ok: true })
    assert.deepEqual(calls.db, [
      ['readPlaces', { sharedListId: SL }],
      ['deletePlace', { sharedListId: SL, position: 3 }],
    ])
  })

  it('今の店が 1 件なら外さずに last_place(delete を呼ばない)', async () => {
    const one = { ok: true, found: true, places: [{ position: 5, savedPlaceId: sp(1), placeId: `place-of-${sp(1)}`, shopId: null }] }
    const { env, calls } = makeEnv({ over: { readPlaces: one } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 5 }, env), { ok: false, reason: 'last_place' })
    assert.ok(!calls.order.includes('deletePlace'))
  })

  it('店が無い位置・期限の過ぎた(見つからない)一時リストは gone で、delete を呼ばない', async () => {
    const absent = makeEnv({ over: { readPlaces: TWO_PLACES } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 9 }, absent.env), { ok: false, reason: 'gone' })
    const missing = makeEnv({ over: { readPlaces: { ok: true, found: false, places: [] } } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 0 }, missing.env), { ok: false, reason: 'gone' })
    assert.ok(!absent.calls.order.includes('deletePlace'))
    assert.ok(!missing.calls.order.includes('deletePlace'))
  })

  it('位置 -1 と 20 は invalid_input・読みの失敗と delete の失敗は failed・delete の 0 行は gone', async () => {
    for (const position of [-1, 20, 1.5, '0']) {
      assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position }, makeEnv().env), { ok: false, reason: 'invalid_input' })
    }
    const readFail = makeEnv({ over: { readPlaces: { ok: false } } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 0 }, readFail.env), { ok: false, reason: 'failed' })
    const none = makeEnv({ over: { readPlaces: TWO_PLACES, deletePlace: { ok: true, found: false } } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 0 }, none.env), { ok: false, reason: 'gone' })
    const fail = makeEnv({ over: { readPlaces: TWO_PLACES, deletePlace: { ok: false } } })
    assert.deepEqual(await runRemoveSharedListPlace({ sharedListId: SL, position: 0 }, fail.env), { ok: false, reason: 'failed' })
  })
})

describe('W-11 保存した店のメモ(作るシート・メモのシートの灰色の字)', () => {
  it('店の id だけを送り、DB が返したメモをそのまま返す', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runReadSavedPlaceMemos({ savedPlaceIds: [sp(1)] }, env), {
      ok: true,
      memos: [{ savedPlaceId: sp(1), memo: '個室あり' }],
    })
    assert.deepEqual(calls.db, [['readSavedMemos', { savedPlaceIds: [sp(1)] }]])
  })

  it('未ログインは unauthenticated・門が閉じていれば failed(どちらも DB の依存を作らない)', async () => {
    const out = makeEnv({ user: null })
    assert.deepEqual(await runReadSavedPlaceMemos({ savedPlaceIds: [sp(1)] }, out.env), { ok: false, reason: 'unauthenticated' })
    assert.equal(out.calls.openDb, 0)
    const closed = makeEnv({ open: false })
    assert.deepEqual(await runReadSavedPlaceMemos({ savedPlaceIds: [sp(1)] }, closed.env), { ok: false, reason: 'failed' })
    assert.equal(closed.calls.openDb, 0)
  })

  it('0 件・21 件・重複・uuid でない値は DB に触れず invalid_input・DB の失敗は failed', async () => {
    const twentyOne = Array.from({ length: 21 }, (_, n) => sp(n + 1))
    for (const savedPlaceIds of [[], twentyOne, [sp(1), sp(1)], ['x']]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runReadSavedPlaceMemos({ savedPlaceIds }, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
    }
    const fail = makeEnv({ over: { readSavedMemos: { ok: false } } })
    assert.deepEqual(await runReadSavedPlaceMemos({ savedPlaceIds: [sp(1)] }, fail.env), { ok: false, reason: 'failed' })
  })
})

describe('W-11 依存の実体(share-deps.ts)は RLS 越しで利用者の ID を使わない', () => {
  const src = readFileSync(new URL('../share-deps.ts', import.meta.url), 'utf8')
  const start = src.indexOf('export function createOwnerDeps')
  const end = src.indexOf('export function createVoteDeps')
  const owner = src.slice(start, end).replace(/^\s*\/\/.*$/gm, '')

  it('createOwnerDeps は userId を受けず、期限は rpc・票の数は rpc・メモと店は from の update / insert / delete', () => {
    assert.ok(start > 0 && end > start)
    assert.ok(!owner.includes('userId'))
    assert.ok(!owner.includes('user_id'))
    assert.ok(owner.includes("rpc('set_shared_list_expiry'"))
    assert.ok(owner.includes('readVoteCounts('))
    assert.ok(owner.includes(".from('shared_list_places')"))
  })

  it('readVoteCounts は rpc の引数が p_shared_list_id だけで、voters が文字の配列でなければ ok: false にし、voters を写す', () => {
    const body = src.slice(src.indexOf('export async function readVoteCounts'), src.indexOf('/** 「リスト」の画面の一時リストの段'))
    assert.ok(body.length > 0)
    assert.ok(body.includes("rpc('shared_list_vote_counts', { p_shared_list_id: sharedListId })"))
    assert.ok(body.includes('Array.isArray(row.voters)'))
    assert.ok(body.includes("typeof name === 'string'"))
    assert.ok(body.includes('voters: row.voters'))
  })
})
