// 公開ページの /login へのリンクを押した回数(GA4 のイベント 4 種・harema#452)。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { PUBLIC_ANALYTICS_PATHS } from '../site.ts'

const APP = fileURLToPath(new URL('../../app/', import.meta.url))
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const files = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) ? [p] : [] })

describe('/login へのリンクの印', () => {
  it('公開ページの /login へのリンクは 5 つで、全部が決まった名前の印を持つ', () => {
    const found = []
    for (const dir of ['_public', '(site)', 'en']) for (const f of files(join(APP, dir))) {
      for (const [tag] of readFileSync(f, 'utf8').matchAll(/<(?:Link|a)\b[^>]*href="\/login"[^>]*>/g)) found.push(`${f.slice(APP.length)} ${/data-ga-event="([^"]*)"/.exec(tag)?.[1]}`)
    }
    assert.deepEqual(found.sort(), ['_public/home-view.tsx click_login_header', '_public/home-view.tsx click_start_bottom', '_public/home-view.tsx click_start_header', '_public/home-view.tsx click_start_top', '_public/site-header.tsx click_login_header'])
  })
})

const src = read('../../app/_public/site-analytics.tsx')
const init = /const init = `([\s\S]*?)`\n/.exec(src)?.[1]?.replace('${id}', 'G-TEST000000').replace('${publicPaths}', JSON.stringify(PUBLIC_ANALYTICS_PATHS))

function page({ path = '/', marker = true } = {}) {
  assert.ok(init && !init.includes('${'), 'init の式を取り出せない')
  const on = []
  const state = { marker }
  const box = {
    URL, history: { pushState() {}, replaceState() {} }, location: { origin: 'https://harema.app', pathname: path }, addEventListener() {},
    document: { referrer: '', head: { appendChild() {} }, createElement: () => ({}), addEventListener: (t, f) => t === 'click' && on.push(f), querySelector: (q) => (q === '[data-ga-clicks]' && state.marker ? {} : null) },
  }
  box.window = box
  vm.createContext(box)
  const run = () => vm.runInContext(init, box)
  run()
  const click = (name) => { const a = name && { getAttribute: () => name }; for (const f of on) f({ target: { closest: (q) => (q === 'a[data-ga-event]' ? a : null) } }) }
  const events = () => Array.from(box.dataLayer, (a) => [...a]).filter((a) => a[0] === 'event')
  return { box, state, run, click, events }
}

describe('押した時の送り(ga4-init を動かす)', () => {
  it('印のあるリンクを押すと、名前だけのイベントが 1 件(URL・利用者の値を足さない)', () => {
    const p = page(); p.click('click_start_top')
    assert.deepEqual(p.events(), [['event', 'click_start_top']])
  })
  it('印の無い所を押しても送らない', () => { const p = page(); p.click(null); assert.deepEqual(p.events(), []) })
  it('session の cookie がある要求で描いた頁(目印が無い)では送らない。同じ文書のまま目印の無い頁へ移った後も送らない', () => {
    const a = page({ marker: false }); a.click('click_login_header'); assert.deepEqual(a.events(), [])
    const b = page(); b.state.marker = false; b.click('click_login_header'); assert.deepEqual(b.events(), [])
  })
  it('公開ページの外では送らない', () => {
    const p = page(); p.box.location.pathname = '/login'; p.box.history.pushState(); p.click('click_login_header')
    assert.deepEqual(p.events(), [])
  })
  it('初期化が 2 回動いても 1 押しは 1 件', () => { const p = page(); p.run(); p.click('click_start_bottom'); assert.equal(p.events().length, 1) })
})

describe('session の cookie の有無だけを見る', () => {
  it('目印は session の cookie が無い要求でだけ描く', () => {
    assert.match(src, /const signedIn = await hasSessionCookie\(\)/)
    assert.match(src, /\{signedIn \? null : <span hidden data-ga-clicks="" \/>\}/)
  })
  it('session-presence.ts は server-only で、値を取り出さない', () => {
    const s = read('../auth/session-presence.ts')
    assert.match(s, /^import 'server-only'$/m)
    assert.match(s, /return \(await cookies\(\)\)\.has\(SESSION_COOKIE_NAME\)/)
    assert.doesNotMatch(s, /\.get\(|getAll|\.value|openSession/)
  })
})
