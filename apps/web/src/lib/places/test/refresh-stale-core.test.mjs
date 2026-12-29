// T-C1〜T-C7: 座標が消えた保存の店を取り直す核(refresh-stale-core.ts)。偽の依存だけ。ネットワーク・DB は使わない。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  refreshTargets,
  runMobileRefreshStale,
  runStaleRefresh,
} from '../refresh-stale-core.ts'

const NOW = Date.parse('2026-11-30T00:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString()
const place = (id, daysAgo = 31) => ({ google_place_id: id, cached_at: iso(daysAgo) })
const row = (status, id, daysAgo) => ({ status, places: id === null ? null : place(id, daysAgo) })
const resolved = (id) => ({ googlePlaceId: id, latitude: 35, longitude: 139 })

function makeDeps({ fetchLocation, upsert } = {}) {
  const calls = { fetch: [], upsert: [] }
  return {
    calls,
    deps: {
      fetchLocation: async (id) => {
        calls.fetch.push(id)
        return fetchLocation ? fetchLocation(id) : resolved(id)
      },
      upsert: async (p) => {
        calls.upsert.push(p.googlePlaceId)
        if (upsert) await upsert(p)
      },
      now: () => NOW,
      random: () => 0.5,
    },
  }
}

const ROWS = [
  row('want_to_go', 'a'),
  row('visit_again', 'b'),
  row('no_thanks', 'c'),
  row('want_to_go', null),
  row('no_thanks', null),
]

describe('refreshTargets', () => {
  it('T-C1 map は 行きたい・また行きたいだけ(places が null の行は落ちる)', () => {
    assert.deepEqual(
      refreshTargets(ROWS, 'map').map((p) => p.google_place_id),
      ['a', 'b'],
    )
  })
  it('T-C2 saved は もういいだけ(places が null の行は落ちる)', () => {
    assert.deepEqual(
      refreshTargets(ROWS, 'saved').map((p) => p.google_place_id),
      ['c'],
    )
  })
  it('R map・saved は店データの座標が在っても対象のまま(今の画面と出回っているアプリのピンを保つ)', () => {
    const rows = ROWS.map((r) => ({ ...r, shop_latitude: 35 }))
    assert.deepEqual(refreshTargets(rows, 'map').map((p) => p.google_place_id), ['a', 'b'])
    assert.deepEqual(refreshTargets(rows, 'saved').map((p) => p.google_place_id), ['c'])
  })
  it('R memo は全部の状態のうち、店データの座標の無い行だけ', () => {
    const rows = [...ROWS, { ...row('want_to_go', 'own'), shop_latitude: 35.1 }, { ...row('visit_again', 'zero'), shop_latitude: 0 }, { ...row('no_thanks', 'none'), shop_latitude: null }]
    assert.deepEqual(refreshTargets(rows, 'memo').map((p) => p.google_place_id), ['a', 'b', 'c', 'none'])
  })
})

describe('runStaleRefresh', () => {
  it('T-C3 29 日以内の行は fetch しない', async () => {
    const { deps, calls } = makeDeps()
    const result = await runStaleRefresh([place('fresh1', 1), place('fresh2', 29)], deps)
    assert.equal(calls.fetch.length, 0)
    assert.deepEqual(result, { picked: 0, refreshed: 0, failures: [] })
  })
  it('T-C3 古い行が 30 件なら fetch はちょうど 20 回', async () => {
    const { deps, calls } = makeDeps()
    const places = Array.from({ length: 30 }, (_, i) => place(`p${i}`, 40))
    const result = await runStaleRefresh(places, deps)
    assert.equal(calls.fetch.length, 20)
    assert.equal(new Set(calls.fetch).size, 20)
    assert.equal(result.picked, 20)
    assert.equal(result.refreshed, 20)
  })
  it('T-C3 読めない cached_at は古い扱い', async () => {
    const { deps, calls } = makeDeps()
    await runStaleRefresh([{ google_place_id: 'bad', cached_at: 'not-a-date' }], deps)
    assert.deepEqual(calls.fetch, ['bad'])
  })
  it('T-C4 fetch が null の行は upsert しない・refreshed に数えない', async () => {
    const { deps, calls } = makeDeps({ fetchLocation: (id) => (id === 'gone' ? null : resolved(id)) })
    const result = await runStaleRefresh([place('gone'), place('ok')], deps)
    assert.deepEqual(calls.upsert, ['ok'])
    assert.equal(result.picked, 2)
    assert.equal(result.refreshed, 1)
    assert.deepEqual(result.failures, [])
  })
  it('T-C4 upsert が投げても残りは進む・failures に理由が入る', async () => {
    const boom = new Error('upsert failed')
    const { deps, calls } = makeDeps({
      upsert: (p) => {
        if (p.googlePlaceId === 'bad') throw boom
      },
    })
    const result = await runStaleRefresh([place('bad'), place('ok1'), place('ok2')], deps)
    assert.equal(calls.fetch.length, 3)
    assert.equal(result.refreshed, 2)
    assert.deepEqual(result.failures, [boom])
  })
  it('T-C4 fetch が投げても failures に入り、投げない', async () => {
    const boom = new Error('fetch failed')
    const { deps } = makeDeps({
      fetchLocation: (id) => {
        if (id === 'bad') throw boom
        return resolved(id)
      },
    })
    const result = await runStaleRefresh([place('bad'), place('ok')], deps)
    assert.equal(result.refreshed, 1)
    assert.deepEqual(result.failures, [boom])
  })
})

function makeMobileDeps({ rows = ROWS, refresh, readRows } = {}) {
  const log = { readRows: 0, fetch: [], reports: [], refreshInput: null }
  const { deps: staleDeps } = makeDeps()
  return {
    log,
    deps: {
      readRows: async () => {
        log.readRows += 1
        if (readRows) return readRows()
        return rows
      },
      refresh:
        refresh ??
        (async (places) => {
          log.refreshInput = places.map((p) => p.google_place_id)
          return runStaleRefresh(places, {
            ...staleDeps,
            fetchLocation: async (id) => {
              log.fetch.push(id)
              return resolved(id)
            },
          })
        }),
      report: (error) => log.reports.push(error),
    },
  }
}

describe('runMobileRefreshStale', () => {
  for (const body of [{}, { scope: 'all' }, [], null, 'map', { scope: 1 }]) {
    it(`T-C5 本文 ${JSON.stringify(body)} は 400 invalid_input で readRows も fetch も 0 回`, async () => {
      const { deps, log } = makeMobileDeps()
      const result = await runMobileRefreshStale(body, deps)
      assert.deepEqual(result, { status: 400, body: { ok: false, error: 'invalid_input' } })
      assert.equal(log.readRows, 0)
      assert.equal(log.fetch.length, 0)
    })
  }

  it('T-C6 本文に余分な鍵(googlePlaceIds など)があっても、fetch に渡る ID は readRows の物だけ', async () => {
    const { deps, log } = makeMobileDeps()
    const result = await runMobileRefreshStale(
      { scope: 'map', googlePlaceIds: ['evil1', 'evil2'], google_place_id: 'evil3', ids: ['evil4'] },
      deps,
    )
    assert.equal(result.status, 200)
    assert.deepEqual(log.fetch.sort(), ['a', 'b'])
  })

  it("T-C6 scope 'saved' は もういい の行の ID だけ", async () => {
    const { deps, log } = makeMobileDeps()
    await runMobileRefreshStale({ scope: 'saved' }, deps)
    assert.deepEqual(log.fetch, ['c'])
  })

  it('T-C7 成功は { ok: true, refreshed } の 2 つの鍵だけ(識別子・座標を含めない)', async () => {
    const { deps, log } = makeMobileDeps()
    const result = await runMobileRefreshStale({ scope: 'map' }, deps)
    assert.deepEqual(result, { status: 200, body: { ok: true, refreshed: 2 } })
    assert.deepEqual(Object.keys(result.body).sort(), ['ok', 'refreshed'])
    assert.equal(log.reports.length, 0)
  })

  it('T-C7 取り直す物が無ければ refreshed 0 の 200', async () => {
    const { deps } = makeMobileDeps({ rows: [row('want_to_go', 'fresh', 1)] })
    const result = await runMobileRefreshStale({ scope: 'map' }, deps)
    assert.deepEqual(result, { status: 200, body: { ok: true, refreshed: 0 } })
  })

  it('T-C7 一部失敗は report が 1 回・応答は成功した件数の 200(失敗の中身は応答に出ない)', async () => {
    const boom = new Error('secret-ish detail')
    const { deps, log } = makeMobileDeps({
      refresh: async () => ({ picked: 3, refreshed: 2, failures: [boom] }),
    })
    const result = await runMobileRefreshStale({ scope: 'map' }, deps)
    assert.deepEqual(result, { status: 200, body: { ok: true, refreshed: 2 } })
    assert.equal(log.reports.length, 1)
    assert.ok(log.reports[0] instanceof AggregateError)
    assert.deepEqual(log.reports[0].errors, [boom])
    assert.ok(!JSON.stringify(result).includes('secret'))
  })

  it('T-C7 readRows が投げたら核も投げる(包みが 500 にする)・取り直しには進まない', async () => {
    const boom = new Error('read failed')
    const { deps, log } = makeMobileDeps({
      readRows: () => {
        throw boom
      },
    })
    await assert.rejects(runMobileRefreshStale({ scope: 'map' }, deps), boom)
    assert.equal(log.fetch.length, 0)
  })
})
