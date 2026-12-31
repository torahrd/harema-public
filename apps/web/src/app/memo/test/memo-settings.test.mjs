// メモの「設定」の行と、メニューと同じログアウトの処理。実行: `pnpm --filter web test`
// 画面と hook は本物を動かす。React の描画・Next.js・往復・窓の外の部品だけを、小さな代わりに替える。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { beforeEach, describe, it } from 'node:test'
import ts from 'typescript'
import { en, ja } from '../../../../../../packages/shared/i18n/index.ts'
import { settingsGroups } from '../../../../../../packages/shared/memo/index.ts'

/** 代わりの部品が読み書きする所。 */
const h = (globalThis.__settingsTest = { log: [], slots: [], at: 0, layouts: [], app: {}, locale: 'ja' })
/** 窓で受けている物。 */
const heard = new Map()
globalThis.window = {
  addEventListener: (type, run) => heard.set(type, run),
  removeEventListener: (type) => heard.delete(type),
}

const REACT = `
const h = globalThis.__settingsTest
export function useState(init) {
  const i = h.at++
  if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? init() : init
  return [h.slots[i], (next) => { h.slots[i] = typeof next === 'function' ? next(h.slots[i]) : next }]
}
export function useRef(value) { const i = h.at++; if (!(i in h.slots)) h.slots[i] = { current: value }; return h.slots[i] }
export const useId = () => 'note'
export const useLayoutEffect = (run) => { h.layouts.push(run) }
export const useCallback = (run) => run
`
const LOG = (name, tail = '') => `export const ${name} = (...args) => { globalThis.__settingsTest.log.push(['${name}', ...args]) ${tail} }\n`
const PART = (name) => `export function ${name}() { return null }\n`
/** 名前の末尾 → 中身。 */
const STUBS = {
  react: REACT,
  'react/jsx-runtime': `
    export const Fragment = 'fragment'
    export const jsx = (type, props, key) => ({ type, props, key })
    export const jsxs = jsx`,
  'next/link': `export default function Link() { return null }`,
  'next/navigation': `export const unstable_rethrow = (error) => { if (error?.redirect) throw error }`,
  'next-intl': `
    import { en, ja } from ${JSON.stringify(new URL('../../../../../../packages/shared/i18n/index.ts', import.meta.url).href)}
    const h = globalThis.__settingsTest
    export const useLocale = () => h.locale
    export const useTranslations = (space) => {
      const words = space.split('.').reduce((at, key) => at[key], { ja, en }[h.locale])
      const t = (key) => { if (typeof words[key] !== 'string') throw new Error(space + '.' + key); return words[key] }
      t.raw = (key) => words[key]
      return t
    }`,
  '@/i18n/lines': `export const asLines = (value) => value`,
  '@/i18n/actions': `export const setLocale = async (next) => { const h = globalThis.__settingsTest; h.log.push(['setLocale', next]); return h.setLocale() }`,
  '@/lib/lists/list-filter-url': `export const pathWithList = (path, id) => id === null ? path : path + '?list=' + id`,
  '@/lib/action-hold': `export * from ${JSON.stringify(new URL('../../../lib/action-hold.ts', import.meta.url).href)}`,
  '@/lib/look': LOG('setLook'),
  '@/lib/pin-settings/context': `export const usePinSettings = () => ({ pinOpen: globalThis.__settingsTest.pinOpen })`,
  '@/lib/lp-notice': LOG('markLpNotice') + LOG('clearLpNotice'),
  '@/lib/session-ended': LOG('leaveToTop'),
  '@/lib/shared-lists/create-draft': LOG('discardCreateDraft'),
  './actions': `export const signOut = () => { const h = globalThis.__settingsTest; h.log.push(['signOut']); return h.signOut() }`,
  '../../_auth-ui/action-error': PART('ActionError'),
  '../../map/use-color-scheme': `export const useLook = () => 'system'`,
  '../../map/use-reduced-motion': `export const useReducedMotion = () => globalThis.__settingsTest.reduced`,
  '../memo-context': `export const useMemoApp = () => globalThis.__settingsTest.app`,
  '../memo-keep': `export const isPlainClick = (event) => event.plain`,
  '../ui/memo-line': PART('MemoLine'),
  '../ui/memo-stroke': PART('MemoStroke'),
}
const OURS = /app\/(memo\/settings\/memo-settings\.tsx|account\/use-logout\.ts|_ui\/use-set-locale\.ts)$/
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL !== undefined && OURS.test(context.parentURL)) {
      if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true }
    if (!OURS.test(url)) return next(url, context)
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX },
    })
    return { format: 'module', source: outputText, shortCircuit: true }
  },
})
const { MemoSettings } = await import('../settings/memo-settings.tsx')
const { useLogout } = await import('../../account/use-logout.ts')
const { useSetLocale } = await import('../../_ui/use-set-locale.ts')

