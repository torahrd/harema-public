// 取り込みの核(C-1〜C-10・C-12・C-13)。偽の依存で動かす。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runImportPlaces } from '../import-core.ts'

const USER = 'uid-1'
const id = (n) => `ChIJ${String(n).padStart(23, '0')}`
const place = (n, extra = {}) => ({ googlePlaceId: id(n), memo: `メモ${n}`, ...extra })
const save = (items, target = null) => ({ places: items, target })
const places = (count, target = null) => save(Array.from({ length: count }, (_, i) => place(i + 1)), target)
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LIST = { kind: 'list', id: uuid(1) }
const SHARED = { kind: 'shared', id: uuid(2) }
const NEW_SHARED = { kind: 'new_shared', name: '新しい', days: 7, knownIds: [] }
const listDone = (added) => ({ state: 'ok', kind: 'list', id: uuid(1), name: 'リスト', added, full: 0 })
const sharedDone = (added, full = 0) => ({
  state: 'ok',
  kind: 'shared',
  id: uuid(2),
  name: '一時',
  added,
  full,
  token: 'a'.repeat(64),
  expiresAt: '2027-01-24T03:00:00+00:00',
})
const FAIL = { ok: false }
const ok = (googlePlaceId, types = ['ramen_restaurant', 'restaurant']) => ({
  kind: 'ok',
  place: { googlePlaceId, latitude: 35, longitude: 139 },
  types,
})
/** 書込に渡す 1 店(既定は、確かめを通った店)。 */
const given = (n, saved = false) => ({ placeId: `row:${id(n)}`, memo: `メモ${n}`, saved })

/**
 * `saved` = 前から保存している店・`details` = 店ごとの確かめの答え(既定は飲食店)・`granted` / `reason` = 件数の答え(既定は全部)・
 * `gate` = 一時リストの門。`saves` = `save` の答えを呼んだ順に(`Error` なら投げる・無ければ成功)。
 * 成功の時: リストか追加しないなら、保存していない店を新しく入れる。一時リストなら、渡した店が全部在る。places.id は `row:<google の id>`。
 */
function fakeEnv({ user = { id: USER }, saved = [], details = {}, granted, reason = null, claim, gate = 'open', findFails = false, upsertFails = [], saves = [] } = {}) {
  const log = []
  const already = new Set(saved)
  let active = 0
  const peak = { value: 0 }
  const answers = [...saves]
  const succeed = ({ places: items, target }) => {
    const ids = [...new Set(items.map((item) => item.placeId))]
    if (target?.kind === 'shared' || target?.kind === 'new_shared') {
      return { ok: true, newPlaceIds: [], sharedPlaceIds: ids, target: sharedDone(ids.length) }
    }
    const newPlaceIds = [...new Set(items.filter((item) => !item.saved).map((item) => item.placeId))].filter(
      (placeId) => !already.has(placeId.slice('row:'.length)),
    )
    return { ok: true, newPlaceIds, sharedPlaceIds: [], target: target === null ? null : listDone(ids.length) }
  }
  const env = {
    getUser: async () => {
      log.push('getUser')
      return user
    },
    openDeps: () => ({
      findSaved: async ({ userId, googlePlaceIds }) => {
        log.push(['findSaved', userId, googlePlaceIds.length])
        if (findFails) return { ok: false }
        return { ok: true, rows: googlePlaceIds.filter((g) => already.has(g)).map((g) => ({ googlePlaceId: g, placeId: `row:${g}` })) }
      },
      readSharedGate: async () => {
        log.push(['gate'])
        return gate
      },
      claim: async (count) => {
        log.push(['claim', count])
        return claim ?? { ok: true, granted: granted ?? count, reason }
      },
      fetchDetails: async (googlePlaceId) => {
        log.push(['details', googlePlaceId])
        active += 1
        peak.value = Math.max(peak.value, active)
        await new Promise((resolve) => setTimeout(resolve, 1))
        active -= 1
        const answer = details[googlePlaceId] ?? ok(googlePlaceId)
        if (answer instanceof Error) throw answer
        return answer
      },
      upsertVerifiedPlace: async (resolved) => {
        log.push(['upsertPlace', resolved.googlePlaceId])
        if (upsertFails.includes(resolved.googlePlaceId)) throw new Error('db')
        return `row:${resolved.googlePlaceId}`
      },
      save: async (args) => {
        log.push(['save', structuredClone(args)])
        const answer = answers.shift() ?? succeed(args)
        if (answer instanceof Error) throw answer
        return answer
      },
    }),
  }
  const calls = (name) => log.filter((entry) => entry[0] === name)
  return { env, log, calls, peak }
}

