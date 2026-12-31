// 検査だけ。画面の本物を、React の描画・Next.js・往復・窓の外の部品だけを小さな代わりに替えて、部品の木として読む。
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createTranslator } from 'next-intl'
import ts from 'typescript'
import { en, ja } from '../../../../../../../packages/shared/i18n/index.ts'

/** 代わりの部品が読み書きする所。`slots` は hook の覚えた値、`effects` は描いた後に走る物。 */
export const h = (globalThis.__tempTest = {
  slots: [],
  at: 0,
  effects: [],
  contexts: new Map(),
  locale: 'ja',
  app: {},
  actions: {},
  translate: (locale, namespace) =>
    createTranslator({ locale, namespace, messages: { ja, en }[locale], onError: (error) => { throw error } }),
})

const SRC = new URL('../../../../', import.meta.url)
const PART = (...names) => names.map((name) => `export function ${name}() { return null }\n`).join('')
const STUBS = {
  react: `
    const h = globalThis.__tempTest
    const slot = (init) => { const i = h.at++; if (!(i in h.slots)) h.slots[i] = init(); return [h.slots[i], i] }
    export const useState = (init) => {
      const [value, i] = slot(() => (typeof init === 'function' ? init() : init))
      return [value, (next) => { h.slots[i] = typeof next === 'function' ? next(h.slots[i]) : next }]
    }
    export const useRef = (value) => slot(() => ({ current: value }))[0]
    export const useId = () => 'id'
    export const useMemo = (run) => run()
    export const useCallback = (run) => run
    export const memo = (part) => part
    export const useEffect = (run) => { h.effects.push(run) }
    export const useSyncExternalStore = (subscribe, get) => get()
    export const createContext = (value) => ({ value })
    export const useContext = (context) => (h.contexts.has(context) ? h.contexts.get(context) : context.value)`,
  'react/jsx-runtime': `
    export const Fragment = 'fragment'
    export const jsx = (type, props, key) => ({ type, props, key })
    export const jsxs = jsx`,
  'next-intl': `
    const h = globalThis.__tempTest
    export const useLocale = () => h.locale
    export const useTranslations = (space) => h.translate(h.locale, space)`,
  '@/app/shared-list/actions': ['addTempPlaces', 'createSharedList', 'readSavedPlaceMemos', 'readTempLists', 'readTempList', 'deleteSharedList', 'removeSharedListPlace', 'setSharedListExpiry', 'updateSharedListMemo']
    .map((name) => `export const ${name} = (input) => globalThis.__tempTest.actions.${name}(input)\n`)
    .join(''),
  '@/lib/session-ended': `export const leaveToLogin = () => globalThis.__tempTest.log.push(['leaveToLogin'])`,
  '@/env/client': `export const clientEnv = { appUrl: 'https://example.test/' }`,
  '../../lists/shared/copy-text': `export const copyText = (text) => globalThis.__tempTest.copyText(text)`,
  '../use-memo-wide': `export const useMemoWide = () => ({ onConfirming: () => {} })`,
  '../memo-context': `export const useMemoApp = () => globalThis.__tempTest.app`,
  '../ui/shop-names': `
    export const useShopName = (shop) => ({ name: shop.shopName, state: 'ready' })
    export const useSeen = () => ({ ref: null, seen: false })`,
  '../ui/memo-google': PART('MemoGoogleMark'),
  '../ui/memo-icon': PART('MemoIcon'),
  '../ui/memo-stroke': PART('MemoStroke'),
  '../ui/memo-line': PART('MemoLine'),
  '../ui/memo-row-text': PART('MemoRowText'),
  './use-seen-rows': `export const useSeenRows = () => ({ rootRef: null, rowRef: () => null, seen: new Set() })`,
}
const OURS = /src\/app\/memo\/(temp|list)\/[\w-]+\.tsx?$/
const file = (path) => ['.ts', '.tsx', '/index.ts'].map((end) => new URL(path + end)).find((url) => existsSync(url))
registerHooks({
  resolve(specifier, context, next) {
    const ours = context.parentURL !== undefined && OURS.test(context.parentURL)
    if (ours && specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true }
    if (specifier.endsWith('.css')) return { url: 'stub:css', shortCircuit: true }
    if (specifier.startsWith('@/')) return next(file(new URL(specifier.slice(2), SRC).href).href, context)
    if (ours && specifier.startsWith('.')) return next(file(new URL(specifier, context.parentURL).href).href, context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)] ?? '', shortCircuit: true }
    if (!OURS.test(url)) return next(url, context)
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX },
    })
    return { format: 'module', source: outputText, shortCircuit: true }
  },
})

/** 前の描画と控えを捨てる。 */
export function clean() {
  Object.assign(h, { slots: [], effects: [], locale: 'ja', app: {}, actions: {}, log: [], copyText: async () => true })
  h.contexts.clear()
}
const nodes = (node) => {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (node === null || typeof node !== 'object' || node.props === undefined) return []
  return [node, ...nodes(node.props.children)]
}
/** 部品を 1 回描いた木の、全部の節(中の部品は描かない)。 */
export function draw(Part, props) {
  h.at = 0
  h.effects = []
  return nodes(Part(props))
}
/** 部品の名前で探す。 */
export const parts = (all, name) => all.filter(({ type }) => type?.name === name)
export const byClass = (all, name) => all.filter(({ props }) => props.className?.split(' ').includes(name))
/** 名前だけの作り物の店。 */
export const row = (id, over = {}) => ({
  id, googlePlaceId: null, shopName: `作り物の店 ${id}`, genre: null, area: null, note: '', url: null, website: null, phone: null,
  lastVisitedOn: null, status: 'want_to_go', listIds: [], position: null, createdAt: '2026-01-01T00:00:00Z', ...over,
})
/** `memo-app.tsx` の中の関数の本文。 */
export function cutApp(from, to) {
  const app = readFileSync(new URL('../../memo-app.tsx', import.meta.url), 'utf8')
  const start = app.indexOf(from)
  const end = app.indexOf(to, start + from.length)
  if (start < 0 || end < 0) throw new Error(`見つからない: ${from}`)
  return app.slice(start + from.length, end)
}
/** 切り出した本文を、`scope` の名前だけが見える所で動かす。 */
export function run(source, scope) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023 } })
  return new Function(...Object.keys(scope), outputText)(...Object.values(scope))
}