const called = (name) => h.log.filter(([one]) => one === name)
/** hook か部品を 1 回描く(覚えた値は次の回に残る)。 */
function draw(run) {
  h.at = 0
  h.layouts = []
  const out = run()
  for (const effect of h.layouts) effect()
  return out
}
const nodes = (node) => {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (node === null || typeof node !== 'object') return []
  return [node, ...nodes(node.props.children)]
}
const textOf = (node) => {
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'string') return node
  return node === null || typeof node !== 'object' ? '' : textOf(node.props.children)
}
const LIST = { id: 'l1', name: '作り物のリスト', color: '#000000' }
function settings(over = {}) {
  const props = {
    lists: [LIST],
    gate: { language: true, addHome: true, import: true },
    takeTop: () => 0,
    ...Object.fromEntries(
      ['onBack', 'onAddHome', 'onDialog', 'onBusyChange', 'onLeave', 'onTemps'].map((name) => [
        name,
        (...args) => h.log.push([name, ...args]),
      ]),
    ),
    ...over,
  }
  const all = nodes(draw(() => MemoSettings(props)))
  const find = (text) => {
    const found = all.filter((node) => (node.type === 'button' || node.type === 'a' || node.type?.name === 'Link') && textOf(node) === text)
    assert.equal(found.length, 1, text)
    return found[0]
  }
  const press = (text) => find(text).props.onClick({ plain: true, currentTarget: { focus: () => h.log.push(['focus', text]) } })
  return { all, find, press }
}
const settled = () => new Promise((resolve) => setImmediate(resolve))

beforeEach(() => {
  Object.assign(h, { log: [], slots: [], locale: 'ja', pinOpen: true, reduced: false, app: { listsOpen: true, editList: () => {} } })
  h.signOut = async () => ({ ok: false })
  h.setLocale = async () => ({ ok: false })
})

const GATES = ['language', 'display', 'addHome', 'lists', 'import']
const ALL = {
  language: ['language', 'display', 'addHome'],
  shops: ['lists', 'import'],
  account: ['username', 'logout'],
  legal: ['terms', 'privacy'],
}
const gateOf = (bits) => Object.fromEntries(GATES.map((name, i) => [name, (bits & (1 << i)) !== 0]))

