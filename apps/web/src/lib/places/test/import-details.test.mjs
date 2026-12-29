// 取り込みの Place Details(G-1)。本物の import-details.ts を、偽の fetch と偽の鍵で動かす(外へは出ない)。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { afterEach, describe, it } from 'node:test'

// `server-only` と `@/env/server` は Next の外では読めないので、この file の中だけ差し替える(鍵は偽の値)。
const STUBS = {
  'server-only': 'export {}',
  '@/env/server': "export const serverEnv = { googlePlacesApiKey: 'fake-key' }",
}
registerHooks({
  resolve(specifier, context, nextResolve) {
    const source = STUBS[specifier]
    if (source === undefined) return nextResolve(specifier, context)
    return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
  },
})
const { fetchImportDetails } = await import('../import-details.ts')

const ID = 'ChIJj61dQgK6j4AR4GeTYWZsKWw'
const BODY = { id: ID, location: { latitude: 35.5, longitude: 139.5 }, types: ['restaurant', 'food'] }
const realFetch = globalThis.fetch
const realLog = console.log
afterEach(() => {
  globalThis.fetch = realFetch
  console.log = realLog
})

/** 偽の fetch で 1 回呼び、結果・要求・ログを返す。 */
async function call(respond) {
  const requests = []
  const logs = []
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init })
    return await respond()
  }
  console.log = (...args) => logs.push(args)
  const result = await fetchImportDetails(ID)
  console.log = realLog
  return { result, requests, logs }
}
const json = (body, status = 200) => () => new Response(JSON.stringify(body), { status })

describe('G-1 要求', () => {
  it('mask は id,location,types と一字も違わない・サーバの鍵・no-store・締切つき・1 回だけ', async () => {
    const { requests, logs } = await call(json(BODY))
    assert.equal(requests.length, 1)
    const [{ url, init }] = requests
    assert.equal(url, `https://places.googleapis.com/v1/places/${ID}`)
    assert.deepEqual(init.headers, { 'X-Goog-Api-Key': 'fake-key', 'X-Goog-FieldMask': 'id,location,types' })
    assert.equal(init.method, 'GET')
    assert.equal(init.cache, 'no-store')
    assert.ok(init.signal instanceof AbortSignal)
    assert.deepEqual(logs, [['places.import.details_call']])
  })
})

describe('G-1 結果', () => {
  it('200 は ok(応答の id・座標・types)', async () => {
    const { result } = await call(json({ ...BODY, id: 'ChIJ-other' }))
    assert.deepEqual(result, {
      kind: 'ok',
      place: { googlePlaceId: 'ChIJ-other', latitude: 35.5, longitude: 139.5 },
      types: ['restaurant', 'food'],
    })
  })
  const statuses = { 404: 'not_found', 400: 'not_found', 429: 'quota', 401: 'failed', 403: 'failed', 408: 'failed', 500: 'failed', 503: 'failed' }
  for (const [status, kind] of Object.entries(statuses)) {
    it(`${status} は ${kind}`, async () => {
      const { result } = await call(json({ error: {} }, Number(status)))
      assert.deepEqual(result, { kind })
    })
  }
  it('無効な鍵の 400 は failed(見つからないにしない)', async () => {
    const { result } = await call(json({ error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }, 400))
    assert.deepEqual(result, { kind: 'failed' })
  })
  it('時間切れ・通信の失敗は failed', async () => {
    const timeout = await call(() => Promise.reject(new DOMException('timeout', 'TimeoutError')))
    assert.deepEqual(timeout.result, { kind: 'failed' })
    const network = await call(() => Promise.reject(new TypeError('fetch failed')))
    assert.deepEqual(network.result, { kind: 'failed' })
  })
  const shapes = {
    'types が無い': { ...BODY, types: undefined },
    'types が文字列': { ...BODY, types: 'restaurant' },
    'types に文字でない値': { ...BODY, types: ['restaurant', 1] },
    'id が無い': { ...BODY, id: undefined },
    'id が空': { ...BODY, id: '' },
    'location が無い': { ...BODY, location: undefined },
    '緯度が文字列': { ...BODY, location: { latitude: '35', longitude: 139 } },
    null: null,
  }
  for (const [name, body] of Object.entries(shapes)) {
    it(`形の違い(${name})は failed`, async () => {
      assert.deepEqual((await call(json(body))).result, { kind: 'failed' })
    })
  }
  it('JSON でない 200 は failed', async () => {
    const { result } = await call(() => new Response('<html>', { status: 200 }))
    assert.deepEqual(result, { kind: 'failed' })
  })
})
