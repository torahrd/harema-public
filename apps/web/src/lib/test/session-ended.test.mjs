// ログインが切れたと分かった時に `/login` へ移る関数(harema#484)。`window`・`document` の代役で動かす。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { SESSION_CHANGED_KEY, leaveToLogin, leaveToTop, tellOtherTabs } from '../session-ended.ts'
import { SESSION_NOTICE_KEY, takeSessionNotice } from '../session-notice.ts'

let log
let store
let listeners
const before = { window: globalThis.window, document: globalThis.document }

function fire(type, event = {}) {
  for (const listener of listeners.get(type) ?? []) listener(event)
}
const moves = () => log.filter((entry) => entry.startsWith('移る'))

beforeEach(() => {
  log = []
  store = new Map()
  listeners = new Map()
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        log.push(`印 ${key}`)
        store.set(key, value)
      },
      removeItem: (key) => void store.delete(key),
    },
    localStorage: {
      setItem: (key, value) => void log.push(`知らせる ${key} ${/^\d+$/.test(value) ? '時刻' : value}`),
      removeItem: (key) => void log.push(`消す ${key}`),
    },
    location: { replace: (to) => void log.push(`移る ${to}`) },
    addEventListener: (type, listener) => {
      log.push(`聞く ${type}`)
      listeners.set(type, [...(listeners.get(type) ?? []), listener])
    },
    removeEventListener: () => void log.push('外す'),
  }
  const style = {}
  Object.defineProperty(style, 'display', { set: (value) => void log.push(`隠す ${value}`) })
  globalThis.document = { body: { style } }
})
afterEach(() => {
  Object.assign(globalThis, before)
})

describe('leaveToLogin', () => {
  it('印 → 隠す → 聞き手 2 つ → /login へ移る、の順。印は 1 回読める', () => {
    leaveToLogin()
    assert.deepEqual(log, [`印 ${SESSION_NOTICE_KEY}`, '隠す none', '聞く popstate', '聞く pageshow', '移る /login'])
    assert.equal(takeSessionNotice(), true)
  })
  it('届くまでの間に戻るたび、もう 1 度移る(聞き手を外さない)', () => {
    leaveToLogin()
    fire('popstate')
    fire('popstate')
    assert.deepEqual(moves(), ['移る /login', '移る /login', '移る /login'])
    assert.ok(!log.includes('外す'))
  })
  it('控えから戻った時だけ移る(初めの pageshow では移らない)', () => {
    leaveToLogin()
    fire('pageshow', { persisted: false })
    assert.equal(moves().length, 1)
    fire('pageshow', { persisted: true })
    assert.equal(moves().length, 2)
  })
  it('保存が使えなくても移る', () => {
    globalThis.window.sessionStorage.setItem = () => {
      throw new Error('SecurityError')
    }
    leaveToLogin()
    assert.deepEqual(moves(), ['移る /login'])
  })
  it('2 回呼んでも、行き先は /login だけ', () => {
    leaveToLogin()
    leaveToLogin()
    fire('popstate')
    assert.deepEqual([...new Set(moves())], ['移る /login'])
  })
})

describe('leaveToTop', () => {
  it('ほかのタブに知らせてから、印を置かずに隠し、トップページへ移る。届くまでの間に戻っても、もう 1 度移る', () => {
    leaveToTop()
    assert.deepEqual(log, [`知らせる ${SESSION_CHANGED_KEY} 時刻`, `消す ${SESSION_CHANGED_KEY}`, '隠す none', '聞く popstate', '聞く pageshow', '移る /'])
    fire('popstate')
    fire('pageshow', { persisted: true })
    assert.deepEqual(moves(), ['移る /', '移る /', '移る /'])
    assert.equal(takeSessionNotice(), false)
  })
})

describe('tellOtherTabs', () => {
  it('保存が使えなくても投げない(トップページへは移る)', () => {
    globalThis.window.localStorage.setItem = () => {
      throw new Error('SecurityError')
    }
    assert.doesNotThrow(tellOtherTabs)
    leaveToTop()
    assert.deepEqual(moves(), ['移る /'])
  })
  it('呼ぶ所は、leaveToTop() と、ログインが済んで移る直前の 2 つだけ(leaveToLogin() から呼ぶと、タブどうしの読み直しが続く)', () => {
    const root = new URL('../../', import.meta.url)
    const calls = readdirSync(root, { recursive: true })
      .filter((path) => /\.tsx?$/.test(path))
      .flatMap((path) => readFileSync(new URL(path, root), 'utf8').split('\n').filter((line) => /^\s*tellOtherTabs\(\)/.test(line)).map(() => path))
    assert.deepEqual(calls.toSorted(), ['app/login/login-form.tsx', 'lib/session-ended.ts'])
    assert.match(readFileSync(new URL('lib/session-ended.ts', root), 'utf8'), /function leaveToTop\(\): void \{\n  tellOtherTabs\(\)\n/)
    assert.match(readFileSync(new URL('app/login/login-form.tsx', root), 'utf8'), /tellOtherTabs\(\)\n\s*window\.location\.replace\(outcome\.next\)/)
  })
})
