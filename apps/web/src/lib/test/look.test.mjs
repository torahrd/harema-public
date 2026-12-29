// 外観の選びの script(lib/look.ts)。値は架空。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import { THEME_COLOR } from '../../app/theme-color.ts'
import { LOOK_HEAD_SCRIPT, LOOK_SCRIPT } from '../look.ts'

const LIGHT = '(prefers-color-scheme: light)'
const DARK = '(prefers-color-scheme: dark)'
const media = (text) => ({ media: { mediaText: text } })
const nested = (...rules) => ({ cssRules: rules })
const meta = (text) => {
  const attrs = { media: text }
  return { getAttribute: (name) => attrs[name] ?? null, setAttribute: (name, value) => (attrs[name] = value) }
}

/** `<html>` の style の代わり(`--` の値だけを別に持つ)。 */
function rootStyle() {
  const vars = new Map()
  return { vars, setProperty: (name, value) => vars.set(name, value), removeProperty: (name) => void vars.delete(name) }
}

/** head と body の頭で script を走らせた後の頁(要る所だけの偽の DOM)。`early` は、body の script の前の地の色。 */
function page({ stored, sheets = [], metas = [], storage = true } = {}) {
  const kept = new Map(stored === undefined ? [] : [['harema:look', stored]])
  const listeners = []
  const observers = []
  const document = {
    head: {},
    documentElement: { style: rootStyle() },
    styleSheets: sheets,
    querySelectorAll: () => metas,
    addEventListener: (type, run, capture) => listeners.push({ type, run, capture }),
  }
  const window = {}
  const store = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => kept.set(key, value),
    removeItem: (key) => kept.delete(key),
  }
  Object.defineProperty(window, 'localStorage', {
    get: () => {
      if (!storage) throw new Error('blocked')
      return store
    },
  })
  class MutationObserver {
    constructor(run) {
      this.run = run
    }
    observe(target, options) {
      observers.push({ target, options, run: this.run })
    }
  }
  vm.runInNewContext(LOOK_HEAD_SCRIPT, { document, window })
  const early = document.documentElement.style.vars.get('--bg')
  vm.runInNewContext(LOOK_SCRIPT, { document, window, MutationObserver })
  return {
    early,
    ground: () => document.documentElement.style.vars.get('--bg'),
    kept,
    document,
    look: window.__haremaLook,
    load: (nodeName) => {
      for (const { type, run, capture } of listeners) if (type === 'load' && capture === true) run({ target: { nodeName } })
    },
    headChanged: () => {
      for (const { target, options, run } of observers) if (target === document.head && options.childList) run([])
    },
  }
}
const text = (rule) => rule.media.mediaText

describe('外観の選び × 端末の明暗の決まり', () => {
  for (const [stored, light, dark, scheme] of [
    [undefined, LIGHT, DARK, ''],
    ['light', 'all', 'not all', 'light'],
    ['dark', 'not all', 'all', 'dark'],
    ['知らない値', LIGHT, DARK, ''],
  ]) {
    it(`${stored ?? '選んでいない'}: 明の決まり「${light}」・暗の決まり「${dark}」`, () => {
      const rules = [media(LIGHT), media(DARK), media('(max-width: 359px)')]
      const metas = [meta(LIGHT), meta(DARK)]
      const { document } = page({ stored, sheets: [{ cssRules: [rules[0], nested(rules[1]), rules[2]] }], metas })
      assert.deepEqual(rules.map(text), [light, dark, '(max-width: 359px)'])
      assert.deepEqual(metas.map((one) => one.getAttribute('media')), [light, dark])
      assert.equal(document.documentElement.style.colorScheme ?? '', scheme)
    })
  }
  it('選んでいない人の CSS と meta は読みもしない', () => {
    const { document } = page({
      sheets: [{ get cssRules() { return assert.fail('読んだ') } }],
    })
    assert.equal(document.documentElement.style.colorScheme, undefined)
  })
})

describe('選び直す', () => {
  it('すぐ替わり、この端末に残る。「端末と同じ」に戻すと元の条件に戻り、残した値も消える', () => {
    const rule = media(DARK)
    const bar = meta(LIGHT)
    const { look, kept, document } = page({ sheets: [{ cssRules: [rule] }], metas: [bar] })
    look.set('dark')
    assert.deepEqual([text(rule), bar.getAttribute('media'), kept.get('harema:look')], ['all', 'not all', 'dark'])
    look.set('light')
    assert.deepEqual([text(rule), bar.getAttribute('media'), look.value], ['not all', 'all', 'light'])
    look.set('system')
    assert.deepEqual([text(rule), bar.getAttribute('media'), kept.has('harema:look')], [DARK, LIGHT, false])
    assert.equal(document.documentElement.style.colorScheme, '')
  })
  it('端末に残せない時も、開いている間は替わる', () => {
    const rule = media(DARK)
    const { look } = page({ storage: false, sheets: [{ cssRules: [rule] }] })
    assert.equal(look.value, 'system')
    look.set('dark')
    assert.equal(text(rule), 'all')
  })
})

