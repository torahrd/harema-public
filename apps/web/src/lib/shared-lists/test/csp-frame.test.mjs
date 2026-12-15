// W-8: CSP の frame-src に https://www.google.com(共有リンクの見る画面の Maps Embed の iframe)がある。
// 文字列の在否ではなく、proxy が使う `buildContentSecurityPolicy` の出力の frame-src の項を照らす。
// 取り決め: CSP は proxy が出し、出どころは `apps/web/src/lib/security/headers.ts` の表(next.config.ts は探さない)。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildContentSecurityPolicy } from '../../security/headers.ts'

const NONCE = 'dGVzdC1ub25jZQ=='

/** CSP の文から frame-src の語の配列を取る(無ければ null)。 */
function frameSrc(csp) {
  for (const part of csp.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean)
    if (name === 'frame-src') return sources
  }
  return null
}

describe('W-8 CSP の frame-src', () => {
  it('本番の形(authDomain あり)の frame-src に https://www.google.com がある', () => {
    const csp = buildContentSecurityPolicy({ nonce: NONCE, isDev: false, firebaseAuthDomain: 'harema-test.firebaseapp.com' })
    assert.ok(frameSrc(csp)?.includes('https://www.google.com'), 'frame-src に https://www.google.com')
  })
  it('authDomain が使えない形・emulator あり・開発でも https://www.google.com が残る(frame-src が消えない)', () => {
    for (const opts of [
      { firebaseAuthDomain: '' },
      { firebaseAuthDomain: 'a.com; script-src *' },
      { firebaseAuthDomain: 'harema-test.firebaseapp.com', firebaseAuthEmulatorOrigin: 'http://127.0.0.1:9099' },
      { firebaseAuthDomain: 'harema-test.firebaseapp.com', isDev: true },
    ]) {
      const csp = buildContentSecurityPolicy({ nonce: NONCE, isDev: false, ...opts })
      assert.ok(frameSrc(csp)?.includes('https://www.google.com'), JSON.stringify(opts))
    }
  })
  it('frame-src に google.com の全 subdomain(https://*.google.com)や http: は入れない(Embed の host だけ)', () => {
    const csp = buildContentSecurityPolicy({ nonce: NONCE, isDev: false, firebaseAuthDomain: 'harema-test.firebaseapp.com' })
    const sources = frameSrc(csp) ?? []
    assert.ok(!sources.includes('https://*.google.com'))
    assert.ok(!sources.some((s) => s.startsWith('http:')))
  })
})