describe('行の並び', () => {
  it('条件の 32 組のどれでも、決めた順で、出さない行だけが無い', () => {
    for (let bits = 0; bits < 32; bits++) {
      const gate = gateOf(bits)
      const expected = Object.entries(ALL)
        .map(([name, items]) => ({ name, items: items.filter((item) => gate[item] !== false) }))
        .filter(({ items }) => items.length > 0)
      assert.deepEqual(settingsGroups(gate), expected, JSON.stringify(gate))
    }
  })
  it('言語の塊が空なら、塊ごと無い', () => {
    const names = settingsGroups(gateOf(0)).map(({ name }) => name)
    assert.deepEqual(names, ['account', 'legal'])
  })
  it('一時リストも取り込みも出ない人には、店の塊が無い', () => {
    const names = (gate) => settingsGroups({ ...gateOf(31), ...gate }).map(({ name }) => name)
    assert.ok(!names({ lists: false, import: false }).includes('shops'))
    for (const one of ['lists', 'import']) assert.ok(names({ lists: false, import: false, [one]: true }).includes('shops'))
  })
  it('左の字と行の字は、ja と en の両方に在る', () => {
    for (const locale of ['ja', 'en']) {
      h.locale = locale
      h.slots = []
      const { memo, web } = { ja, en }[locale]
      const { all } = settings()
      const sides = all.filter((node) => node.props.className === 'memo-settings-side').map(textOf)
      assert.deepEqual(sides.filter((text) => text !== ''), [
        memo.common.tabs,
        memo.common.look,
        web.common.language,
        memo.common.shops,
        memo.common.account,
        memo.common.legal,
      ])
      const links = all.filter((node) => node.props.className === 'memo-settings-link memo-press').map(textOf)
      assert.deepEqual(links, [
        web.drawer.itemDisplay,
        web.drawer.itemAddHome,
        web.sharedList.title,
        web.placeImport.title,
        web.drawer.itemUsername,
        web.drawer.itemLogout,
        web.drawer.linkTerms,
        web.drawer.linkPrivacy,
      ])
    }
  })
  it('左の字は飾りで、塊の名前は箱に付く。言語だけ上を空けない', () => {
    const { all } = settings()
    const groups = all.filter((node) => node.props.role === 'group').map(({ props }) => [props['aria-label'], props.className])
    assert.deepEqual(groups, [
      ['リスト', 'memo-settings-section'],
      ['外観', 'memo-settings-section'],
      ['言語', undefined],
      ['店', 'memo-settings-section'],
      ['アカウント', 'memo-settings-section'],
      ['規約', 'memo-settings-section'],
    ])
    for (const side of all.filter((node) => node.props.className === 'memo-settings-side')) {
      assert.equal(side.props['aria-hidden'], 'true')
    }
  })
  it('言語の行が無ければ、左の字は次の行に付く。リストを開けない人には、リストと一時リストが無い', () => {
    h.app.listsOpen = false
    const { all } = settings({ onTemps: undefined, gate: { language: false, addHome: false, import: false } })
    const rows = all.filter((node) => node.props.className === 'memo-settings-row').map(textOf)
    assert.deepEqual(rows.slice(1), [
      '言語表示の設定',
      'アカウントユーザー名変更',
      'ログアウト',
      '規約利用規約',
      'プライバシーポリシー',
    ])
  })
})

