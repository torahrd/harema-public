// 応答のセキュリティヘッダー(security-headers の単位・harema#152)の単体テスト(T1)。
// 値(`lib/security/headers.ts`)・配線(next.config.ts・proxy.ts・root-shell.tsx・site-analytics.tsx)を文字で照らす。
// 応答そのものの確かめ(ヘッダーがちょうど 1 つ・nonce が要求ごとに違う・HTML の script が全部 nonce を持つ)は、
// 画面の検査 `tools/line-metrics/src/csp-check.ts`(`bash tools/line-metrics/scripts/screen-check.sh csp`)が next start に当てて行う。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import {
  FIXED_CSP,
  FIXED_CSP_SOURCES,
  FIXED_SECURITY_HEADERS,
  buildContentSecurityPolicy,
  loopbackHttpOrigin,
} from '../security/headers.ts'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')

/** CSP の文を directive ごとの語の配列にする。 */
function parse(csp) {
  const out = new Map()
  for (const part of csp.split(';')) {
    const words = part.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) continue
    const [name, ...sources] = words
    assert.ok(!out.has(name), `directive が重複: ${name}`)
    out.set(name, sources)
  }
  return out
}

const NONCE = 'dGVzdC1ub25jZQ=='
const prod = (extra = {}) =>
  parse(buildContentSecurityPolicy({ nonce: NONCE, isDev: false, firebaseAuthDomain: 'harema-test.firebaseapp.com', ...extra }))

describe('nonce つきの CSP(本番の形)', () => {
  it('script-src は self・nonce・strict-dynamic・wasm-unsafe-eval だけ(unsafe-inline・unsafe-eval・https: を持たない)', () => {
    assert.deepEqual(prod().get('script-src'), ["'self'", `'nonce-${NONCE}'`, "'strict-dynamic'", "'wasm-unsafe-eval'"])
  })
  it("default-src 'none'・object-src 'none'・frame-ancestors 'none'・base-uri・form-action がある", () => {
    const csp = prod()
    assert.deepEqual(csp.get('default-src'), ["'none'"])
    assert.deepEqual(csp.get('object-src'), ["'none'"])
    assert.deepEqual(csp.get('frame-ancestors'), ["'none'"])
    assert.deepEqual(csp.get('base-uri'), ["'self'"])
    assert.deepEqual(csp.get('form-action'), ["'self'"])
  })
  it('style-src だけが unsafe-inline を持つ(SSR の style 属性に nonce が効かないため)', () => {
    const csp = prod()
    assert.ok(csp.get('style-src').includes("'unsafe-inline'"))
    for (const [name, sources] of csp) if (name !== 'style-src') assert.ok(!sources.includes("'unsafe-inline'"), name)
  })
  it('どの directive にも unsafe-eval・data: の script が無く、wasm-unsafe-eval は script-src だけ(地図の部品の WebAssembly)', () => {
    for (const [name, sources] of prod()) {
      assert.ok(!sources.includes("'unsafe-eval'"), name)
      if (name !== 'script-src') assert.ok(!sources.includes("'wasm-unsafe-eval'"), name)
    }
  })
  it('frame-src は共有リンクの Maps Embed の https://www.google.com と、渡した authDomain の https:// だけ(emulator の origin は渡した時だけ)', () => {
    assert.deepEqual(prod().get('frame-src'), ['https://www.google.com', 'https://harema-test.firebaseapp.com'])
    assert.ok(!prod().get('connect-src').some((s) => s.startsWith('http://')))
    const withEmu = prod({ firebaseAuthEmulatorOrigin: 'http://127.0.0.1:9099' })
    assert.deepEqual(withEmu.get('frame-src'), ['https://www.google.com', 'https://harema-test.firebaseapp.com', 'http://127.0.0.1:9099'])
    assert.ok(withEmu.get('connect-src').includes('http://127.0.0.1:9099'))
  })
  it('authDomain が host の形でない時は frame-src に authDomain を入れない(Maps Embed の https://www.google.com だけが残る・directive を壊させない)', () => {
    for (const bad of ['', 'a.com; script-src *', 'a b', 'https://a.com', "a.com'"]) {
      const csp = parse(buildContentSecurityPolicy({ nonce: NONCE, isDev: false, firebaseAuthDomain: bad }))
      assert.deepEqual(csp.get('frame-src'), ['https://www.google.com'], bad)
      assert.deepEqual(csp.get('script-src'), ["'self'", `'nonce-${NONCE}'`, "'strict-dynamic'", "'wasm-unsafe-eval'"], bad)
    }
  })
  it('Maps・GA4・Firebase の出どころがある(地図・解析・ログインを止めない)', () => {
    const csp = prod()
    assert.ok(csp.get('connect-src').includes('https://*.googleapis.com'))
    assert.ok(csp.get('img-src').includes('https://*.gstatic.com'))
    assert.ok(csp.get('img-src').includes('https://*.googleusercontent.com'))
    assert.ok(csp.get('img-src').includes('https://*.google-analytics.com'))
    assert.ok(csp.get('connect-src').includes('https://*.google-analytics.com'))
    assert.ok(csp.get('style-src').includes('https://fonts.googleapis.com'))
    assert.ok(csp.get('font-src').includes('https://fonts.gstatic.com'))
    assert.deepEqual(csp.get('worker-src'), ['blob:'])
    assert.deepEqual(csp.get('manifest-src'), ["'self'"])
  })
  it("isDev の時だけ script-src に 'unsafe-eval'(next dev の React のデバッグ用)", () => {
    const dev = parse(buildContentSecurityPolicy({ nonce: NONCE, isDev: true, firebaseAuthDomain: 'x.example' }))
    assert.deepEqual(dev.get('script-src'), ["'self'", `'nonce-${NONCE}'`, "'strict-dynamic'", "'wasm-unsafe-eval'", "'unsafe-eval'"])
  })
  it('文に改行・nonce の重複が無い(ヘッダーの値として 1 行)', () => {
    const text = buildContentSecurityPolicy({ nonce: NONCE, isDev: false, firebaseAuthDomain: 'x.example' })
    assert.doesNotMatch(text, /[\r\n]/)
    assert.equal(text.split(`'nonce-${NONCE}'`).length, 2)
  })
})