describe('C-1 順序と、行ごとの結果', () => {
  it('本人 → 保存済みを外す → 件数 → 確かめ → 書込 の順', async () => {
    const { env, log } = fakeEnv({ saved: [id(1)] })
    const result = await runImportPlaces(places(3), env)
    const names = log.map((entry) => (typeof entry === 'string' ? entry : entry[0]))
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) === i), ['getUser', 'findSaved', 'claim', 'details', 'upsertPlace', 'save'])
    assert.ok(names.lastIndexOf('claim') < names.indexOf('details'))
    assert.deepEqual(result, { ok: true, outcomes: ['already', 'saved', 'saved'], reason: null, target: null })
  })
  it('結果は入力の並びと 1 対 1。件数は保存済みを除いた数だけ取る', async () => {
    const { env, calls } = fakeEnv({
      saved: [id(2)],
      details: { [id(1)]: { kind: 'not_found' }, [id(3)]: ok(id(3), ['museum']), [id(5)]: { kind: 'failed' }, [id(6)]: { kind: 'quota' } },
    })
    const result = await runImportPlaces(places(6), env)
    assert.deepEqual(result.outcomes, ['not_found', 'already', 'not_food', 'saved', 'failed', 'quota'])
    assert.deepEqual(calls('claim'), [['claim', 5]])
  })
  it('保存済みは検証済みの利用者の ID で読む。書込に利用者の ID を渡さず、メモは空白だけなら null', async () => {
    const { env, calls } = fakeEnv()
    await runImportPlaces(save([place(1), place(2, { memo: '  ' }), place(3, { memo: null })]), env)
    assert.deepEqual(calls('findSaved'), [['findSaved', USER, 3]])
    assert.deepEqual(calls('save'), [
      ['save', { places: [given(1), { ...given(2), memo: null }, { ...given(3), memo: null }], target: null }],
    ])
  })
  it('15 店を同時 5 本までで確かめ、書込は最後に 1 回だけ', async () => {
    const { env, log, calls, peak } = fakeEnv({ saved: [id(4)] })
    const result = await runImportPlaces(places(15), env)
    assert.equal(calls('details').length, 14)
    assert.equal(peak.value, 5)
    assert.deepEqual(calls('save')[0][1].places, Array.from({ length: 15 }, (_, i) => given(i + 1, i === 3)))
    assert.equal(calls('save').length, 1)
    assert.equal(log.at(-1)[0], 'save')
    assert.deepEqual(result.outcomes, Array.from({ length: 15 }, (_, i) => (i === 3 ? 'already' : 'saved')))
  })
})

describe('C-2 保存しない行は書かず、ほかの行は保存する', () => {
  it('飲食店でない・見つからない・失敗・上限・例外の行は、places にも書かず、書込にも渡さない', async () => {
    const { env, calls } = fakeEnv({
      details: {
        [id(1)]: ok(id(1), ['museum', 'point_of_interest']),
        [id(2)]: { kind: 'not_found' },
        [id(3)]: { kind: 'failed' },
        [id(4)]: { kind: 'quota' },
        [id(5)]: new Error('boom'),
      },
    })
    const result = await runImportPlaces(places(6), env)
    assert.deepEqual(result.outcomes, ['not_food', 'not_found', 'failed', 'quota', 'failed', 'saved'])
    assert.deepEqual(calls('upsertPlace'), [['upsertPlace', id(6)]])
    assert.deepEqual(calls('save')[0][1].places, [given(6)])
  })
  it('1 店も残らなければ書込を呼ばない', async () => {
    const { env, calls } = fakeEnv({ details: { [id(1)]: { kind: 'not_found' } } })
    for (const target of [null, LIST, SHARED]) await runImportPlaces(places(1, target), env)
    assert.equal(calls('save').length, 0)
  })
  it('places の書込の失敗はその店だけ', async () => {
    const result = await runImportPlaces(places(2), fakeEnv({ upsertFails: [id(1)] }).env)
    assert.deepEqual(result.outcomes, ['failed', 'saved'])
  })
})

