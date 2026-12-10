// ログインが無効と分かってログイン画面へ送る時の合図(sessionStorage・1 回だけ・60 秒で無効)。単位 web-session-notice の U-6〜U-10。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  SESSION_NOTICE_KEY,
  SESSION_NOTICE_MAX_AGE_MS,
  holdSessionNotice,
  markSessionNotice,
  releaseSessionNotice,
  sessionNoticeHeld,
  takeSessionNotice,
} from '../session-notice.ts'
import { LP_NOTICE_KEY } from '../lp-notice.ts'

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  }
}
const NOW = 1_000_000

describe('合図(置く・読む)', () => {
  it('U-6 置いて読むと true・鍵は消える・2 回目は false。鍵は LP の合図と別', () => {
    const s = fakeStorage()
    markSessionNotice(() => s, NOW)
    assert.ok(s.m.has(SESSION_NOTICE_KEY))
    assert.notEqual(SESSION_NOTICE_KEY, LP_NOTICE_KEY)
    assert.equal(takeSessionNotice(() => s, NOW + 1000), true)
    assert.equal(s.m.has(SESSION_NOTICE_KEY), false)
    assert.equal(takeSessionNotice(() => s, NOW + 1000), false)
  })

  it('U-6 値は置いた時刻だけ(利用者を識別する物・URL を入れない)', () => {
    const s = fakeStorage()
    markSessionNotice(() => s, NOW)
    assert.deepEqual(JSON.parse(s.m.get(SESSION_NOTICE_KEY)), { t: NOW })
  })

  it('U-7 60 秒ちょうどは有効・60 秒と 1 ミリ秒を過ぎた物・時刻が先の物・形が違う物は false で、鍵は消える', () => {
    const ok = fakeStorage({ [SESSION_NOTICE_KEY]: JSON.stringify({ t: NOW - SESSION_NOTICE_MAX_AGE_MS }) })
    assert.equal(takeSessionNotice(() => ok, NOW), true)
    const bad = [
      JSON.stringify({ t: NOW - SESSION_NOTICE_MAX_AGE_MS - 1 }),
      JSON.stringify({ t: NOW + 1 }),
      'not json',
      'null',
      '"x"',
      '[]',
      '{}',
      JSON.stringify({ t: 'x' }),
      JSON.stringify({ t: null }),
    ]
    for (const raw of bad) {
      const s = fakeStorage({ [SESSION_NOTICE_KEY]: raw })
      assert.equal(takeSessionNotice(() => s, NOW), false, raw)
      assert.equal(s.m.has(SESSION_NOTICE_KEY), false, `${raw} の鍵が残っている`)
    }
  })

  it('U-8 何も置かずに読むと false', () => {
    assert.equal(takeSessionNotice(() => fakeStorage(), NOW), false)
  })

  it('U-9 保存が例外を投げても、置く・読むは投げない。読むは false', () => {
    const boom = () => {
      throw new Error('storage disabled')
    }
    assert.doesNotThrow(() => markSessionNotice(boom, NOW))
    assert.equal(takeSessionNotice(boom, NOW), false)
    const readOnlyBroken = {
      getItem: () => JSON.stringify({ t: NOW }),
      setItem: boom,
      removeItem: boom,
    }
    assert.doesNotThrow(() => markSessionNotice(() => readOnlyBroken, NOW))
    // 消せなくても、読めた結果は判定する
    assert.equal(takeSessionNotice(() => readOnlyBroken, NOW), true)
  })

  it('LP の合図には触れない(同じ保存でも別の鍵)', () => {
    const s = fakeStorage({ [LP_NOTICE_KEY]: JSON.stringify({ k: 'logout', t: NOW }) })
    assert.equal(takeSessionNotice(() => s, NOW), false)
    assert.ok(s.m.has(LP_NOTICE_KEY))
  })
})

describe('「置かない」の印(メモリだけ)', () => {
  it('U-10 hold の後 +1 秒は真・+60001 ミリ秒は偽・release の後は偽。保存領域(window)に触れない', () => {
    assert.equal(typeof globalThis.window, 'undefined')
    releaseSessionNotice()
    assert.equal(sessionNoticeHeld(NOW), false)
    holdSessionNotice(NOW)
    assert.equal(sessionNoticeHeld(NOW + 1000), true)
    assert.equal(sessionNoticeHeld(NOW + SESSION_NOTICE_MAX_AGE_MS + 1), false)
    holdSessionNotice(NOW)
    releaseSessionNotice()
    assert.equal(sessionNoticeHeld(NOW + 1000), false)
  })

  it('U-10 hold・release・held の本文は保存領域を読まない・書かない', () => {
    const src = readFileSync(new URL('../session-notice.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')
    const tail = src.slice(src.indexOf('let heldAt'))
    assert.doesNotMatch(tail, /Storage|window|document|cookie/)
  })
})
