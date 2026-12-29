// 店のデータからの候補の検索(harema#454): 入力と結果の形・受け口の核(runShopSearch・runShopSearchPost)・web の画面が呼ぶ口・配線。
// fake の deps と fake の fetch だけ。ネットワークは使わない。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it, mock } from 'node:test'
import { shopSearchInputSchema, shopSearchResponseSchema } from '@harema/shared/shop-search'
import { readBoundedText } from '../mobile-api/request-core.ts'
import { SHOP_SEARCH_BODY_MAX_BYTES, runShopSearch, runShopSearchPost } from '../shops/search-core.ts'
import { searchShops } from '../shops/search-client.ts'

const APP_URL = 'https://app.example.test'
const QUERY = 'ためしの店 恵比寿'
const SHOP = {
  shopDataId: '123',
  shopName: 'ためしの店',
  genre: 'イタリアン',
  area: '恵比寿',
  position: { lat: 35.64, lng: 139.71 },
}
const FOUND = { typed: { shopName: 'ためしの店', area: '恵比寿' }, shops: [SHOP] }
const fail = (status, reason) => ({ status, body: { ok: false, reason } })

function makeDeps({ open = { data: true, error: null }, found = { data: FOUND, error: null } } = {}) {
  const calls = []
  const answer = (value) => {
    if (value instanceof Error) throw value
    return value
  }
  return {
    calls,
    deps: {
      readOpen: async () => {
        calls.push('open')
        return answer(open)
      },
      search: async (query) => {
        calls.push(`search:${query}`)
        return answer(found)
      },
    },
  }
}

describe('shop-search: 入力の形', () => {
  const accepts = (query) => shopSearchInputSchema.safeParse({ query }).success
  it('前後の空白を除いて 1〜100 字(コードポイント)', () => {
    assert.deepEqual(shopSearchInputSchema.parse({ query: ' 　架空 ' }), { query: '架空' })
    assert.equal(accepts('あ'.repeat(100)), true)
    assert.equal(accepts('🍣'.repeat(100)), true)
    assert.equal(accepts('あ'.repeat(101)), false)
    for (const query of ['', ' 　 ', null, 1, undefined]) assert.equal(accepts(query), false)
  })
  it('制御の字(U+0000〜001F・007F)を拒む', () => {
    for (const code of [0x00, 0x09, 0x0a, 0x1f, 0x7f]) assert.equal(accepts(`架${String.fromCharCode(code)}空`), false, String(code))
  })
})

describe('shop-search: runShopSearch', () => {
  it('同意 → 検索の順に呼び、候補を返す(検索に渡すのは前後の空白を除いた字だけ)', async () => {
    const { deps, calls } = makeDeps()
    assert.deepEqual(await runShopSearch({ query: ` ${QUERY} `, lat: 1 }, deps), { status: 200, body: { ok: true, ...FOUND } })
    assert.deepEqual(calls, ['open', `search:${QUERY}`])
  })
  it('0 件も成功', async () => {
    const empty = { typed: { shopName: '無い店', area: null }, shops: [] }
    assert.deepEqual(await runShopSearch({ query: QUERY }, makeDeps({ found: { data: empty, error: null } }).deps), {
      status: 200,
      body: { ok: true, ...empty },
    })
  })
  it('形の違う入力は 400 で、DB を呼ばない', async () => {
    for (const body of [null, 'x', [], {}, { query: '' }, { query: 'あ'.repeat(101) }]) {
      const { deps, calls } = makeDeps()
      assert.deepEqual(await runShopSearch(body, deps), fail(400, 'invalid_input'))
      assert.deepEqual(calls, [])
    }
  })
  it('未同意(true 以外)の時、検索を 1 回も呼ばない', async () => {
    for (const data of [false, null, undefined, 'true', 1]) {
      const { deps, calls } = makeDeps({ open: { data, error: null } })
      assert.deepEqual(await runShopSearch({ query: QUERY }, deps), fail(403, 'consent_required'))
      assert.deepEqual(calls, ['open'])
    }
  })
  it('同意を読めない(誤り・例外)時は failed で、未同意と読まず、検索も呼ばない', async () => {
    for (const open of [{ data: null, error: { code: '57014' } }, { data: true, error: { message: 'x' } }, new Error('x')]) {
      const { deps, calls } = makeDeps({ open })
      assert.deepEqual(await runShopSearch({ query: QUERY }, deps), fail(500, 'failed'))
      assert.deepEqual(calls, ['open'])
    }
  })
  it('検索の 42501 は consent_required、ほかの誤り・例外は failed', async () => {
    const run = (found) => runShopSearch({ query: QUERY }, makeDeps({ found }).deps)
    assert.deepEqual(await run({ data: null, error: { code: '42501' } }), fail(403, 'consent_required'))
    assert.deepEqual(await run({ data: null, error: { code: '22023' } }), fail(500, 'failed'))
    assert.deepEqual(await run({ data: null, error: {} }), fail(500, 'failed'))
    assert.deepEqual(await run(new Error('x')), fail(500, 'failed'))
  })
  it('7 件・形の違う戻りは failed', async () => {
    const cases = [
      null,
      'x',
      [],
      {},
      { ...FOUND, shops: Array.from({ length: 7 }, () => SHOP) },
      { ...FOUND, typed: { shopName: '', area: null } },
      { ...FOUND, typed: { shopName: '店', area: 'あ'.repeat(41) } },
      ...[
        { shopDataId: 123 },
        { shopDataId: '0' },
        { shopDataId: '9007199254740992' },
        { shopName: '' },
        { shopName: 'あ'.repeat(101) },
        { genre: '' },
        { genre: undefined },
        { area: '' },
        { position: { lat: 91, lng: 139 } },
        { position: { lat: 35, lng: 181 } },
        { position: { lat: null, lng: 139 } },
      ].map((change) => ({ ...FOUND, shops: [{ ...SHOP, ...change }] })),
    ]
    for (const data of cases) {
      assert.deepEqual(await runShopSearch({ query: QUERY }, makeDeps({ found: { data, error: null } }).deps), fail(500, 'failed'), JSON.stringify(data))
    }
    const six = { ...FOUND, shops: Array.from({ length: 6 }, () => SHOP) }
    assert.equal((await runShopSearch({ query: QUERY }, makeDeps({ found: { data: six, error: null } }).deps)).status, 200)
  })
})

