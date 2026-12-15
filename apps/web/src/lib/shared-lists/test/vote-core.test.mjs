// W-9: 一時リストへの投票の核(vote-core.ts)。Zod の後に RPC・54000 → limit・P0002 → gone・place_changed / no_place → stale(#388)・taken / missing / 22023 → failed・
// getVerifiedUser を呼ばない・cookie を読まない・書かない・結果の写し(計画 §6.3)。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワークは使わない)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runCheckVoteNickname, runVoteSharedList } from '../vote-core.ts'

const TOKEN = 'a'.repeat(64)
const GPID = 'ChIJ_place_A'

function makeEnv({ status = { ok: true, state: 'new' }, vote = { ok: true, outcome: 'cast' } } = {}) {
  const calls = { order: [], status: [], vote: [] }
  const env = {
    openDb: async () => {
      calls.order.push('openDb')
      return {
        status: async (args) => {
          calls.order.push('status')
          calls.status.push(args)
          return typeof status === 'function' ? status(args) : status
        },
        vote: async (args) => {
          calls.order.push('vote')
          calls.vote.push(args)
          return typeof vote === 'function' ? vote(args) : vote
        },
      }
    },
  }
  return { env, calls }
}

describe('W-9 次へ(状態の判定)', () => {
  it('順: Zod → 依存を開く → status。保存する形(NFKC・前後の空白を除く)で DB に渡す', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runCheckVoteNickname({ token: TOKEN, nickname: '　ＹＵＫＩ ' }, env), { ok: true, state: 'new' })
    assert.deepEqual(calls.order, ['openDb', 'status'])
    assert.deepEqual(calls.status, [{ token: TOKEN, nickname: 'YUKI' }])
  })

  it('new・full・voted(通し番号を出すための position つき)をそのまま返す', async () => {
    assert.deepEqual(await runCheckVoteNickname({ token: TOKEN, nickname: 'a' }, makeEnv({ status: { ok: true, state: 'full' } }).env), {
      ok: true,
      state: 'full',
    })
    assert.deepEqual(
      await runCheckVoteNickname({ token: TOKEN, nickname: 'a' }, makeEnv({ status: { ok: true, state: 'voted', position: 3 } }).env),
      { ok: true, state: 'voted', position: 3 },
    )
  })

  it('形の違う入力は DB に触れず invalid_input(空・空白だけ・16 字・方向制御・NFKC で 16 字・token の形・余分な値)', async () => {
    for (const input of [
      { token: TOKEN, nickname: '' },
      { token: TOKEN, nickname: '   ' },
      { token: TOKEN, nickname: '　' },
      { token: TOKEN, nickname: 'あ'.repeat(16) },
      { token: TOKEN, nickname: '㍻' + 'あ'.repeat(14) },
      { token: TOKEN, nickname: 'a‮b' },
      { token: TOKEN, nickname: 'a\nb' },
      { token: TOKEN, nickname: 5 },
      { token: 'A'.repeat(64), nickname: 'a' },
      { token: 'a'.repeat(63), nickname: 'a' },
      { nickname: 'a' },
      null,
      undefined,
      'x',
    ]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runCheckVoteNickname(input, env), { ok: false, reason: 'invalid_input' }, JSON.stringify(input))
      assert.deepEqual(calls.order, [])
    }
  })

  it('15 字ちょうど・㍻と 13 字(NFKC で 15 字)は通る', async () => {
    for (const nickname of ['あ'.repeat(15), '㍻' + 'あ'.repeat(13)]) {
      const { env, calls } = makeEnv()
      assert.equal((await runCheckVoteNickname({ token: TOKEN, nickname }, env)).ok, true)
      assert.equal(calls.status.length, 1)
    }
  })

  it('P0002 → gone・22023 と ほかの SQLSTATE と null → failed', async () => {
    const input = { token: TOKEN, nickname: 'a' }
    assert.deepEqual(await runCheckVoteNickname(input, makeEnv({ status: { ok: false, code: 'P0002' } }).env), { ok: false, reason: 'gone' })
    for (const code of ['22023', '54000', '42501', 'XX000', null]) {
      assert.deepEqual(await runCheckVoteNickname(input, makeEnv({ status: { ok: false, code } }).env), { ok: false, reason: 'failed' }, String(code))
    }
  })

  it('getVerifiedUser・cookie の口を持たない(env は openDb だけ)', async () => {
    const { env } = makeEnv()
    assert.deepEqual(Object.keys(env), ['openDb'])
  })
})

