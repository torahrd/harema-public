// W1〜W3・C7: 配線(ソースの照合)。実物の依存・iPhone の受け口・web の `/memo`。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(p, import.meta.url), 'utf8'))
const count = (src, text) => src.split(text).length - 1

const wiring = read('../name-fill.ts')
const core = read('../name-fill-core.ts')
const route = read('../../../app/api/mobile/v1/saved-places/refresh/route.ts')
const memoPage = read('../../../app/(app)/memo/page.tsx')

describe('W1 name-fill.ts(実物の依存)', () => {
  it('Google を呼ぶのは matchGooglePlace だけで、管理権限の client も使わない', () => {
    assert.match(wiring, /match: matchGooglePlace,/)
    assert.equal(count(wiring, 'matchGooglePlace'), 2) // import と deps
    assert.ok(!/fetch\(|supabase\/admin|places\/details|\.\/details|createAdminClient|createClient\(/.test(wiring))
  })
  it('DB は渡された client の RPC 2 つだけ(表を直に読み書きしない)', () => {
    assert.deepEqual([...wiring.matchAll(/\.rpc\('(\w+)'/g)].map((m) => m[1]), ['claim_shop_name_checks', 'finish_shop_name_check'])
    assert.ok(!/\.from\(/.test(wiring))
    assert.equal(count(wiring, 'if (error) throw error'), 2)
  })
  it('核が match に渡すのは name・latitude・longitude だけ', () => {
    assert.equal(count(core, 'deps.match('), 1)
    assert.ok(core.includes('deps.match({ name, latitude, longitude })'))
  })
  it('行を Zod で確かめ、番号は z.int()', () => {
    assert.ok(wiring.includes('claimRowsSchema.parse(data)'))
    assert.match(wiring, /shop_id: z\.int\(\)/)
  })
  it('行の詰め替えと finish の引数が、同じ役の項目に対応する(取り違えると、どの店も名前が付かないまま終わる)', () => {
    const pairs = (src) => [...src.matchAll(/(\w+): ([\w.]+),/g)].map((m) => [m[1], m[2]])
    const mapped = wiring.slice(wiring.indexOf('.map((row) => ({'), wiring.indexOf('match: matchGooglePlace'))
    assert.deepEqual(pairs(mapped), [
      ['savedPlaceId', 'row.saved_place_id'],
      ['googlePlaceId', 'row.google_place_id'],
      ['shopId', 'row.shop_id'],
      ['name', 'row.shop_name'],
      ['latitude', 'row.latitude'],
      ['longitude', 'row.longitude'],
    ])
    const finish = wiring.slice(wiring.indexOf("rpc('finish_shop_name_check'"), wiring.indexOf('return data'))
    assert.match(wiring, /finish: async \(savedPlaceId, shopId\) =>/)
    assert.deepEqual(pairs(finish), [
      ['p_saved_place_id', 'savedPlaceId'],
      ['p_shop_id', 'shopId'],
    ])
  })
  it('同時に 4 店まで', () => {
    assert.match(wiring, /const CONCURRENCY = 4\n/)
    assert.ok(wiring.includes('{ concurrency: CONCURRENCY }'))
  })
  it('核の値の import は 0 件', () => {
    assert.ok(!/(?:^|\n)import\s(?!type)/.test(core))
  })
})

describe('C7 ログ', () => {
  it('1 行だけで、入るのは核の結果の件数と真偽だけ・誤りを出さない', () => {
    assert.equal((wiring.match(/console\.\w+/g) ?? []).length, 1)
    const line = wiring.slice(wiring.indexOf('console.log('))
    assert.deepEqual(
      [...line.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]),
      ['places', 'calls', 'filled', 'unmatched', 'failed', 'stopped'].map((key) => `result.${key}`),
    )
    assert.ok(!/console\./.test(core))
  })
  it('確かめる店が無く、止まってもいない時は出さない', () => {
    assert.match(wiring, /if \(result\.places === 0 && !result\.stopped\) return\n\s*console\.log\(/)
  })
})

describe('W2 iPhone の受け口', () => {
  it('200 の時だけ、応答の後に走らせる(待たない)', () => {
    assert.ok(route.includes('if (result.status === 200) after(() => fillShopNames(supabase))'))
    assert.equal(count(route, 'fillShopNames('), 1)
    assert.match(route, /import \{ after \} from 'next\/server'/)
  })
  it('export は POST と runtime だけで、応答は今の核の結果のまま', () => {
    const names = [...route.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1])
    assert.deepEqual(names.sort(), ['POST', 'runtime'])
    assert.match(route, /const result = await runMobileRefreshStale\(body, createMobileRefreshStaleDeps\(supabase\)\)/)
    assert.match(route, /return result\n/)
  })
})

describe('W3 web の /memo', () => {
  it('after() の中で 1 回だけ呼び、本人と登録の確かめより後に在る', () => {
    const call = 'after(() => fillShopNames(supabase))'
    assert.equal(count(memoPage, call), 1)
    assert.equal(count(memoPage, 'fillShopNames('), 1)
    const at = memoPage.indexOf(call)
    assert.ok(memoPage.indexOf('await getVerifiedUser()') > 0 && memoPage.indexOf('await getVerifiedUser()') < at)
    assert.ok(memoPage.indexOf("redirect('/onboarding')") > 0 && memoPage.indexOf("redirect('/onboarding')") < at)
  })
})