describe('描き始めの地の色(head)', () => {
  const DOM = () => ({ sheets: [{ cssRules: [media(LIGHT), media(DARK)] }] })
  for (const [stored, color] of [
    ['light', THEME_COLOR.light],
    ['dark', THEME_COLOR.dark],
    [undefined, undefined],
    ['system', undefined],
    ['知らない値', undefined],
  ]) {
    it(`${stored ?? '選んでいない'}: ${color ?? '入れない'}。body の script の後には残らない`, () => {
      const { early, ground } = page({ stored, ...DOM() })
      assert.equal(early, color)
      assert.equal(ground(), undefined)
    })
  }
  it('CSS の明暗を書き換えた後に外す', () => {
    let atRewrite
    const probe = { media: { get mediaText() { return DARK }, set mediaText(_) { atRewrite = one.style.vars.get('--bg') } } }
    const one = { style: rootStyle() }
    const window = { localStorage: { getItem: () => 'dark' } }
    const document = { head: {}, documentElement: one, styleSheets: [{ cssRules: [probe] }], querySelectorAll: () => [], addEventListener() {} }
    vm.runInNewContext(LOOK_HEAD_SCRIPT, { document, window })
    vm.runInNewContext(LOOK_SCRIPT, { document, window, MutationObserver: class { observe() {} } })
    assert.equal(atRewrite, THEME_COLOR.dark)
    assert.equal(one.style.vars.has('--bg'), false)
  })
  it('「端末と同じ」に戻した時も残らない・保存が読めない時は入れない', () => {
    const { look, ground, document } = page({ stored: 'dark', ...DOM() })
    document.documentElement.style.setProperty('--bg', 'x')
    look.set('system')
    assert.equal(ground(), undefined)
    assert.equal(page({ storage: false }).early, undefined)
  })
  it('色は globals.css の地の色と同じ。`<html>` と `<body>` の両方が `--bg` を塗る', () => {
    const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8')
    const colors = [...css.matchAll(/--bg:\s*(#[0-9a-f]{6})/gi)].map(([, hex]) => hex.toUpperCase())
    assert.deepEqual([...new Set(colors)].sort(), [THEME_COLOR.dark, THEME_COLOR.light].sort())
    assert.match(css, /html, body \{\s*background: var\(--bg\);/)
  })
})

describe('後から届いた物', () => {
  it('後から来た CSS にも当たる(読めない CSS は飛ばす)', () => {
    const sheets = [{ get cssRules() { throw new Error('別の配信元') } }]
    const { load } = page({ stored: 'dark', sheets })
    const rule = media(DARK)
    sheets.push({ cssRules: [rule] })
    load('IMG')
    assert.equal(text(rule), DARK)
    load('LINK')
    assert.equal(text(rule), 'all')
  })
  it('後から入った meta にも当たる', () => {
    const metas = []
    const { headChanged } = page({ stored: 'light', metas })
    metas.push(meta(LIGHT), meta(DARK))
    headChanged()
    assert.deepEqual(metas.map((one) => one.getAttribute('media')), ['all', 'not all'])
  })
})

describe('配線', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  it('外観の script を渡すのは (app) の layout だけ(LP と規約の頁は端末の色のまま)', () => {
    assert.match(read('../../app/(app)/layout.tsx'), /lookScript=\{LOOK_SCRIPT\}/)
    for (const path of ['../../app/(site)/layout.tsx', '../../app/en/layout.tsx']) assert.doesNotMatch(read(path), /look/i)
  })
  it('RootShell は、渡された時だけ nonce を付けて body の頭で走らせる', () => {
    const shell = read('../../app/_shell/root-shell.tsx')
    assert.match(shell, /\{lookScript !== undefined && <script nonce=\{nonce\} dangerouslySetInnerHTML=\{\{ __html: lookScript \}\} \/>\}\s*<div className="edge-tint/)
    assert.match(shell, /suppressHydrationWarning=\{lookScript !== undefined\}/)
  })
  it('head の script も、渡された時だけ nonce を付けて body より前に置く', () => {
    const shell = read('../../app/_shell/root-shell.tsx')
    assert.match(shell, /\{lookScript !== undefined && \(\s*<head>\s*<script nonce=\{nonce\} dangerouslySetInnerHTML=\{\{ __html: LOOK_HEAD_SCRIPT \}\} \/>\s*<\/head>\s*\)\}\s*<body /)
  })
  it('CSS の明暗の条件は、どれも単独で書いてある(ほかの条件と組むと、選びが当たらない)', () => {
    const app = new URL('../../app/', import.meta.url)
    const files = readdirSync(app, { recursive: true }).filter((path) => path.endsWith('.css'))
    assert.ok(files.includes('globals.css'))
    for (const path of files) {
      const source = readFileSync(new URL(path, app), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const [line] of source.matchAll(/@media[^{]*prefers-color-scheme[^{]*/g)) {
        assert.match(line.trim(), /^@media \(prefers-color-scheme: (light|dark)\)$/, path)
      }
    }
  })
  it('明暗を JS で引く所(ピン・地図・Google の印)も選びに従う', () => {
    assert.match(read('../../app/map/use-color-scheme.ts'), /if \(look !== 'system'\) return look/)
    for (const path of ['map/map-screen.tsx', 'saved/saved-list-map.tsx']) {
      assert.match(read(`../../app/${path}`), /colorScheme=\{mapColorScheme\}/)
    }
    assert.match(read('../../app/map/use-color-scheme.ts'), /return look === 'system' \? QUERY : look === 'dark' \? 'all' : 'not all'/)
    for (const path of ['saved/google-attribution.tsx', 'memo/ui/memo-google.tsx']) {
      const source = read(`../../app/${path}`)
      assert.match(source, /const darkMedia = useDarkMedia\(\)/, path)
      assert.match(source, /<source media=\{darkMedia\}/, path)
    }
  })
  it('`<source>` に端末の明暗の条件を直に書くのは LP(`_public/`)だけ(直に書くと、選びが当たらない)', () => {
    const app = new URL('../../app/', import.meta.url)
    const files = readdirSync(app, { recursive: true }).filter((path) => path.endsWith('.tsx'))
    const direct = files.filter((path) => /<source\b[^>]*prefers-color-scheme/.test(readFileSync(new URL(path, app), 'utf8')))
    assert.ok(direct.includes('_public/home-view.tsx'))
    assert.deepEqual(direct.filter((path) => !path.startsWith('_public/')), [])
  })
})
