// T7: 「保存した店」の行・件数・店名をどこから出すか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { claimDisplayFetch, countByStatus, namedDisplays, toSavedRows } from '../saved-rows.ts'

const place = (id) => ({ google_place_id: id, latitude: 35.1, longitude: 139.1 })
const saved = (id, over = {}) => ({ id, status: 'want_to_go', shop_name: null, area: null, shop_latitude: null, shop_longitude: null, places: place(`g${id}`), ...over })
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('行と件数', () => {
  const records = [
    saved('1', { shop_name: 'ためしの店', area: '恵比寿' }),
    saved('2', { shop_name: '名前だけの店', places: null }),
    saved('3', { status: 'no_thanks' }),
  ]
  it('places の無い行は出さない。ほかの行は並びを保ち、名前・場所・リストを持つ', () => {
    const rows = toSavedRows(records, new Map([['1', ['a']]]))
    assert.deepEqual(rows, [
      { id: '1', status: 'want_to_go', googlePlaceId: 'g1', position: { lat: 35.1, lng: 139.1 }, listIds: ['a'], shopName: 'ためしの店', area: '恵比寿' },
      { id: '3', status: 'no_thanks', googlePlaceId: 'g3', position: { lat: 35.1, lng: 139.1 }, listIds: [], shopName: null, area: null },
    ])
  })
  it('座標は places の物。無い時だけ本人の行の物で、どちらも無ければ null', () => {
    const own = { shop_latitude: 36.2, shop_longitude: 140.2 }
    const empty = { google_place_id: 'g', latitude: null, longitude: null }
    const rows = toSavedRows([saved('1', { ...own, places: empty }), saved('2', own), saved('3', { places: empty })], new Map())
    assert.deepEqual(rows.map((row) => row.position), [{ lat: 36.2, lng: 140.2 }, { lat: 35.1, lng: 139.1 }, null])
  })
  it('件数は、出している行から数える', () => {
    assert.deepEqual(countByStatus(toSavedRows(records, new Map())), { want_to_go: 1, visit_again: 0, no_thanks: 1 })
    assert.match(read('../../(app)/saved/page.tsx'), /counts=\{countByStatus\(savedRows\)\}/)
  })
})

describe('店名をどこから出すか', () => {
  const rows = toSavedRows(
    [saved('1', { shop_name: 'ためしの店', area: '恵比寿' }), saved('2', { shop_name: '場所の無い店' }), saved('3', { area: '渋谷' })],
    new Map(),
  )
  const named = namedDisplays(rows)
  it('名前の在る行は、その名前と場所を出す。場所が無ければ 2 行目は空。名前の無い行は持たない', () => {
    assert.deepEqual([...named], [
      ['g1', { displayName: 'ためしの店', formattedAddress: '恵比寿' }],
      ['g2', { displayName: '場所の無い店', formattedAddress: '' }],
    ])
  })
  it('名前の在る行は取らない。無い行は 1 回だけ取る', () => {
    const started = new Set()
    assert.deepEqual(['g1', 'g2', 'g3', 'g3'].map((id) => claimDisplayFetch(id, named, started)), [false, false, true, false])
    assert.deepEqual([...started], ['g3'])
  })
  it('画面: 取る口は 1 つで、その判定を通る。行と一時リストを作るシートは、名前の在る店の表示も持つ', () => {
    const src = read('../saved-list-screen.tsx')
    assert.equal(src.split('loadDisplay(').length - 1, 1)
    assert.match(src, /if \(!claimDisplayFetch\(googlePlaceId, named, startedRef\.current\)\) return\s+void loadDisplay\(places, googlePlaceId\)/)
    assert.ok(src.includes('new Map([...displays, ...named])'))
    assert.ok(src.includes('display={shownDisplays.get(row.googlePlaceId)}'))
    assert.ok(src.includes('displays={shownDisplays}'))
    assert.ok(src.includes('ensureName={handleRowVisible}'))
  })
})