describe('C-3 検証で断る時は、Google も DB も呼ばない', () => {
  const target = (value) => save([place(1)], value)
  const newList = { kind: 'new_list', name: '新しい', icon: null, color: null, knownIds: [] }
  const newShared = { kind: 'new_shared', name: '新しい', days: 7, knownIds: [] }
  const bad = {
    '16 店': places(16),
    '0 店': save([]),
    'ChIJ 以外の形の ID': save([place(1, { googlePlaceId: `EiJ${'0'.repeat(24)}` })]),
    '28 字の ID': save([place(1, { googlePlaceId: `${id(1)}0` })]),
    '後ろに改行のある ID': save([place(1, { googlePlaceId: `${id(1)}\n` })]),
    '501 字のメモ': save([place(1, { memo: '🍣'.repeat(501) })]),
    '同じ店が 2 つ': save([place(1), place(1)]),
    '形の違い': null,
    '前の形の送り方(save)': { mode: 'save', ...places(1) },
    '前の形の送り方(gather)': { mode: 'gather', placeIds: [id(1)], target: LIST },
    '利用者の ID つき': { ...places(1), userId: 'uid-other' },
    '状態つき': { ...places(1), status: 'no_thanks' },
    '追加先の欄が無い': { places: [place(1)] },
    '16 字の名前のリスト': target({ ...newList, name: 'あ'.repeat(16) }),
    '16 字の名前の一時リスト': target({ ...newShared, name: 'あ'.repeat(16) }),
    '見えない字の名前': target({ ...newShared, name: 'あ\u200bい' }),
    '91 日': target({ ...newShared, days: 91 }),
    '#RRGGBB でない色': target({ ...newList, color: 'red' }),
    'uuid でないリストの id': target({ kind: 'list', id: 'x' }),
    'uuid でない一時リストの id': target({ kind: 'shared', id: 'x' }),
    'knownIds が 4 個(リスト)': target({ ...newList, knownIds: [1, 2, 3, 4].map(uuid) }),
    'knownIds が 3 個(一時リスト)': target({ ...newShared, knownIds: [1, 2, 3].map(uuid) }),
    'uuid でない knownIds': target({ ...newList, knownIds: ['x'] }),
  }
  for (const [name, input] of Object.entries(bad)) {
    it(name, async () => {
      const { env, log } = fakeEnv()
      assert.deepEqual(await runImportPlaces(input, env), { ok: false, reason: 'invalid_input' })
      assert.deepEqual(log, ['getUser'])
    })
  }
  it('1 文字でないアイコンは断らず null にする。1 文字ならそのまま', async () => {
    for (const [icon, expected] of [['寿司', null], ['', null], ['🍣', '🍣'], [null, null]]) {
      const { env, calls } = fakeEnv()
      const result = await runImportPlaces(target({ ...newList, icon }), env)
      assert.equal(result.ok, true)
      assert.equal(calls('save')[0][1].target.icon, expected)
    }
  })
  it('未ログインは何も呼ばない', async () => {
    const { env, log } = fakeEnv({ user: null })
    assert.deepEqual(await runImportPlaces(places(1), env), { ok: false, reason: 'unauthenticated' })
    assert.deepEqual(log, ['getUser'])
  })
})