describe('行を押した時', () => {
  it('ほかの画面へ進む行は、先読みせず、進む前に送った所を知らせる', () => {
    const text = ja.web.placeImport.title
    const { find, press } = settings()
    const { props } = find(text)
    assert.equal(props.href, '/import')
    assert.equal(props.prefetch, false)
    h.log = []
    press(text)
    assert.deepEqual(h.log, [['onLeave', 0]])
    h.log = []
    props.onClick({ plain: false })
    assert.deepEqual(h.log, [])
  })
  it('一時リストの行は、頁を替えずに重ねて開く。入口が閉じている人には出ない', () => {
    const { find, press } = settings()
    assert.equal(find('一時リスト').type, 'button')
    h.log = []
    press('一時リスト')
    assert.deepEqual(h.log, [['focus', '一時リスト'], ['onTemps']])
    assert.equal(settings({ onTemps: undefined }).all.filter((node) => textOf(node) === '一時リスト').length, 0)
  })
  it('窓を開く行は、焦点を自分に移してから、その窓を開く', () => {
    const { press } = settings()
    for (const [text, dialog] of [['表示の設定', 'display'], ['ユーザー名変更', 'username']]) {
      h.log = []
      press(text)
      assert.deepEqual(h.log, [['focus', text], ['onDialog', dialog]])
    }
    h.log = []
    press('ホーム画面に追加')
    assert.deepEqual(h.log, [['focus', 'ホーム画面に追加'], ['onAddHome']])
  })
  it('退会の行は退会の窓。「取り消せません」は説明として読む', () => {
    const { all, find, press } = settings()
    h.log = []
    press('退会')
    assert.deepEqual(h.log, [['focus', '退会'], ['onDialog', 'withdraw']])
    const note = all.find((node) => node.props.id === find('退会').props['aria-describedby'])
    assert.equal(textOf(note), '取り消せません')
  })
  it('規約は、言語ごとの頁を新しいタブで開く', () => {
    for (const [locale, terms, privacy] of [['ja', '/terms', '/privacy'], ['en', '/en/terms', '/en/privacy']]) {
      h.locale = locale
      h.slots = []
      const { find } = settings()
      for (const [text, href] of [[{ ja, en }[locale].web.drawer.linkTerms, terms], [{ ja, en }[locale].web.drawer.linkPrivacy, privacy]]) {
        const { type, props } = find(text)
        assert.deepEqual([type, props.href, props.target, props.rel], ['a', href, '_blank', 'noopener'])
      }
    }
  })
  it('言語は、選んでいない方だけが往復する', async () => {
    const { find, press } = settings()
    assert.equal(find('日本語').props['aria-pressed'], true)
    assert.equal(find('English').props['aria-pressed'], false)
    press('日本語')
    assert.deepEqual(called('setLocale'), [])
    press('English')
    assert.deepEqual(called('setLocale'), [['setLocale', 'en']])
    settings()
    assert.deepEqual(called('onBusyChange').at(-1), ['onBusyChange', true])
    await settled()
    settings()
    assert.deepEqual(called('onBusyChange').at(-1), ['onBusyChange', false])
  })
  it('控えた送った所は、始めに当てる', () => {
    const scrolled = []
    h.slots = []
    draw(() => MemoSettings({ lists: [], listId: null, gate: { language: true, addHome: false, import: false }, onBusyChange: () => {}, takeTop: () => 210 }))
    // この代わりの描画では箱が無いので、箱を入れてからもう一度当てる。
    const box = h.slots.find((slot) => slot !== null && typeof slot === 'object' && 'current' in slot)
    box.current = { scrollTo: (to) => scrolled.push(to) }
    for (const effect of h.layouts) effect()
    assert.deepEqual(scrolled, [{ top: 210, behavior: 'instant' }])
  })
  describe('「ホーム画面に追加」の行が後から入った時', () => {
    /** 控えた所 210 で開き直す。答えは、行が在るかを替えて描き直す関数。 */
    const open = () => {
      const scrolled = []
      let top = 210
      const show = (addHome) => {
        const props = { lists: [], listId: null, gate: { language: true, addHome, import: false }, onBusyChange: () => {}, takeTop: () => top }
        h.at = 0
        h.layouts = []
        const root = MemoSettings(props)
        root.props.ref.current = { scrollTo: (to) => scrolled.push(to) }
        for (const effect of h.layouts) effect()
        top = 0
      }
      show(false)
      assert.deepEqual(scrolled, [{ top: 210, behavior: 'instant' }])
      return { scrolled, show }
    }
    it('同じ所を 1 回だけ当て直す', () => {
      const { scrolled, show } = open()
      show(false)
      assert.equal(scrolled.length, 1)
      show(true)
      assert.deepEqual(scrolled.slice(1), [{ top: 210, behavior: 'instant' }])
      show(false)
      show(true)
      assert.equal(scrolled.length, 2)
    })
    it('先に触っていたら動かさない', () => {
      for (const type of ['pointerdown', 'wheel', 'keydown']) {
        h.slots = []
        const { scrolled, show } = open()
        heard.get(type)()
        show(true)
        assert.equal(scrolled.length, 1, type)
      }
    })
    it('行が在るかが替わった時だけ照らし、触ったかは窓で受けて外す', () => {
      const source = readFileSync(new URL('../settings/memo-settings.tsx', import.meta.url), 'utf8')
      assert.match(source, /if \(!gate\.addHome\) return[\s\S]{0,200}?\}, \[gate\.addHome\]\)/)
      h.slots = []
      settings()
      const cleanups = h.layouts.map((effect) => effect()).filter((end) => typeof end === 'function')
      for (const end of cleanups) end()
      assert.equal(heard.size, 0)
    })
  })
  it('ログアウト: 往復の間は輪、失敗したら 2 文、押し直すと消える', async () => {
    let answer = () => {}
    h.signOut = () => new Promise((resolve) => (answer = resolve))
    settings().press('ログアウト')
    const during = settings()
    assert.equal(during.all.filter((node) => node.props.className === 'spinner').length, 1)
    assert.equal(during.find('ログアウト').props['aria-busy'], true)
    assert.deepEqual(called('onBusyChange').at(-1), ['onBusyChange', true])
    answer({ ok: false })
    await settled()
    const after = settings()
    assert.deepEqual(after.all.find((node) => node.type?.name === 'ActionError')?.props.lines, ja.web.drawer.logoutError)
    assert.equal(after.all.some((node) => node.props.className === 'spinner'), false)
    after.press('ログアウト')
    assert.equal(settings().all.some((node) => node.type?.name === 'ActionError'), false)
  })
  it('ログアウトの失敗の 2 文が出たら、全部見える所まで送る。消えた時は送らない', async () => {
    const scrolled = []
    const box = (view) => view.all.find((node) => node.props.className === 'qs memo-settings-error')
    const run = () => h.layouts.forEach((effect) => effect())
    settings().press('ログアウト')
    settings()
    run()
    await settled()
    const failed = box(settings())
    failed.props.ref.current = { scrollIntoView: (to) => scrolled.push(to) }
    run()
    assert.deepEqual(scrolled, [{ block: 'nearest', behavior: 'smooth' }])
    h.reduced = true
    settings()
    assert.deepEqual(scrolled.at(-1), { block: 'nearest', behavior: 'instant' })
    // 押し直すと 2 文が消える。
    const count = scrolled.length
    settings().press('ログアウト')
    const again = scrolled.length
    assert.equal(box(settings()), undefined)
    assert.equal(scrolled.length, again)
    assert.ok(again > count)
    // 出た時だけ動く(ほかの描き直しでは動かない)。
    const source = readFileSync(new URL('../settings/memo-settings.tsx', import.meta.url), 'utf8')
    assert.match(source, /if \(!logoutFailed\) return\n\s+errorRef\.current\?\.scrollIntoView\(.+\)\n\s+\}, \[logoutFailed, reducedMotion\]\)/)
  })
})

