// T-W3・T-W4・T-W5: 保存していない店の実在の確かめ(単位 temp-list-unsaved)。
//   T-W3 resolve-place.ts: 門(shared_lists_search_open)と同意(agreement_state の notice_due)の確かめを Places(fetchPlaceLocation)と places の書込(upsertVerifiedPlace)の前に行う。
//        閉じている・未同意・読めない時は、Places も places の書込も呼ばない(塞ぐ損: 同意していない人・適用の前の人の要求で Places の課金と places の行が増える)
//   T-W4 受け口 POST /api/mobile/v1/shared-lists/place: handleMobileApi を通り、resolve-place.ts の関数だけを呼ぶ・closed と consent_required は 403
//   T-W5 Server Action resolveUnsavedPlace: getVerifiedUser の後に resolve-place.ts を通る・作る・入れる Action の核にも同じ関数を渡す
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。DB・ネットワーク・Google は使わない)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runResolveUnsavedPlace } from '../../places/resolve-place.ts'

const GP = 'ChIJ_unsaved_place_1'
const PLACE = { googlePlaceId: GP, latitude: 35.68, longitude: 139.76 }
const PLACE_ID = 'e0000000-0000-4000-8000-000000000001'

const stateRow = (over = {}) => ({
  agreed: true,
  notice_due: false,
  notice_effective_on: null,
  notice_ja: null,
  notice_en: null,
  lists_open: true,
  notice_doc: null,
  notice_version: null,
  ...over,
})

/** rpc のふりをする client。呼ばれた名前を order に残す。値は { data, error } か、投げる Error。 */
function fakeClient(handlers) {
  const order = []
  return {
    order,
    rpc(name, ...rest) {
      order.push([name, ...rest])
      const handler = handlers[name]
      const result = typeof handler === 'function' ? handler() : handler
      const p = Promise.resolve(result)
      p.abortSignal = () => p
      if (result instanceof Error) {
        const rejected = Promise.reject(result)
        rejected.catch(() => {})
        rejected.abortSignal = () => rejected
        return rejected
      }
      return p
    },
  }
}

const OPEN = { data: true, error: null }
const OPEN_AGREED = { shared_lists_search_open: OPEN, agreement_state: { data: [stateRow()], error: null } }

function fakeDeps({ location = PLACE, upsert = PLACE_ID } = {}) {
  const calls = []
  return {
    calls,
    deps: {
      fetchPlaceLocation: async (id) => {
        calls.push(['fetchPlaceLocation', id])
        return location
      },
      upsertVerifiedPlace: async (place) => {
        calls.push(['upsertVerifiedPlace', place])
        if (upsert instanceof Error) throw upsert
        return upsert
      },
    },
  }
}