describe('C-4 取れた数だけ Google に出る', () => {
  it('15 店のうち 5 店だけ取れたら、前から 5 店だけ確かめ、残りは limit。reason が載る', async () => {
    const { env, calls } = fakeEnv({ granted: 5, reason: 'user_day' })
    const result = await runImportPlaces(places(15), env)
    assert.deepEqual(calls('details').map((call) => call[1]), [1, 2, 3, 4, 5].map(id))
    assert.deepEqual(result, {
      ok: true,
      outcomes: [...Array(5).fill('saved'), ...Array(10).fill('limit')],
      reason: 'user_day',
      target: null,
    })
  })
})

describe('C-5 取れなければ Google を呼ばない', () => {
  it('granted が 0', async () => {
    const { env, calls } = fakeEnv({ granted: 0, reason: 'all_day' })
    const result = await runImportPlaces(places(3), env)
    assert.deepEqual(result, { ok: true, outcomes: ['limit', 'limit', 'limit'], reason: 'all_day', target: null })
    assert.equal(calls('details').length + calls('upsertPlace').length + calls('save').length, 0)
  })
  for (const reason of ['closed', 'failed']) {
    it(`件数を取る所が ${reason}`, async () => {
      const { env, calls } = fakeEnv({ claim: { ok: false, reason } })
      assert.deepEqual(await runImportPlaces(places(3), env), { ok: false, reason })
      assert.equal(calls('details').length, 0)
    })
  }
  it('保存済みを読めない時は、件数も取らない', async () => {
    const { env, calls } = fakeEnv({ findFails: true })
    assert.deepEqual(await runImportPlaces(places(3), env), { ok: false, reason: 'failed' })
    assert.equal(calls('claim').length + calls('details').length, 0)
  })
})

describe('C-6 保存済みの店は、件数も Google も使わない', () => {
  it('全部が保存済み', async () => {
    const { env, calls } = fakeEnv({ saved: [id(1), id(2)] })
    const result = await runImportPlaces(places(2), env)
    assert.deepEqual(result, { ok: true, outcomes: ['already', 'already'], reason: null, target: null })
    assert.equal(calls('claim').length + calls('details').length + calls('save').length, 0)
  })
})

describe('C-7 応答の id が送った ID と違う時', () => {
  it('応答の id で書く', async () => {
    const { env, calls } = fakeEnv({ details: { [id(1)]: ok(id(9)) } })
    const result = await runImportPlaces(places(1), env)
    assert.deepEqual(result.outcomes, ['saved'])
    assert.deepEqual(calls('upsertPlace'), [['upsertPlace', id(9)]])
    assert.equal(calls('save')[0][1].places[0].placeId, `row:${id(9)}`)
  })
  it('応答の id が保存済みなら already', async () => {
    const result = await runImportPlaces(places(1), fakeEnv({ saved: [id(9)], details: { [id(1)]: ok(id(9)) } }).env)
    assert.deepEqual(result.outcomes, ['already'])
  })
  it('2 つの ID が同じ店に行き着いたら、1 つは saved・もう 1 つは already(呼び直した時も)。書けなければ両方 failed', async () => {
    const details = { [id(1)]: ok(id(9)), [id(2)]: ok(id(9)) }
    for (const [saves, expected] of [[[], ['saved', 'already']], [[FAIL], ['saved', 'already']], [[FAIL, FAIL], ['failed', 'failed']]]) {
      assert.deepEqual((await runImportPlaces(places(2), fakeEnv({ details, saves }).env)).outcomes, expected)
    }
  })
})

describe('C-8 保存の状態は選べない(DB の関数が「行きたい」に固定する)', () => {
  it('入力の店に状態や印を足しても、書込に渡さない', async () => {
    const { env, calls } = fakeEnv()
    const result = await runImportPlaces(save([place(1, { status: 'visit_again' }), place(2, { saved: true })]), env)
    assert.deepEqual(result.outcomes, ['saved', 'saved'])
    assert.deepEqual(calls('save')[0][1].places, [given(1), given(2)])
  })
})