describe('ログアウトの処理', () => {
  const hook = () => draw(() => useLogout())
  it('印を置き、下書きを捨ててから、サーバを呼ぶ', async () => {
    void hook().logout()
    assert.deepEqual(h.log, [['markLpNotice', 'logout'], ['discardCreateDraft'], ['signOut']])
    assert.deepEqual([hook().pending, hook().failed], [true, false])
    await settled()
  })
  it('失敗したら LP の印を戻す', async () => {
    for (const signOut of [async () => ({ ok: false }), async () => Promise.reject(new Error('通信なし'))]) {
      Object.assign(h, { log: [], slots: [], signOut })
      await hook().logout()
      assert.equal(called('clearLpNotice').length, 1)
      assert.deepEqual(called('leaveToTop'), [])
      assert.deepEqual([hook().pending, hook().failed], [false, true])
    }
  })
  it('LP へ移る誤りは投げ直し、印を残す', async () => {
    const move = Object.assign(new Error('NEXT_REDIRECT'), { redirect: true })
    h.signOut = async () => Promise.reject(move)
    await assert.rejects(hook().logout(), move)
    assert.deepEqual(called('clearLpNotice'), [])
    assert.equal(called('leaveToTop').length, 1)
    assert.deepEqual([hook().pending, hook().failed], [true, false])
  })
  it('往復の間に押しても 1 回', async () => {
    void hook().logout()
    void hook().logout()
    assert.equal(called('signOut').length, 1)
    await settled()
  })
  it('ログアウトの処理は 1 つ(同意しない時のログアウトだけは、お知らせの窓が自分で持つ)', () => {
    const root = new URL('../../', import.meta.url)
    const callers = readdirSync(root, { recursive: true })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) => /\bsignOut\(\)/.test(readFileSync(new URL(file, root), 'utf8').replace(/export async function signOut\(\)/, '')))
    assert.deepEqual(callers.sort(), ['account/use-logout.ts', 'map/consent-notice-dialog.tsx'])
    for (const file of ['account/drawer.tsx', 'memo/settings/memo-settings.tsx']) {
      assert.match(readFileSync(new URL(file, root), 'utf8'), /= useLogout\(\)/, file)
    }
  })
})

