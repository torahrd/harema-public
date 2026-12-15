// W-2: 一時リストを作る・止める核(share-core.ts)。順序(Zod → getUser → open → RPC 1 回)・54000 → limit・2 段の insert と親を消す処理が無い。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワークは使わない)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runCreateSharedList, runDeleteSharedList } from '../share-core.ts'

const SP1 = 'd0000000-0000-4000-8000-000000000001'
const SP2 = 'd0000000-0000-4000-8000-000000000002'
const SL = 'c0000000-0000-4000-8000-000000000009'
// 作る入力の店(shared の Zod は { savedPlaceId, memo? } の配列を受ける)
const items = (ids) => ids.map((savedPlaceId) => ({ savedPlaceId }))
const ROW = { id: SL, token: 'b'.repeat(64), expires_at: '2026-12-31T00:00:00+00:00' }

function makeEnv({ user = { id: 'user-from-token' }, open = true, over = {} } = {}) {
  const calls = { getUser: 0, open: 0, openDb: 0, db: [], order: [] }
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
        items: [{ savedPlaceId: SP1, memo: ' 個室あり\r\n8 人 ' }, { savedPlaceId: SP2 }],
        userId: 'x',
      },
      env,
    )
    assert.deepEqual(result, { ok: true, list: ROW })
    assert.deepEqual(calls.order, ['getUser', 'open', 'openDb', 'createSharedList'])
    assert.deepEqual(calls.db, [
      [
        'createSharedList',
        {
          name: '忘年会',
          days: 14,
          items: [
            { savedPlaceId: SP1, memo: '個室あり\n8 人' },
            { savedPlaceId: SP2, memo: null },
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
      { name: 'x', days: 30, items: [{ savedPlaceId: SP1, memo: 'あ'.repeat(501) }] },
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
      { name: 'x', days: 30, items: [{ savedPlaceId: SP1, memo: 'あ'.repeat(500) }] },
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

  it('SQLSTATE 54000 は limit・ほかは failed。失敗しても DB の呼びは 1 回だけ(親を消す処理が無い)', async () => {
    const limited = makeEnv({ over: { createSharedList: { ok: false, code: '54000' } } })
    assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, limited.env), { ok: false, reason: 'limit' })
    assert.deepEqual(limited.calls.order.filter((n) => n.endsWith('SharedList')), ['createSharedList'])
    for (const code of ['42501', '22023', 'P0002', null]) {
      const failed = makeEnv({ over: { createSharedList: { ok: false, code } } })
      assert.deepEqual(await runCreateSharedList({ name: 'x', days: 30, items: items([SP1]) }, failed.env), { ok: false, reason: 'failed' })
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
