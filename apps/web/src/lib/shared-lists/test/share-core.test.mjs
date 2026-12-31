// W-2: 一時リストを作る・止める核(share-core.ts)。順序(Zod → getUser → open → RPC 1 回)・54000 → limit・2 段の insert と親を消す処理が無い。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワークは使わない)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runCreateSharedList, runDeleteSharedList } from '../share-core.ts'

const SP1 = 'd0000000-0000-4000-8000-000000000001'
const SP2 = 'd0000000-0000-4000-8000-000000000002'
const SL = 'c0000000-0000-4000-8000-000000000009'
// 作る入力の店(shared の Zod は { kind: 'saved', savedPlaceId, memo? } か { kind: 'unsaved', googlePlaceId, memo? } の配列を受ける)
const items = (ids) => ids.map((savedPlaceId) => ({ kind: 'saved', savedPlaceId }))
const GP1 = 'ChIJ_unsaved_place_1'
const GP2 = 'ChIJ_unsaved_place_2'
const GP3 = 'ChIJ_unsaved_place_3'
const ROW = { id: SL, token: 'b'.repeat(64), expires_at: '2026-12-31T00:00:00+00:00' }

// resolvePlace: googlePlaceId → 結果の表(無い鍵は places.id を返す)。呼ばれた googlePlaceId を calls.resolve に残す。
function makeEnv({ user = { id: 'user-from-token' }, open = true, over = {}, resolve = {} } = {}) {
  const calls = { getUser: 0, open: 0, openDb: 0, resolve: [], db: [], order: [] }
  const rec = (name, result) => async (arg) => {
    calls.db.push([name, arg])
    calls.order.push(name)
    return typeof result === 'function' ? result(arg) : result
  }
  const deps = {
    createSharedList: rec('createSharedList', { ok: true, row: ROW }),
    deleteSharedList: rec('deleteSharedList', { ok: true }),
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

describe('W-2 作る', () => {
  it('順: getUser → open → openDb → DB の関数 1 回。店は配列の順・メモは null か文字を除いた値・日数を送る・利用者の ID は DB の依存に渡さない', async () => {
    const { env, calls } = makeEnv()
    const result = await runCreateSharedList(
      {
        name: ' 忘年会 ',
        days: 14,
        items: [{ kind: 'saved', savedPlaceId: SP1, memo: ' 個室あり\r\n8 人 ' }, { kind: 'saved', savedPlaceId: SP2 }],
        userId: 'x',
      },
      env,
    )
    assert.deepEqual(result, { ok: true, list: ROW })
    assert.deepEqual(calls.order, ['getUser', 'open', 'openDb', 'createSharedList'], '保存した店だけなら resolvePlace は呼ばない')
    assert.deepEqual(calls.db, [
      [
        'createSharedList',
        {
          name: '忘年会',
          days: 14,
          items: [
            { saved_place_id: SP1, memo: '個室あり\n8 人' },
            { saved_place_id: SP2, memo: null },
          ],
        },
      ],
    ])
    assert.ok(!JSON.stringify(calls.db).includes('user-from-token'), 'RPC の引数に利用者の ID が入らない')
  })

  it('入力の形が違えば invalid_input で、getUser にも触れない(名前 16 字・日数 0 と 91 と小数・店 0 個・21 個・重複・501 字のメモ)', async () => {
    const many = Array.from({ length: 21 }, (_, i) => `d0000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`)
    for (const bad of [
      { name: 'あ'.repeat(16), days: 30, items: items([SP1]) },
      { name: 'x', days: 0, items: items([SP1]) },
      { name: 'x', days: 91, items: items([SP1]) },
      { name: 'x', days: 1.5, items: items([SP1]) },
      { name: 'x', items: items([SP1]) },
      { name: 'x', days: 30, items: items([]) },
      { name: 'x', days: 30, items: items(many) },
      { name: 'x', days: 30, items: items([SP1, SP1]) },
      { name: '', days: 30, items: items([SP1]) },
      { name: 'x', days: 30, items: items(['not-uuid']) },
      { name: 'x', days: 30, items: [{ kind: 'saved', savedPlaceId: SP1, memo: 'あ'.repeat(501) }] },
      { name: 'x', days: 30, items: [{ savedPlaceId: SP1 }] },
      { name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: GP1 }, { kind: 'unsaved', googlePlaceId: GP1 }] },
      { name: 'x', days: 30, items: [{ kind: 'unsaved' }] },
      null,
    ]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runCreateSharedList(bad, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
    }
  })

  it('日数 1 と 90・20 個・500 字のメモは通る', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `d0000000-0000-4000-8000-0000000002${String(i).padStart(2, '0')}`)
    for (const input of [
      { name: 'x', days: 1, items: items([SP1]) },
      { name: 'x', days: 90, items: items(twenty) },
      { name: 'x', days: 30, items: [{ kind: 'saved', savedPlaceId: SP1, memo: 'あ'.repeat(500) }] },
      { name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: GP1, memo: 'あ'.repeat(500) }] },
    ]) {
      assert.equal((await runCreateSharedList(input, makeEnv().env)).ok, true)
    }
  })

  it('未ログインは unauthenticated で、open にも DB にも触れない', async () => {
    const { env, calls } = makeEnv({ user: null })
    assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, env), { ok: false, reason: 'unauthenticated' })
    assert.equal(calls.open, 0)
    assert.equal(calls.openDb, 0)
  })

  it('門が閉じていれば DB の依存を作らず failed', async () => {
    const { env, calls } = makeEnv({ open: false })
    assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, env), { ok: false, reason: 'failed' })
    assert.equal(calls.openDb, 0)
  })

  it('SQLSTATE 54000 は limit・42501(RLS の拒否 = 同意が足りない)は consent_required・答えが無い(null)は timeout(できたか分からない)・ほかは failed。失敗しても DB の呼びは 1 回だけ(親を消す処理が無い)', async () => {
    const limited = makeEnv({ over: { createSharedList: { ok: false, code: '54000' } } })
    assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, limited.env), { ok: false, reason: 'limit' })
    assert.deepEqual(limited.calls.order.filter((n) => n.endsWith('SharedList')), ['createSharedList'])
    const denied = makeEnv({ over: { createSharedList: { ok: false, code: '42501' } } })
    assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, denied.env), { ok: false, reason: 'consent_required' })
    assert.deepEqual(denied.calls.order.filter((n) => n.endsWith('SharedList')), ['createSharedList'])
    for (const [code, reason] of [['22023', 'failed'], ['P0002', 'failed'], [null, 'timeout']]) {
      const failed = makeEnv({ over: { createSharedList: { ok: false, code } } })
      assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, failed.env), { ok: false, reason })
      assert.deepEqual(failed.calls.order.filter((n) => n.endsWith('SharedList')), ['createSharedList'])
    }
  })

  it('核と依存に、2 段の insert と親を消す処理が無い(旧い依存の名前がコードに無い)', () => {
    const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const core = strip(readFileSync(new URL('../share-core.ts', import.meta.url), 'utf8'))
    assert.ok(!core.includes('insertSharedList'))
    assert.ok(!core.includes('insertSharedListPlaces'))
    const deps = strip(readFileSync(new URL('../share-deps.ts', import.meta.url), 'utf8'))
    assert.ok(!deps.includes('insertSharedList'))
    assert.ok(!/from\('shared_lists'\)\s*\.insert/.test(deps))
    assert.ok(deps.includes("rpc('create_shared_list'"))
  })
})