describe('W-9 投票・変更・取り消し', () => {
  it('cast: Zod → 依存 → vote(action・position・画面に出していた店の印を渡す)。結果は { ok, outcome }', async () => {
    const { env, calls } = makeEnv()
    assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: ' Yuki ', action: 'cast', position: 2, googlePlaceId: GPID }, env), {
      ok: true,
      outcome: 'cast',
    })
    assert.deepEqual(calls.order, ['openDb', 'vote'])
    assert.deepEqual(calls.vote, [{ token: TOKEN, nickname: 'Yuki', action: 'cast', position: 2, googlePlaceId: GPID }])
  })

  it('change: changed と unchanged はどちらも成功。位置 19 まで通る', async () => {
    for (const outcome of ['changed', 'unchanged']) {
      const { env, calls } = makeEnv({ vote: { ok: true, outcome } })
      assert.deepEqual(
        await runVoteSharedList({ token: TOKEN, nickname: 'a', action: 'change', position: 19, googlePlaceId: GPID }, env),
        { ok: true, outcome },
      )
      assert.deepEqual(calls.vote, [{ token: TOKEN, nickname: 'a', action: 'change', position: 19, googlePlaceId: GPID }])
    }
  })

  it('cancel: position と店の印を DB に渡さない(null)。入力に在っても使わない', async () => {
    const { env, calls } = makeEnv({ vote: { ok: true, outcome: 'cancelled' } })
    assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: 'a', action: 'cancel', position: 4, googlePlaceId: GPID }, env), {
      ok: true,
      outcome: 'cancelled',
    })
    assert.deepEqual(calls.vote, [{ token: TOKEN, nickname: 'a', action: 'cancel', position: null, googlePlaceId: null }])
  })

  it('形の違う入力は DB に触れず invalid_input(位置が無い・店の印が無い・20・負・小数・action が違う・ニックネームが空)', async () => {
    for (const input of [
      { token: TOKEN, nickname: 'a', action: 'cast' },
      { token: TOKEN, nickname: 'a', action: 'change' },
      { token: TOKEN, nickname: 'a', action: 'cast', position: 1 },
      { token: TOKEN, nickname: 'a', action: 'change', position: 1 },
      { token: TOKEN, nickname: 'a', action: 'cast', position: 1, googlePlaceId: '' },
      { token: TOKEN, nickname: 'a', action: 'cast', position: 20, googlePlaceId: GPID },
      { token: TOKEN, nickname: 'a', action: 'cast', position: -1, googlePlaceId: GPID },
      { token: TOKEN, nickname: 'a', action: 'cast', position: 0.5, googlePlaceId: GPID },
      { token: TOKEN, nickname: 'a', action: 'cast', position: '1', googlePlaceId: GPID },
      { token: TOKEN, nickname: 'a', action: 'on', position: 1, googlePlaceId: GPID },
      { token: TOKEN, nickname: 'a', position: 1, googlePlaceId: GPID },
      { token: TOKEN, nickname: '', action: 'cancel' },
      { token: TOKEN, nickname: 'あ'.repeat(16), action: 'cancel' },
      { token: 'A'.repeat(64), nickname: 'a', action: 'cancel' },
      { nickname: 'a', action: 'cancel' },
      null,
    ]) {
      const { env, calls } = makeEnv()
      assert.deepEqual(await runVoteSharedList(input, env), { ok: false, reason: 'invalid_input' }, JSON.stringify(input))
      assert.deepEqual(calls.order, [])
    }
  })

  it('54000 → limit・P0002 → gone・ほかの SQLSTATE と null → failed', async () => {
    const input = { token: TOKEN, nickname: 'a', action: 'cast', position: 0, googlePlaceId: GPID }
    assert.deepEqual(await runVoteSharedList(input, makeEnv({ vote: { ok: false, code: '54000' } }).env), { ok: false, reason: 'limit' })
    assert.deepEqual(await runVoteSharedList(input, makeEnv({ vote: { ok: false, code: 'P0002' } }).env), { ok: false, reason: 'gone' })
    for (const code of ['22023', '42501', '23505', null]) {
      assert.deepEqual(await runVoteSharedList(input, makeEnv({ vote: { ok: false, code } }).env), { ok: false, reason: 'failed' }, String(code))
    }
  })

  it('taken・missing は failed(E13・E14: 票を動かさない・失敗の知らせ)。cancel の no_place も failed', async () => {
    for (const [action, extra] of [
      ['cast', { position: 1, googlePlaceId: GPID }],
      ['change', { position: 1, googlePlaceId: GPID }],
      ['cancel', {}],
    ]) {
      for (const outcome of ['taken', 'missing']) {
        const { env } = makeEnv({ vote: { ok: true, outcome } })
        assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: 'a', action, ...extra }, env), { ok: false, reason: 'failed' }, `${action} ${outcome}`)
      }
    }
    const { env } = makeEnv({ vote: { ok: true, outcome: 'no_place' } })
    assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: 'a', action: 'cancel' }, env), { ok: false, reason: 'failed' })
  })

  it('place_changed・no_place は stale(cast・change: 画面に出ていた店が入れ替わった・外された。#388)', async () => {
    for (const action of ['cast', 'change']) {
      for (const outcome of ['place_changed', 'no_place']) {
        const { env } = makeEnv({ vote: { ok: true, outcome } })
        assert.deepEqual(
          await runVoteSharedList({ token: TOKEN, nickname: 'a', action, position: 1, googlePlaceId: GPID }, env),
          { ok: false, reason: 'stale' },
          `${action} ${outcome}`,
        )
      }
    }
  })

  it('cancel の place_changed は failed(cancel は店を照らさないので、返らない形は失敗)', async () => {
    const { env } = makeEnv({ vote: { ok: true, outcome: 'place_changed' } })
    assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: 'a', action: 'cancel' }, env), { ok: false, reason: 'failed' })
  })

  it('操作に合わない成功の文字は failed(cast が changed・cancel が cast など)', async () => {
    const cases = [
      ['cast', { position: 1, googlePlaceId: GPID }, 'changed'],
      ['cast', { position: 1, googlePlaceId: GPID }, 'cancelled'],
      ['change', { position: 1, googlePlaceId: GPID }, 'cast'],
      ['change', { position: 1, googlePlaceId: GPID }, 'cancelled'],
      ['cancel', {}, 'cast'],
      ['cancel', {}, 'changed'],
      ['cancel', {}, 'unchanged'],
    ]
    for (const [action, extra, outcome] of cases) {
      const { env } = makeEnv({ vote: { ok: true, outcome } })
      assert.deepEqual(await runVoteSharedList({ token: TOKEN, nickname: 'a', action, ...extra }, env), { ok: false, reason: 'failed' }, `${action} ${outcome}`)
    }
  })

  it('getVerifiedUser・cookie の口を持たない(env は openDb だけ)', async () => {
    assert.deepEqual(Object.keys(makeEnv().env), ['openDb'])
  })

  it('ソース: vote-core.ts は next・cookie・getVerifiedUser・console を使わず、値の import は shared の Zod だけ', () => {
    const src = readFileSync(new URL('../vote-core.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    assert.doesNotMatch(src, /cookies|getVerifiedUser|console\.|from 'next/)
    const imports = [...src.matchAll(/^import\s+(?!type\b)[^\n]*from\s+'([^']+)'/gm)].map((m) => m[1])
    assert.deepEqual(imports, ['@harema/shared/validations'])
  })
})
