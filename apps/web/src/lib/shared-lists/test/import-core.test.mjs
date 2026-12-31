// W-1: 共有のリストの一括保存の核(import-core.ts)。順序(Zod → getUser → openDb → DB)と、未ログインで DB に触れないこと。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワークは使わない)
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runImportSharedList } from '../import-core.ts'

const TOKEN = 'a'.repeat(64)

function makeEnv({ user = { id: 'user-from-token' }, db = { ok: true, added: 3, already: 1 } } = {}) {
  const calls = { getUser: 0, openDb: 0, db: [] }
  const env = {
    getUser: async () => {
      calls.getUser += 1
      return user
    },
    openDb: async () => {
      calls.openDb += 1
      return {
        importSharedList: async (args) => {
          calls.db.push(args)
          return db
        },
      }
    },
  }
  return { env, calls }
}

describe('W-1 一括保存の核', () => {
  it('未ログインは unauthenticated で、DB の依存を 1 回も作らない', async () => {
    const { env, calls } = makeEnv({ user: null })
    assert.deepEqual(await runImportSharedList({ token: TOKEN }, env), { ok: false, reason: 'unauthenticated' })
    assert.equal(calls.openDb, 0)
    assert.equal(calls.db.length, 0)
  })

  it('token の形が違えば invalid_input で、getUser にも DB にも触れない', async () => {
    for (const bad of [{}, { token: 'short' }, { token: 'A'.repeat(64) }, { token: 'a'.repeat(63) }, { token: null }, 'x', null]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runImportSharedList(bad, env), { ok: false, reason: 'invalid_input' })
      assert.equal(calls.getUser, 0)
      assert.equal(calls.openDb, 0)
    }
  })

  it('DB に渡すのは token だけ(client が userId を送っても使わない)', async () => {
    const { env, calls } = makeEnv()
    const result = await runImportSharedList({ token: TOKEN, userId: 'someone-else', user_id: 'x' }, env)
    assert.deepEqual(result, { ok: true, added: 3, already: 1 })
    assert.deepEqual(calls.db, [{ token: TOKEN }])
  })

  it('無効なリンクは unavailable・受け手の同意が足りない時は consent_required(failed に畳まない)・DB の失敗は failed', async () => {
    assert.deepEqual(
      await runImportSharedList({ token: TOKEN }, makeEnv({ db: { ok: false, reason: 'consent_required' } }).env),
      { ok: false, reason: 'consent_required' },
    )
    assert.deepEqual(
      await runImportSharedList({ token: TOKEN }, makeEnv({ db: { ok: false, reason: 'unavailable' } }).env),
      { ok: false, reason: 'unavailable' },
    )
    assert.deepEqual(
      await runImportSharedList({ token: TOKEN }, makeEnv({ db: { ok: false, reason: 'failed' } }).env),
      { ok: false, reason: 'failed' },
    )
  })

  it('順序: getUser が openDb より先', async () => {
    const order = []
    const env = {
      getUser: async () => {
        order.push('getUser')
        return { id: 'u' }
      },
      openDb: async () => {
        order.push('openDb')
        return { importSharedList: async () => ({ ok: true, added: 0, already: 0 }) }
      },
    }
    await runImportSharedList({ token: TOKEN }, env)
    assert.deepEqual(order, ['getUser', 'openDb'])
  })
})