describe('言語の往復', () => {
  const hook = (options) => draw(() => useSetLocale(options))
  it('成功したら頁を読み直し、押せないままにする。失敗なら押し直せる', async () => {
    const reloads = []
    globalThis.window = { location: { reload: () => reloads.push(1) } }
    try {
      const told = []
      const options = { reload: true, onPendingChange: (pending) => told.push(pending) }
      await hook(options).change('en')
      assert.deepEqual([reloads.length, hook(options).pending, told], [0, false, [true, false]])
      h.setLocale = async () => Promise.reject(new Error('通信なし'))
      await hook(options).change('en')
      assert.deepEqual([reloads.length, hook(options).pending], [0, false])
      h.setLocale = async () => ({ ok: true })
      told.length = 0
      await hook(options).change('en')
      assert.deepEqual([reloads.length, hook(options).pending, told], [1, true, [true]])
    } finally {
      delete globalThis.window
    }
  })
})

describe('外枠の窓と、押せない範囲', () => {
  const app = readFileSync(new URL('../memo-app.tsx', import.meta.url), 'utf8')
  it('窓は <main> の外に描き、行の名前と同じ窓を開く', () => {
    const outside = app.slice(app.indexOf('</main>'))
    assert.match(outside, /settingsDialog === 'username' && <UsernameDialog currentUsername=\{account\.username\} onClose=\{closeDialog\} refresh=\{refresh\} \/>/)
    assert.match(outside, /settingsDialog === 'display' && <DisplaySettingsDialog onClose=\{closeDialog\} refresh=\{refresh\} \/>/)
    assert.match(outside, /settingsDialog === 'withdraw' && <WithdrawDialog provider=\{account\.provider\} onCancel=\{closeDialog\} \/>/)
  })
  it('設定が一番上でなくなったら、窓も往復の印も残さない', () => {
    assert.match(app, /const onSettings = settings !== undefined && settings === top\n/)
    assert.match(app, /if \(!onSettings && dialog !== null\) setDialog\(null\)/)
    assert.match(app, /if \(!onSettings && settingsBusy\) setSettingsBusy\(false\)/)
    assert.match(app, /const settingsDialog = onSettings \? dialog : null/)
  })
  it('窓・往復・改定のお知らせの間は、設定の全部が押せず、Esc でも閉じない', () => {
    assert.match(app, /const settingsHeld = onSettings && \(showConsent \|\| dialog !== null \|\| settingsBusy\)/)
    assert.match(app, /inert=\{!top \|\| held\}/)
    assert.match(app, /<MemoOver key=\{settings\.key\} layer=\{settings\} top held=\{settingsHeld\}>/)
    assert.match(app, /const dialogOpen = showConsent \|\| showHomeDialog \|\| settingsHeld/)
    assert.match(app, /if \(dialogOpen\) return\n\s*const onKey/)
  })
})
