// 取り込みの画面に渡す値の読み(read-state.ts)。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { describe, it } from 'node:test'

// `read-state.ts` の `server-only` は Next の外では読めないので、この file の中だけ空にする。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier !== 'server-only') return nextResolve(specifier, context)
    return { url: 'data:text/javascript,export {}', shortCircuit: true }
  },
})
const { readPlaceImportState, readSavedPlaceIds, readSharedPlaceIds } = await import('../../place-import/read-state.ts')

const RESETS_AT = '2026-12-25T08:00:00+00:00'
const answerWith = (answer) => ({ abortSignal: async () => (answer instanceof Error ? Promise.reject(answer) : answer) })

describe('残りの件数の読み', () => {
  const row = {
    import_open: true,
    user_day_left: 15,
    all_day_left: 5,
    user_total_left: 40,
    all_total_left: 100,
    resets_at: RESETS_AT,
  }
  const client = (answer) => ({
    rpc: (name) => {
      assert.equal(name, 'place_import_state')
      return answerWith(answer)
    },
  })
  const closed = {
    open: false,
    userDayLeft: 0,
    allDayLeft: 0,
    userTotalLeft: 0,
    allTotalLeft: 0,
    dayLeft: 0,
    totalLeft: 0,
    resetsAt: null,
  }
  it('開いている時は、4 つの残りと時刻を返す。dayLeft と totalLeft は小さい方', async () => {
    assert.deepEqual(await readPlaceImportState(client({ data: [row], error: null })), {
      open: true,
      userDayLeft: 15,
      allDayLeft: 5,
      userTotalLeft: 40,
      allTotalLeft: 100,
      dayLeft: 5,
      totalLeft: 40,
      resetsAt: RESETS_AT,
    })
    const other = { ...row, user_day_left: 2, all_day_left: 15, user_total_left: 100, all_total_left: 7 }
    const read = await readPlaceImportState(client({ data: [other], error: null }))
    assert.deepEqual([read.dayLeft, read.totalLeft], [2, 7])
  })
  const without = (key) => Object.fromEntries(Object.entries(row).filter(([name]) => name !== key))
  const bad = {
    '門が閉じている': { data: [{ ...row, import_open: false }], error: null },
    'DB の誤り(関数がまだ無い)': { data: null, error: { code: 'PGRST202' } },
    '0 行': { data: [], error: null },
    '形の違い': { data: [{ ...row, user_day_left: '15' }], error: null },
    '前の形の返り(day_left・total_left)': {
      data: [{ import_open: true, day_left: 15, total_left: 100, resets_at: RESETS_AT }],
      error: null,
    },
    ...Object.fromEntries(
      ['user_day_left', 'all_day_left', 'user_total_left', 'all_total_left'].map((key) => [
        `${key} の列が無い`,
        { data: [without(key)], error: null },
      ]),
    ),
    '通信の失敗': new TypeError('fetch failed'),
  }
  for (const [name, answer] of Object.entries(bad)) {
    it(`${name}: 閉じる側`, async () => assert.deepEqual(await readPlaceImportState(client(answer)), closed))
  }
})

for (const [name, read, expectedTable] of [
  ['保存した店', readSavedPlaceIds, 'saved_places'],
  ['一時リストの店', readSharedPlaceIds, 'shared_list_places'],
]) {
  describe(`${name}の Place ID の読み`, () => {
    const client = (answer) => ({
      from: (table) => {
        assert.equal(table, expectedTable)
        return {
          select: (columns) => {
            assert.equal(columns, 'places!inner(google_place_id)')
            return answerWith(answer)
          },
        }
      },
    })
    it('Google の Place ID だけを返す', async () => {
      const data = [{ places: { google_place_id: 'ChIJa' } }, { places: { google_place_id: 'ChIJb' } }]
      assert.deepEqual(await read(client({ data, error: null })), ['ChIJa', 'ChIJb'])
    })
    it('失敗と例外は空の並び。投げない', async () => {
      assert.deepEqual(await read(client({ data: null, error: { code: '42501' } })), [])
      assert.deepEqual(await read(client(new TypeError('fetch failed'))), [])
      const throwing = {
        from: () => {
          throw new Error('boom')
        },
      }
      assert.deepEqual(await read(throwing), [])
    })
  })
}