describe('T-W1 保存していない店を含めて作る(resolvePlace・同じ placeId は 1 つ・saved_places に書かない)', () => {
  it('混ぜた入力: resolvePlace は保存していない店だけ呼ぶ(順は getUser → open → resolve → openDb → DB)・DB へは保存した店は saved_place_id・保存していない店は place_id と memo', async () => {
    const { env, calls } = makeEnv()
    const result = await runCreateSharedList(
      {
        name: '忘年会',
        days: 7,
        items: [
          { kind: 'saved', savedPlaceId: SP1, memo: '保存した店のメモ' },
          { kind: 'unsaved', googlePlaceId: GP1, memo: ' 検索した店 ' },
          { kind: 'unsaved', googlePlaceId: GP2 },
        ],
      },
      env,
    )
    assert.deepEqual(result, { ok: true, list: ROW })
    assert.deepEqual(calls.resolve, [GP1, GP2], '保存した店には resolvePlace を呼ばない(B9)')
    assert.deepEqual(calls.order, ['getUser', 'open', 'resolve', 'resolve', 'openDb', 'createSharedList'])
    assert.deepEqual(calls.db, [
      [
        'createSharedList',
        {
          name: '忘年会',
          days: 7,
          items: [
            { saved_place_id: SP1, memo: '保存した店のメモ' },
            { place_id: `place-of-${GP1}`, memo: '検索した店' },
            { place_id: `place-of-${GP2}`, memo: null },
          ],
        },
      ],
    ])
  })

  it('Google の番号の無い店: 店データは番号だけ・書いた字は名前と場所だけを DB へ渡し、確かめ(resolvePlace)を呼ばない。候補に書いた字は番号と一緒に渡す', async () => {
    const { env, calls } = makeEnv()
    const result = await runCreateSharedList(
      {
        name: 'x',
        days: 30,
        items: [
          { kind: 'shop', shopDataId: '202', shopName: '送っても使わない名前' },
          { kind: 'text', shopName: '書いた字だけの店', area: '恵比寿', memo: '' },
          { kind: 'unsaved', googlePlaceId: GP1, shopName: '書いた字', area: null, displayName: 'グーグルの返した名前' },
        ],
      },
      env,
    )
    assert.equal(result.ok, true)
    assert.deepEqual(calls.resolve, [GP1])
    assert.deepEqual(calls.db[0][1].items, [
      { shop_id: 202, memo: null },
      { shop_name: '書いた字だけの店', area: '恵比寿', memo: null },
      { place_id: `place-of-${GP1}`, shop_name: '書いた字', memo: null },
    ])
  })

  it('保存していない店だけでも作れる(保存した店が 1 つも無くてよい)', async () => {
    const { env, calls } = makeEnv()
    assert.equal((await runCreateSharedList({ name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: GP1 }] }, env)).ok, true)
    assert.deepEqual(calls.resolve, [GP1])
  })

  it('同じ placeId になった保存していない店は 1 つ(先の物を残す・メモも先の物)', async () => {
    const { env, calls } = makeEnv({ resolve: { [GP2]: { ok: true, placeId: `place-of-${GP1}` } } })
    const result = await runCreateSharedList(
      {
        name: 'x',
        days: 30,
        items: [
          { kind: 'unsaved', googlePlaceId: GP1, memo: '先' },
          { kind: 'unsaved', googlePlaceId: GP2, memo: '後' },
          { kind: 'unsaved', googlePlaceId: GP3 },
        ],
      },
      env,
    )
    assert.equal(result.ok, true)
    assert.deepEqual(calls.db[0][1].items, [
      { place_id: `place-of-${GP1}`, memo: '先' },
      { place_id: `place-of-${GP3}`, memo: null },
    ])
  })

  it('resolvePlace の失敗(closed・consent_required・place_unavailable)はそのまま返し、後の店の確かめも DB の依存も作らない', async () => {
    for (const reason of ['closed', 'consent_required', 'place_unavailable']) {
      const { env, calls } = makeEnv({ resolve: { [GP1]: { ok: false, reason } } })
      const result = await runCreateSharedList(
        { name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: GP1 }, { kind: 'unsaved', googlePlaceId: GP2 }] },
        env,
      )
      assert.deepEqual(result, { ok: false, reason })
      assert.deepEqual(calls.resolve, [GP1], '先の失敗で止まる')
      assert.equal(calls.openDb, 0)
      assert.deepEqual(calls.db, [])
    }
  })

  it('未ログイン・門が閉じている時は、Places の確かめ(resolvePlace)にも触れない', async () => {
    const input = { name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: GP1 }] }
    const anon = makeEnv({ user: null })
    assert.deepEqual(await runCreateSharedList(input, anon.env), { ok: false, reason: 'unauthenticated' })
    assert.deepEqual(anon.calls.resolve, [])
    const closed = makeEnv({ open: false })
    assert.deepEqual(await runCreateSharedList(input, closed.env), { ok: false, reason: 'failed' })
    assert.deepEqual(closed.calls.resolve, [])
  })

  it('入力の形が違えば(保存していない店でも)getUser にも resolvePlace にも触れない', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(
      await runCreateSharedList({ name: 'x', days: 30, items: [{ kind: 'unsaved', googlePlaceId: '' }] }, env),
      { ok: false, reason: 'invalid_input' },
    )
    assert.equal(calls.getUser, 0)
    assert.deepEqual(calls.resolve, [])
  })

  it('T-W1c 核と依存は saved_places に書かない(保存していない店の道に saved_places への insert・upsert が無い)', () => {
    const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const core = strip(readFileSync(new URL('../share-core.ts', import.meta.url), 'utf8'))
    assert.ok(!core.includes('saved_places'))
    const deps = strip(readFileSync(new URL('../share-deps.ts', import.meta.url), 'utf8'))
    assert.ok(!/from\('saved_places'\)\s*\.(insert|upsert|update|delete)/.test(deps))
  })
})

describe('W-2 止める', () => {
  it('検証済みの userId と id で消す', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runDeleteSharedList({ sharedListId: SL, userId: 'x' }, env), { ok: true })
    assert.deepEqual(calls.db, [['deleteSharedList', { userId: 'user-from-token', sharedListId: SL }]])
  })

  it('入力の形・未ログイン・門・DB の失敗', async () => {
    assert.deepEqual(await runDeleteSharedList({ sharedListId: 'x' }, makeEnv().env), { ok: false, reason: 'invalid_input' })
    assert.deepEqual(await runDeleteSharedList({ sharedListId: SL }, makeEnv({ user: null }).env), { ok: false, reason: 'unauthenticated' })
    const closed = makeEnv({ open: false })
    assert.deepEqual(await runDeleteSharedList({ sharedListId: SL }, closed.env), { ok: false, reason: 'failed' })
    assert.equal(closed.calls.openDb, 0)
    assert.deepEqual(
      await runDeleteSharedList({ sharedListId: SL }, makeEnv({ over: { deleteSharedList: { ok: false } } }).env),
      { ok: false, reason: 'failed' },
    )
  })
})
