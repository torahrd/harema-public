// T-W1〜T-W3: 配線(ソースの照合)。route・実物の依存・web の 2 ページ。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(p, import.meta.url), 'utf8'))

const route = read('../../../app/api/mobile/v1/saved-places/refresh/route.ts')
const wiring = read('../refresh-stale.ts')
const core = read('../refresh-stale-core.ts')
const mapPage = read('../../../app/(app)/map/page.tsx')
const savedPage = read('../../../app/(app)/saved/page.tsx')
const memoPage = read('../../../app/(app)/memo/page.tsx')

describe('T-W1 route', () => {
  it('export は POST と runtime だけ', () => {
    const names = [...route.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1])
    assert.deepEqual(names.sort(), ['POST', 'runtime'])
    assert.match(route, /export const runtime = 'nodejs'/)
  })
  it('handleMobileApi を通り、runMobileRefreshStale に本人の client の deps を渡す', () => {
    assert.ok(route.includes('handleMobileApi('))
    assert.ok(route.includes('runMobileRefreshStale('))
    assert.ok(route.includes('createMobileRefreshStaleDeps(supabase)'))
  })
  it('cookie・admin・Places を直接 import しない', () => {
    assert.ok(!/cookies\(|next\/headers|supabase\/admin|places\/details/.test(route))
  })
})

describe('T-W2 refresh-stale.ts(配線)', () => {
  it('実物の依存は fetchPlaceLocation と upsertVerifiedPlace だけ', () => {
    assert.match(wiring, /fetchLocation: fetchPlaceLocation/)
    assert.match(wiring, /upsert: upsertVerifiedPlace/)
    assert.equal((wiring.match(/upsertVerifiedPlace/g) ?? []).length, 2) // import と deps
    assert.ok(!/createAdminClient|createClient\(|fetch\(/.test(wiring))
  })
  it('readRows は渡された client の saved_places を読み、user_id で絞らない・失敗は投げる', () => {
    assert.match(wiring, /supabase\s*\.from\('saved_places'\)\s*\.select\('status, places\(google_place_id, cached_at\)'\)/)
    // 店データの座標の列は scope が memo の時だけ読む
    assert.match(wiring, /if \(scope === 'memo'\) \{[\s\S]{0,120}?\.select\('status, shop_latitude, places\(google_place_id, cached_at\)'\)/)
    assert.equal((wiring.match(/shop_latitude/g) ?? []).length, 1)
    assert.ok(!/\.eq\('user_id'/.test(wiring))
    assert.match(wiring, /if \(error\) throw error/)
  })
  it('失敗があれば refreshStalePlaces が AggregateError を投げる', () => {
    const start = wiring.indexOf('export async function refreshStalePlaces')
    const end = wiring.indexOf('export function createMobileRefreshStaleDeps')
    const body = wiring.slice(start, end)
    assert.match(body, /if \(result\.failures\.length > 0\) \{\s*throw new AggregateError\(/)
  })
  it('report は console.error・module scope に client を置かない', () => {
    assert.match(wiring, /report: \(error\) => console\.error\(error\)/)
    assert.ok(!/^const\s+\w+\s*=\s*create\w*Client\(/m.test(wiring))
  })
  it('核は server-only の物・admin・Places を import しない(値の import は shared だけ)', () => {
    const imports = [...core.matchAll(/(?:^|\n)import\s(?!type)[\s\S]*?\sfrom\s+'([^']+)'/g)].map((m) => m[1])
    assert.deepEqual(imports, ['@harema/shared/constants', '@harema/shared/validations'])
  })
})

describe('T-W3 web の 3 ページ', () => {
  it('map は after() の中で refreshTargets(rows ?? [], \'map\') を渡す', () => {
    const body = mapPage.slice(mapPage.indexOf('after('), mapPage.indexOf('const savedPlaces'))
    assert.match(body, /refreshStalePlaces\(supabase, refreshTargets\(rows \?\? \[\], 'map'\)\)/)
  })
  it('saved は after() の中で refreshTargets(rows ?? [], \'saved\') を渡す', () => {
    const body = savedPage.slice(savedPage.indexOf('after('), savedPage.indexOf('const savedRows'))
    assert.match(body, /refreshStalePlaces\(supabase, refreshTargets\(rows \?\? \[\], 'saved'\)\)/)
  })
  it('memo は after() の中で refreshTargets(saved ?? [], \'memo\') の 1 本だけを渡す', () => {
    assert.match(memoPage, /after\(\(\) => refreshStalePlaces\(supabase, refreshTargets\(saved \?\? \[\], 'memo'\)\)\)/)
    assert.equal((memoPage.match(/refreshTargets\(/g) ?? []).length, 1)
    // 店データの座標が在る行を除く判定が、いつも素通りにならない
    assert.match(memoPage, /\.select\(\s*'[^']*\bshop_latitude\b/)
  })
  it('memo の open は、本人の同意の口(readShopFieldsOpen)が読んだ値だけ', () => {
    const [names, reads] = memoPage.match(/const \[([^=]*)\] = await Promise\.all\(\[([\s\S]*?)\n  \]\)/)?.slice(1) ?? ['', '']
    assert.match(names, /, open$/)
    assert.match(reads, /readShopFieldsOpen\(supabase\),$/)
    assert.match(memoPage, /\sopen=\{open\}\s/)
  })
})