describe('loopbackHttpOrigin(local の発行の口)', () => {
  it('loopback の http だけを origin にする', () => {
    assert.equal(loopbackHttpOrigin('http://127.0.0.1:9099'), 'http://127.0.0.1:9099')
    assert.equal(loopbackHttpOrigin('http://localhost:9099/x'), 'http://localhost:9099')
    for (const v of [undefined, '', 'https://127.0.0.1:9099', 'http://evil.example', 'not a url']) assert.equal(loopbackHttpOrigin(v), undefined, String(v))
  })
})

describe('固定のヘッダー(HSTS を含む 5 つ)と固定の CSP', () => {
  it('値が計画(PLAN §2.3)と一致する', () => {
    assert.deepEqual(FIXED_SECURITY_HEADERS, [
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'accelerometer=(), camera=(), geolocation=(self), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
      },
    ])
  })
  it('HSTS は 2 年・includeSubDomains で、preload を付けない(取り消しに時間がかかるため)', () => {
    const hsts = FIXED_SECURITY_HEADERS.filter((h) => h.key === 'Strict-Transport-Security')
    assert.equal(hsts.length, 1)
    assert.match(hsts[0].value, /^max-age=63072000; includeSubDomains$/)
    assert.doesNotMatch(hsts[0].value, /preload/)
  })
  it('Permissions-Policy は現在地(geolocation=(self))を止めない', () => {
    const pp = FIXED_SECURITY_HEADERS.find((h) => h.key === 'Permissions-Policy').value
    assert.match(pp, /geolocation=\(self\)/)
  })
  it("固定の CSP は default-src 'none'・frame-ancestors 'none'・base-uri 'none'・form-action 'none'", () => {
    assert.equal(FIXED_CSP, "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    assert.doesNotMatch(FIXED_CSP, /unsafe|script-src/)
  })
  it('固定の CSP の道は proxy の matcher が外す道のうち HTML を返しうる所で、nonce の CSP の道と重ならない', () => {
    // matcher の除外は前方一致で、`favicon.ico` の `.` は任意の 1 字・画像の除外は拡張子の前が空でも当たる。source も同じ範囲に当てる(続きのある道の 404 にも固定の CSP が付く)。
    assert.deepEqual(
      [...FIXED_CSP_SOURCES],
      [
        '/:rest(.*\\.(?:svg|png|jpg|jpeg|gif|webp))',
        '/:rest(favicon.ico.*)',
        '/auth/session:rest(.*)',
        '/api/mobile/:path*',
        '/_next/static:rest(.*)',
      ],
    )
    const matcher = read('../../proxy.ts').match(/matcher: \[\s*(?:\/\*[\s\S]*?\*\/)?\s*'([^']+)'/)[1]
    for (const excluded of ['_next/static', '_next/image', 'favicon.ico', 'auth/session', 'api/mobile/']) assert.ok(matcher.includes(excluded), excluded)
  })
})