/** 呼ばれた順を記録して web の口の核を走らせる。 */
async function post(input = {}, { signedIn = true, appUrl = APP_URL, ...options } = {}) {
  const { deps, calls } = makeDeps(options)
  const result = await runShopSearchPost(
    {
      origin: APP_URL,
      contentType: 'application/json',
      ...input,
      readBody: async () => {
        calls.push('body')
        const text = input.text ?? JSON.stringify({ query: QUERY })
        return await readBoundedText(new Blob([text]).stream(), SHOP_SEARCH_BODY_MAX_BYTES)
      },
    },
    {
      appUrl,
      isSignedIn: async () => {
        calls.push('signedIn')
        if (signedIn instanceof Error) throw signedIn
        return signedIn
      },
      makeDeps: async () => {
        calls.push('makeDeps')
        return deps
      },
    },
  )
  return { result, calls }
}

describe('shop-search: runShopSearchPost(web の口の順)', () => {
  it('Origin → JSON → ログイン → 本文 → 同意 → 検索', async () => {
    const { result, calls } = await post({ contentType: 'application/json; charset=utf-8' })
    assert.equal(result.status, 200)
    assert.deepEqual(calls, ['signedIn', 'body', 'makeDeps', 'open', `search:${QUERY}`])
  })
  it('Origin 違いは 403 で、ログインも本文も見ない', async () => {
    for (const origin of [null, 'null', '', 'https://evil.example.test', `${APP_URL}.evil.test`, 'http://app.example.test', `${APP_URL}/`]) {
      const { result, calls } = await post({ origin })
      assert.deepEqual(result, fail(403, 'invalid_input'), String(origin))
      assert.deepEqual(calls, [])
    }
  })
  it('JSON でない形は 415 で、ログインも本文も見ない', async () => {
    for (const contentType of [null, 'text/plain', 'application/x-www-form-urlencoded', 'application/jsonp']) {
      const { result, calls } = await post({ contentType })
      assert.deepEqual(result, fail(415, 'invalid_input'), String(contentType))
      assert.deepEqual(calls, [])
    }
  })
  it('未ログインは 401 で、本文を読まない', async () => {
    const { result, calls } = await post({}, { signedIn: false })
    assert.deepEqual(result, fail(401, 'unauthenticated'))
    assert.deepEqual(calls, ['signedIn'])
  })
  it('本文は 4,096 byte まで。超えたら 413、JSON でなければ 400(どちらも DB を呼ばない)', async () => {
    const json = JSON.stringify({ query: QUERY })
    const padded = (bytes) => json + ' '.repeat(bytes - Buffer.byteLength(json))
    assert.equal((await post({ text: padded(4096) })).result.status, 200)
    const over = await post({ text: padded(4097) })
    assert.deepEqual(over.result, fail(413, 'invalid_input'))
    assert.deepEqual(over.calls, ['signedIn', 'body'])
    for (const text of ['', '{', 'query=x']) {
      const { result, calls } = await post({ text })
      assert.deepEqual(result, fail(400, 'invalid_input'))
      assert.deepEqual(calls, ['signedIn', 'body'])
    }
  })
  it('未同意は 403 consent_required で、検索を呼ばない', async () => {
    const { result, calls } = await post({}, { open: { data: false, error: null } })
    assert.deepEqual(result, fail(403, 'consent_required'))
    assert.deepEqual(calls, ['signedIn', 'body', 'makeDeps', 'open'])
  })
  it('設定の誤り・ログインの確かめの例外は 500 で、本文を読まない', async () => {
    assert.deepEqual((await post({}, { appUrl: 'x' })).result, fail(500, 'failed'))
    const thrown = await post({}, { signedIn: new Error('x') })
    assert.deepEqual(thrown.result, fail(500, 'failed'))
    assert.deepEqual(thrown.calls, ['signedIn'])
  })
  it('どの道でも console に何も出さない(字・候補・例外の中身を残さない)', async () => {
    const methods = ['log', 'info', 'warn', 'error', 'debug'].map((name) => mock.method(console, name, () => {}))
    try {
      await post()
      await post({ text: `{"query":"${QUERY}` })
      await post({}, { signedIn: new Error(QUERY) })
      await post({}, { open: new Error(QUERY) })
      await post({}, { found: new Error(QUERY) })
      await post({}, { found: { data: null, error: { code: 'XX000', message: QUERY } } })
      await post({}, { found: { data: { ...FOUND, shops: [{}] }, error: null } })
      for (const method of methods) assert.equal(method.mock.callCount(), 0)
    } finally {
      for (const method of methods) method.mock.restore()
    }
  })
})