describe('C-9 書込に渡す店と、追加先', () => {
  it('確かめを通った店と保存済みの店だけを、入力の順で渡す。saved の印が合う', async () => {
    const { env, calls } = fakeEnv({
      saved: [id(3)],
      details: { [id(1)]: { kind: 'not_found' }, [id(4)]: ok(id(4), ['museum']), [id(5)]: { kind: 'failed' } },
    })
    const result = await runImportPlaces(places(6, LIST), env)
    assert.deepEqual(calls('save'), [['save', { places: [given(2), given(3, true), given(6)], target: LIST }]])
    assert.deepEqual(result, {
      ok: true,
      outcomes: ['not_found', 'saved', 'already', 'not_food', 'failed', 'saved'],
      reason: null,
      target: listDone(3),
    })
  })
  it('全部が保存済みでも、追加先が在れば書込は 1 回。件数も Google も 0 回', async () => {
    for (const [target, outcome] of [[LIST, 'already'], [SHARED, 'added']]) {
      const { env, calls } = fakeEnv({ saved: [id(1), id(2)] })
      const result = await runImportPlaces(places(2, target), env)
      assert.deepEqual([calls('claim').length, calls('details').length], [0, 0])
      assert.deepEqual(calls('save'), [['save', { places: [given(1, true), given(2, true)], target }]])
      assert.deepEqual(result.outcomes, [outcome, outcome])
    }
  })
  it('件数が取れなかった回も、保存済みの店は渡す', async () => {
    const { env, calls } = fakeEnv({ saved: [id(1)], granted: 0, reason: 'user_day' })
    const result = await runImportPlaces(places(2, LIST), env)
    assert.deepEqual(calls('save')[0][1].places, [given(1, true)])
    assert.deepEqual([result.outcomes, result.reason, result.target], [['already', 'limit'], 'user_day', listDone(1)])
  })
  it('追加先の gone・limit・null をそのまま返す。店は保存した', async () => {
    for (const target of [{ state: 'gone' }, { state: 'limit' }, null]) {
      const { env } = fakeEnv({ saves: [{ ok: true, newPlaceIds: [`row:${id(1)}`], sharedPlaceIds: [], target }] })
      assert.deepEqual(await runImportPlaces(places(1, LIST), env), { ok: true, outcomes: ['saved'], reason: null, target })
    }
  })
})

describe('C-10a 書込の 1 回目だけの失敗は、同じ引数で 1 回だけ呼び直す', () => {
  for (const [name, first] of [['失敗', FAIL], ['例外', new Error('boom')]]) {
    it(`${name}: 「新しく入った店」が空でも、確かめを通った店は全部 saved。追加先は 2 回目の物`, async () => {
      const second = { ok: true, newPlaceIds: [], sharedPlaceIds: [], target: listDone(3) }
      const { env, calls } = fakeEnv({ saved: [id(2)], saves: [first, second] })
      const result = await runImportPlaces(places(3, LIST), env)
      assert.equal(calls('save').length, 2)
      assert.deepEqual(calls('save')[0], calls('save')[1])
      assert.deepEqual(result, { ok: true, outcomes: ['saved', 'already', 'saved'], reason: null, target: listDone(3) })
      assert.deepEqual([calls('claim').length, calls('details').length], [1, 2])
    })
  }
  it('1 回で成功した時は、「新しく入った店」に無い店は already', async () => {
    const { env, calls } = fakeEnv({ saves: [{ ok: true, newPlaceIds: [`row:${id(2)}`], sharedPlaceIds: [], target: null }] })
    assert.deepEqual((await runImportPlaces(places(2), env)).outcomes, ['already', 'saved'])
    assert.equal(calls('save').length, 1)
  })
})