describe('配線', () => {
  it('next.config.ts は poweredByHeader: false と headers() を持ち、headers.ts の値を使う', () => {
    const cfg = read('../../../next.config.ts')
    assert.match(cfg, /poweredByHeader: false/)
    assert.match(cfg, /async headers\(\)/)
    assert.match(cfg, /from "\.\/src\/lib\/security\/headers"/)
    assert.match(cfg, /source: "\/:path\*", headers: \[\.\.\.FIXED_SECURITY_HEADERS\]/)
    assert.match(cfg, /FIXED_CSP_SOURCES\.map/)
    assert.doesNotMatch(cfg, /unsafe-eval/)
  })
  it('proxy.ts の matcher の文字列は今のまま(変えない)', () => {
    const src = read('../../proxy.ts')
    assert.ok(
      src.includes(`'/((?!_next/static|_next/image|favicon.ico|auth/session|api/mobile/|.*\\\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',`),
      'matcher が変わっている',
    )
  })
  it('proxy.ts は要求ごとに nonce を作り、要求と応答に CSP を載せる(固定の nonce・isDev の直書きをしない)', () => {
    const src = read('../../proxy.ts')
    assert.match(src, /crypto\.randomUUID\(\)/)
    assert.match(src, /request\.headers\.set\('x-nonce', nonce\)/)
    assert.match(src, /request\.headers\.set\('Content-Security-Policy', csp\)/)
    assert.match(src, /response\.headers\.set\('Content-Security-Policy', csp\)/)
    assert.match(src, /isDev: isDevBuild/)
    assert.match(src, /await updateSession\(request\)/)
  })
  it('RootShell と SiteAnalytics は nonce を付ける', () => {
    const shell = read('../../app/_shell/root-shell.tsx')
    assert.match(shell, /export async function RootShell/)
    assert.match(shell, /<script nonce=\{nonce\} /)
    const ga = read('../../app/_public/site-analytics.tsx')
    assert.match(ga, /export async function SiteAnalytics/)
    assert.match(ga, /import \{ requestNonce \} from '@\/lib\/security\/nonce'/)
    assert.match(ga, /<Script id="ga4-init" strategy="afterInteractive" nonce=\{nonce\}>/)
  })
  it('SiteAnalytics は同じ origin の前の頁の URL を Google へ渡さない(page_referrer を config に渡す)', () => {
    const ga = read('../../app/_public/site-analytics.tsx')
    assert.match(ga, /gtag\('config',id,\{page_referrer:ref\}\)/)
    assert.doesNotMatch(ga, /gtag\('config',id\);/)
  })
  it('page_referrer の値: 同じ origin の公開ページの外は origin だけ・公開ページと別の origin はそのまま', () => {
    const ga = read('../../app/_public/site-analytics.tsx')
    const snippet = /^var ref='';try\{.*\}catch\(e\)\{\}$/m.exec(ga)?.[0]
    assert.ok(snippet, 'referrer の式が見つからない')
    const run = (referrer) => {
      const sandbox = { URL, document: { referrer }, location: { origin: 'https://harema.app' }, pub: ['/', '/terms', '/privacy'] }
      vm.runInNewContext(`${snippet}\nresult = ref`, sandbox)
      return sandbox.result
    }
    // 公開ページの一覧の外(ログインの後の画面・共有のリンク)は origin だけ(末尾の / 付き)
    assert.equal(run('https://harema.app/map?list=11111111-2222-3333-4444-555555555555'), 'https://harema.app/')
    assert.equal(run('https://harema.app/s/abcdEFGH'), 'https://harema.app/')
    assert.equal(run('https://harema.app/places/xyz'), 'https://harema.app/')
    // 公開ページ(一覧の中)の referrer は URL のまま
    assert.equal(run('https://harema.app/terms'), 'https://harema.app/terms')
    assert.equal(run('https://harema.app/'), 'https://harema.app/')
    // 別の origin はそのまま
    assert.equal(run('https://www.google.com/search?q=harema'), 'https://www.google.com/search?q=harema')
    assert.equal(run('https://evil.harema.app/map?list=x'), 'https://evil.harema.app/map?list=x')
    // referrer が無い・読めない値は空(何も渡さない)
    assert.equal(run(''), '')
    assert.equal(run('not a url'), '')
  })
  it('instrumentation-client.ts が zod の jitless を設定する(new Function の試しが CSP の違反を出さない)', () => {
    const src = read('../../instrumentation-client.ts')
    assert.match(src, /import \{ z \} from 'zod'/)
    assert.match(src, /^z\.config\(\{ jitless: true \}\)$/m)
  })
  it('nonce の読み口は server-only で、x-nonce を headers() から読む', () => {
    const src = read('../security/nonce.ts')
    assert.match(src, /import 'server-only'/)
    assert.match(src, /\(await headers\(\)\)\.get\('x-nonce'\)/)
  })
  // (app) の頁は、殻(RootShell)が前から nonce を読むので、layout が読んでも描画の種類は変わらない。
  it('requestNonce を読むのは RootShell・SiteAnalytics・(app) の layout だけ(ほかの描画が要求を読む口にしない)', () => {
    const app = new URL('../../app/', import.meta.url)
    const users = []
    const walk = (dir) => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const path = new URL(ent.name + (ent.isDirectory() ? '/' : ''), dir)
        if (ent.isDirectory()) walk(path)
        else if (/\.(ts|tsx)$/.test(ent.name) && /requestNonce/.test(readFileSync(path, 'utf8'))) users.push(decodeURIComponent(path.pathname.slice(app.pathname.length)))
      }
    }
    walk(app)
    assert.deepEqual(users.sort(), ['(app)/layout.tsx', '_public/site-analytics.tsx', '_shell/root-shell.tsx'])
  })
})