describe('shop-search: searchShops(web の画面が呼ぶ口)', () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })
  const respond = (status, body) => {
    const sent = []
    globalThis.fetch = async (url, init) => {
      sent.push({ url, init })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }
    return sent
  }
  it('字は本文だけに入り、URL に入らない。中断の合図を渡す', async () => {
    const sent = respond(200, { ok: true, ...FOUND })
    const { signal } = new AbortController()
    assert.deepEqual(await searchShops(QUERY, signal), { ok: true, ...FOUND })
    assert.equal(sent.length, 1)
    assert.equal(sent[0].url, '/api/shops/search')
    assert.equal(sent[0].init.method, 'POST')
    assert.equal(sent[0].init.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(sent[0].init.body), { query: QUERY })
    assert.equal(sent[0].init.signal, signal)
  })
  it('400・401・403・500 は受け口の理由のまま', async () => {
    for (const [status, reason] of [
      [400, 'invalid_input'],
      [401, 'unauthenticated'],
      [403, 'consent_required'],
      [500, 'failed'],
    ]) {
      respond(status, { ok: false, reason })
      assert.deepEqual(await searchShops(QUERY), { ok: false, reason })
    }
  })
  it('壊れた JSON・形の違い・通信の失敗・中断は failed(投げない)', async () => {
    for (const body of ['<html>', '', 'null', { ok: true }, { ok: false, reason: 'other' }, { ...FOUND }]) {
      respond(200, body)
      assert.deepEqual(await searchShops(QUERY), { ok: false, reason: 'failed' }, JSON.stringify(body))
    }
    globalThis.fetch = async (_url, init) => {
      init.signal?.throwIfAborted()
      throw new TypeError('network')
    }
    assert.deepEqual(await searchShops(QUERY), { ok: false, reason: 'failed' })
    assert.deepEqual(await searchShops(QUERY, AbortSignal.abort()), { ok: false, reason: 'failed' })
  })
  it('返る物は shopSearchResponseSchema の形', () => {
    assert.equal(shopSearchResponseSchema.safeParse({ ok: true, ...FOUND }).success, true)
  })
})

describe('shop-search: 配線(ソースの照合)', () => {
  /** コメントを除く(コメントに書いた語で照合が動かないように)。 */
  const read = (path) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
  const web = read('../../app/api/shops/search/route.ts')
  const mobile = read('../../app/api/mobile/v1/shops/search/route.ts')
  const wiring = read('../shops/search-deps.ts')
  it('web の route は getVerifiedUser と runShopSearchPost を通り、応答は no-store の 1 か所だけ', () => {
    assert.match(web, /isSignedIn: async \(\) => \(await getVerifiedUser\(\)\) !== null/)
    assert.match(web, /runShopSearchPost\(/)
    assert.match(web, /readBoundedText\(request\.body, SHOP_SEARCH_BODY_MAX_BYTES\)/)
    assert.match(web, /const NO_STORE = \{ 'Cache-Control': 'no-store' \}/)
    assert.match(web, /NextResponse\.json\(result\.body, \{ status: result\.status, headers: NO_STORE \}\)/)
    assert.equal(web.match(/NextResponse\.json\(/g).length, 1)
  })
  it('iPhone の route は handleMobileApi と同じ核を通る', () => {
    assert.match(mobile, /handleMobileApi\(request, \(\{ supabase, body \}\) => runShopSearch\(body, createShopSearchDeps\(supabase\)\)\)/)
  })
  it('route は 2 つとも POST と runtime だけを出し、admin と cookie の読みと console を使わない', () => {
    for (const source of [web, mobile]) {
      const names = [...source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1])
      assert.deepEqual(names.sort(), ['POST', 'runtime'])
      assert.match(source, /export const runtime = 'nodejs'/)
      assert.doesNotMatch(source, /supabase\/admin|next\/headers|console\./)
    }
  })
  it('DB は 2 つの関数だけを、締切つきの POST で呼ぶ', () => {
    assert.match(wiring, /^import 'server-only'/)
    assert.deepEqual([...wiring.matchAll(/\.rpc\('(\w+)'/g)].map((m) => m[1]), ['shop_fields_open', 'search_shops'])
    assert.equal(wiring.match(/\.abortSignal\(AbortSignal\.timeout\(RPC_TIMEOUT_MS\)\)/g).length, 2)
    assert.doesNotMatch(wiring, /get: true|supabase\/admin|console\./)
  })
})