describe('T-W3 resolve-place: 門と同意の確かめは Places の前', () => {
  it('開いていて同意済みなら、門 → 同意 → fetchPlaceLocation → upsertVerifiedPlace の順で places.id を返す。rpc に引数は渡さない(利用者の ID を使わない)', async () => {
    const client = fakeClient(OPEN_AGREED)
    const { deps, calls } = fakeDeps()
    assert.deepEqual(await runResolveUnsavedPlace(client, GP, deps), { ok: true, placeId: PLACE_ID })
    assert.deepEqual(client.order, [['shared_lists_search_open'], ['agreement_state']])
    assert.deepEqual(calls, [['fetchPlaceLocation', GP], ['upsertVerifiedPlace', PLACE]])
  })

  it('入口の門が閉じている(偽・エラー・投げる・真でない値)は closed で、同意の確かめにも Places にも places の書込にも触れない', async () => {
    for (const search of [
      { data: false, error: null },
      { data: null, error: null },
      { data: 'true', error: null },
      { data: true, error: { code: '42501' } },
      new Error('network'),
    ]) {
      const client = fakeClient({ shared_lists_search_open: search, agreement_state: { data: [stateRow()], error: null } })
      const { deps, calls } = fakeDeps()
      assert.deepEqual(await runResolveUnsavedPlace(client, GP, deps), { ok: false, reason: 'closed' })
      assert.deepEqual(calls, [])
      assert.deepEqual(client.order, [['shared_lists_search_open']])
    }
  })

  it('今の改定に未同意(notice_due が真)は consent_required で、Places にも places の書込にも触れない', async () => {
    const client = fakeClient({
      shared_lists_search_open: OPEN,
      agreement_state: {
        data: [stateRow({ agreed: false, notice_due: true, notice_effective_on: '2026.12.20', notice_ja: ['x'], notice_en: ['y'], notice_doc: 'terms', notice_version: 3 })],
        error: null,
      },
    })
    const { deps, calls } = fakeDeps()
    assert.deepEqual(await runResolveUnsavedPlace(client, GP, deps), { ok: false, reason: 'consent_required' })
    assert.deepEqual(calls, [])
  })

  it('notice_due が偽でも、agreed か lists_open が偽(登録の前の人など)は closed で、Places にも places の書込にも触れない', async () => {
    for (const over of [{ agreed: false }, { lists_open: false }, { agreed: false, lists_open: false }]) {
      const client = fakeClient({
        shared_lists_search_open: OPEN,
        agreement_state: { data: [stateRow({ notice_due: false, ...over })], error: null },
      })
      const { deps, calls } = fakeDeps()
      assert.deepEqual(await runResolveUnsavedPlace(client, GP, deps), { ok: false, reason: 'closed' })
      assert.deepEqual(calls, [])
    }
  })

  it('同意の状態が読めない(エラー・投げる・行が無い・形の違い)は closed(閉じる側)で、Places にも触れない', async () => {
    for (const state of [
      { data: null, error: { code: '42501' } },
      { data: [], error: null },
      { data: [{ agreed: 'yes' }], error: null },
      { data: null, error: null },
      new Error('network'),
    ]) {
      const client = fakeClient({ shared_lists_search_open: OPEN, agreement_state: state })
      const { deps, calls } = fakeDeps()
      assert.deepEqual(await runResolveUnsavedPlace(client, GP, deps), { ok: false, reason: 'closed' })
      assert.deepEqual(calls, [])
    }
  })

  it('店が実在しない・取れない(fetchPlaceLocation が null)は place_unavailable で、places に書かない', async () => {
    const { deps, calls } = fakeDeps({ location: null })
    assert.deepEqual(await runResolveUnsavedPlace(fakeClient(OPEN_AGREED), GP, deps), { ok: false, reason: 'place_unavailable' })
    assert.deepEqual(calls, [['fetchPlaceLocation', GP]])
  })

  it('places の書込が投げても place_unavailable(例外の文を返さない)', async () => {
    const { deps } = fakeDeps({ upsert: new Error('db down: secret detail') })
    const result = await runResolveUnsavedPlace(fakeClient(OPEN_AGREED), GP, deps)
    assert.deepEqual(result, { ok: false, reason: 'place_unavailable' })
    assert.ok(!JSON.stringify(result).includes('secret'))
  })

  it('置き方: 門の確かめ(readGate)が fetchPlaceLocation より前・実体の依存は動的に読む(server-only を静的に import しない)', () => {
    const src = readFileSync(new URL('../../places/resolve-place.ts', import.meta.url), 'utf8')
    const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const run = body.slice(body.indexOf('export async function runResolveUnsavedPlace'))
    assert.ok(run.indexOf('await readGate(client)') > 0)
    assert.ok(run.indexOf('await readGate(client)') < run.indexOf('deps.fetchPlaceLocation('))
    assert.ok(run.indexOf('deps.fetchPlaceLocation(') < run.indexOf('deps.upsertVerifiedPlace('))
    assert.doesNotMatch(body, /^import (?!type\b)[^\n]*(['"])(@\/lib\/supabase\/admin|\.\/details)\1/m, '静的に import していない(型だけの import は除く)')
    assert.match(body, /await import\('\.\/details'\)/)
    assert.match(body, /await import\('@\/lib\/supabase\/admin'\)/)
    assert.doesNotMatch(body, /server-only/)
    // module scope に client を置かない(createClient を呼ばない・secret の名前を持たない)
    assert.doesNotMatch(body, /createClient|SECRET|secretKey/i)
  })
})

describe('T-W4 受け口 POST /api/mobile/v1/shared-lists/place', () => {
  const raw = readFileSync(new URL('../../../app/api/mobile/v1/shared-lists/place/route.ts', import.meta.url), 'utf8')
  const route = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('handleMobileApi を通り(cookie の経路を使わない)、Zod は googlePlaceId だけ・形の違いは 400', () => {
    assert.match(route, /import \{ handleMobileApi \} from '@\/lib\/mobile-api\/handle'/)
    assert.match(route, /return await handleMobileApi\(request, async \(\{ supabase, body \}\) =>/)
    assert.match(route, /resolveUnsavedPlaceInputSchema\.safeParse\(body\)/)
    assert.match(route, /status: 400, body: \{ ok: false, reason: 'invalid_input' \}/)
    assert.doesNotMatch(route, /getVerifiedUser|createUserSupabase|cookies/)
    assert.match(route, /export const runtime = 'nodejs'/)
  })

  it('Places に至る道は resolve-place.ts の resolveUnsavedPlace だけ(fetchPlaceLocation・upsertVerifiedPlace・admin・details を import しない・user の ID を受け取らない)', () => {
    assert.match(route, /import \{ resolveUnsavedPlace \} from '@\/lib\/places\/resolve-place'/)
    assert.match(route, /await resolveUnsavedPlace\(supabase, parsed\.data\.googlePlaceId\)/)
    assert.doesNotMatch(route, /fetchPlaceLocation|upsertVerifiedPlace|supabase\/admin|lib\/places\/details/)
    assert.doesNotMatch(route, /\buser\b/)
    assert.equal((route.match(/resolveUnsavedPlace\(/g) ?? []).length, 1)
  })

  it('成功は 200 { ok: true, placeId }・店が取れないは 200・closed と consent_required は 403(理由をそのまま返す)', () => {
    assert.match(route, /if \(result\.ok\) return \{ status: 200, body: \{ ok: true, placeId: result\.placeId \} \}/)
    assert.match(route, /const status = result\.reason === 'place_unavailable' \? 200 : 403/)
    assert.match(route, /return \{ status, body: \{ ok: false, reason: result\.reason \} \}/)
  })
})

describe('T-W5 Server Action resolveUnsavedPlace(app/shared-list/actions.ts)', () => {
  const raw = readFileSync(new URL('../../../app/shared-list/actions.ts', import.meta.url), 'utf8')
  const actions = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('Zod → getVerifiedUser → resolve-place の順。client から来た ID は使わず(入力は googlePlaceId だけ)、本人の client(createUserSupabase)で確かめる', () => {
    const start = actions.indexOf('export async function resolveUnsavedPlace(input: unknown)')
    assert.ok(start > 0)
    const body = actions.slice(start, actions.indexOf('\n}\n', start))
    const parse = body.indexOf('resolveUnsavedPlaceInputSchema.safeParse(input)')
    const user = body.indexOf('await getVerifiedUser()')
    const resolve = body.indexOf('await resolvePlace(parsed.data.googlePlaceId)')
    assert.ok(parse > 0 && parse < user && user < resolve, 'Zod → getVerifiedUser → 確かめ')
    assert.match(body, /if \(!user\) return \{ ok: false, reason: 'unauthenticated' \}/)
    assert.match(actions, /resolveUnsavedPlace as resolvePlaceCore.*from '@\/lib\/places\/resolve-place'/)
    assert.match(actions, /resolvePlaceCore\(await createUserSupabase\(\), googlePlaceId\)/)
  })

  it('Google の入口は resolve-place.ts だけ(fetchPlaceLocation・upsertVerifiedPlace・admin・details を import しない)', () => {
    assert.doesNotMatch(actions, /fetchPlaceLocation|upsertVerifiedPlace|supabase\/admin|lib\/places\/details/)
    assert.deepEqual(
      [...actions.matchAll(/from '(@\/lib\/places\/[^']+)'/g)].map((m) => m[1]),
      ['@/lib/places/resolve-place'],
    )
  })

  it('作る・足すの核の env(shareEnv・ownerEnv)に、同じ確かめを resolvePlace として渡す', () => {
    for (const name of ['shareEnv', 'ownerEnv']) {
      const start = actions.indexOf(`function ${name}()`)
      assert.ok(start > 0, name)
      const body = actions.slice(start, actions.indexOf('\n}\n', start))
      assert.match(body, /\bresolvePlace,/, name)
    }
  })

  it('投票の道(voteEnv)は Google にも本人の確かめにも触れない(resolvePlace を持たない)', () => {
    const start = actions.indexOf('function voteEnv')
    const body = actions.slice(start, actions.indexOf('\n}\n', start))
    assert.doesNotMatch(body, /resolvePlace|getVerifiedUser/)
  })
})