describe('C-10b 書込が 2 回とも失敗', () => {
  for (const [name, saves] of [['失敗', [FAIL, FAIL]], ['例外', [new Error('a'), new Error('b')]]]) {
    it(`${name}: 確かめを通った店は failed・保存済みは already・追加先は null。書込は 2 回まで`, async () => {
      const { env, calls } = fakeEnv({ saved: [id(2)], details: { [id(3)]: { kind: 'not_found' } }, saves })
      const result = await runImportPlaces(places(3, LIST), env)
      assert.deepEqual(result, { ok: true, outcomes: ['failed', 'already', 'not_found'], reason: null, target: null })
      assert.equal(calls('save').length, 2)
    })
  }
  it('返りに places・saved_places の id が無い', async () => {
    for (const saves of [[], [FAIL], [FAIL, FAIL]]) {
      const result = await runImportPlaces(places(3, LIST), fakeEnv({ saved: [id(2)], saves }).env)
      assert.ok(!JSON.stringify(result).includes('row:'))
      assert.deepEqual(Object.keys(result).sort(), ['ok', 'outcomes', 'reason', 'target'])
    }
  })
})

describe('C-12 追加先が一時リストの時の結果', () => {
  const details = { [id(4)]: { kind: 'not_found' } }
  it('在る店は added・ほかは not_added(保存済みの店も)。saved・already は出ない', async () => {
    for (const present of [[1, 2], [1, 3]]) {
      const answer = { ok: true, newPlaceIds: [], sharedPlaceIds: present.map((n) => `row:${id(n)}`), target: sharedDone(2, 1) }
      for (const saves of [[answer], [FAIL, answer]]) {
        const result = await runImportPlaces(places(4, SHARED), fakeEnv({ saved: [id(2)], details, saves }).env)
        const expected = [1, 2, 3].map((n) => (present.includes(n) ? 'added' : 'not_added'))
        assert.deepEqual(result, { ok: true, outcomes: [...expected, 'not_found'], reason: null, target: sharedDone(2, 1) })
      }
    }
  })
  it('gone・limit なら全部 not_added', async () => {
    for (const state of ['gone', 'limit']) {
      const saves = [{ ok: true, newPlaceIds: [], sharedPlaceIds: [], target: { state } }]
      const result = await runImportPlaces(places(3, NEW_SHARED), fakeEnv({ saved: [id(2)], saves }).env)
      assert.deepEqual([result.outcomes, result.target], [['not_added', 'not_added', 'not_added'], { state }])
    }
  })
  it('2 回とも失敗なら、保存済みだった店も failed', async () => {
    const result = await runImportPlaces(places(4, SHARED), fakeEnv({ saved: [id(2)], details, saves: [FAIL, new Error('boom')] }).env)
    assert.deepEqual(result, { ok: true, outcomes: ['failed', 'failed', 'failed', 'not_found'], reason: null, target: null })
  })
})

describe('C-13 一時リストの門', () => {
  for (const gate of ['closed', 'consent_required']) {
    it(`${gate}: 同じ語を返し、件数・Google・書込は 0 回(全部が保存済みでも)`, async () => {
      for (const [target, saved] of [[SHARED, []], [NEW_SHARED, []], [SHARED, [id(1), id(2)]]]) {
        const { env, calls } = fakeEnv({ gate, saved })
        assert.deepEqual(await runImportPlaces(places(2, target), env), { ok: false, reason: gate })
        assert.equal(calls('claim').length + calls('details').length + calls('upsertPlace').length + calls('save').length, 0)
      }
    })
  }
  it('開いていれば、件数の前に 1 回だけ読む', async () => {
    const { env, log, calls } = fakeEnv()
    await runImportPlaces(places(2, NEW_SHARED), env)
    assert.equal(calls('gate').length, 1)
    assert.ok(log.findIndex((entry) => entry[0] === 'gate') < log.findIndex((entry) => entry[0] === 'claim'))
  })
  it('追加しない・リストでは読まない', async () => {
    for (const target of [null, LIST, { kind: 'new_list', name: '新しい', icon: null, color: null, knownIds: [] }]) {
      const { env, calls } = fakeEnv({ gate: 'closed' })
      assert.equal((await runImportPlaces(places(2, target), env)).ok, true)
      assert.equal(calls('gate').length, 0)
    }
  })
})
