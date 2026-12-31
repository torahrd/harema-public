// 見る画面の読み(view-read.ts): token の形・引数は p_token だけ(印を送らない)・15 列(行の id・名前・ジャンル・場所・座標・専用のメモ・票の数・投票者)・0 行・エラー・店 0 個・出典の扱い。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readSharedListView } from '../view-read.ts'

const T = 'e'.repeat(64)

function client(result) {
  const calls = []
  return {
    calls,
    rpc: (name, args) => {
      calls.push([name, args])
      return { abortSignal: () => (typeof result === 'function' ? result() : Promise.resolve(result)) }
    },
  }
}

const row = (over = {}) => ({
  list_name: '忘年会',
  expires_at: '2026-12-31T00:00:00+00:00',
  position: 0,
  google_place_id: 'ChIJ1',
  source_url: 'https://example.com/a',
  source_title: '題',
  memo: null,
  votes: 0,
  voters: [],
  row_id: 'row-0',
  shop_name: null,
  genre: null,
  area: null,
  shop_latitude: null,
  shop_longitude: null,
  ...over,
})
const EMPTY = { shopName: null, genre: null, area: null, location: null }

describe('見る画面の読み', () => {
  it('形の違う token は DB に触れず null', async () => {
    for (const bad of ['', 'x', 'E'.repeat(64), null, undefined, 5]) {
      const c = client({ data: [row()], error: null })
      assert.equal(await readSharedListView(c, bad), null)
      assert.equal(c.calls.length, 0)
    }
  })

  it('p_token だけで呼ぶ(印・ニックネームなどほかの引数を送らない。第 3 引数が在っても無視する)', async () => {
    const c = client({ data: [row()], error: null })
    await readSharedListView(c, T, '0123456789abcdef0123456789abcdef')
    assert.deepEqual(c.calls, [['shared_list_view', { p_token: T }]])
  })

  it('15 列を読み、位置の順に返す(専用のメモ・票の数・投票者を投票した順で)', async () => {
    const c = client({
      data: [
        row({ position: 1, google_place_id: 'B', memo: '個室あり\n8 人', votes: 2, voters: ['たなか', 'Yuki'], row_id: 'row-b', shop_name: 'ためしの店', genre: 'カフェ', area: '恵比寿' }),
        row({ position: 0, google_place_id: 'A', source_url: null, source_title: '残らない題', memo: null, votes: 0, voters: [] }),
      ],
      error: null,
    })
    const view = await readSharedListView(c, T)
    assert.deepEqual(view, {
      name: '忘年会',
      expiresAt: '2026-12-31T00:00:00+00:00',
      places: [
        { ...EMPTY, position: 0, rowId: 'row-0', googlePlaceId: 'A', sourceUrl: null, sourceTitle: null, memo: null, votes: 0, voters: [] },
        {
          position: 1,
          rowId: 'row-b',
          googlePlaceId: 'B',
          shopName: 'ためしの店',
          genre: 'カフェ',
          area: '恵比寿',
          location: null,
          sourceUrl: 'https://example.com/a',
          sourceTitle: '題',
          memo: '個室あり\n8 人',
          votes: 2,
          voters: ['たなか', 'Yuki'],
        },
      ],
    })
  })

  it('Google の番号の無い店は、座標が在れば location、書いた字だけなら null。全体は読める', async () => {
    const view = await readSharedListView(
      client({
        data: [
          row({ google_place_id: null, shop_name: '店のデータの店', shop_latitude: 35.1, shop_longitude: 139.1 }),
          row({ position: 1, google_place_id: null, shop_name: '書いた字だけの店' }),
        ],
        error: null,
      }),
      T,
    )
    assert.deepEqual(view?.places.map(({ googlePlaceId, location }) => [googlePlaceId, location]), [[null, { lat: 35.1, lng: 139.1 }], [null, null]])
  })

  it('戻りの値にニックネームの照合の値・投票した日時などの列が在っても、返さない(読む列だけを写す)', async () => {
    const view = await readSharedListView(
      client({ data: [row({ nickname_key: 'yuki', voted_at: '2026-12-01T00:00:00Z', user_id: 'u' })], error: null }),
      T,
    )
    assert.deepEqual(Object.keys(view.places[0]).sort(), [
      'area',
      'genre',
      'googlePlaceId',
      'location',
      'memo',
      'position',
      'rowId',
      'shopName',
      'sourceTitle',
      'sourceUrl',
      'voters',
      'votes',
    ])
  })

  it('店が 0 の時の 1 行(店の列が全部 null)は places が空', async () => {
    const one = row({ position: null, google_place_id: null, source_url: null, source_title: null, memo: null, votes: null, voters: null, row_id: null })
    const view = await readSharedListView(client({ data: [one], error: null }), T)
    assert.deepEqual(view?.places, [])
    assert.equal(view?.name, '忘年会')
  })

  it('0 行・エラー・投げる・形の違う戻りは null(メモ・票・投票者の型違いを含む)', async () => {
    assert.equal(await readSharedListView(client({ data: [], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: null, error: { code: '42501' } }), T), null)
    assert.equal(await readSharedListView(client(() => Promise.reject(new Error('x'))), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ list_name: 3 })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ google_place_id: 5 })], error: null }), T), null)
    for (const over of [{ row_id: null }, { shop_name: 5 }, { genre: 5 }, { area: 5 }, { google_place_id: '' }]) {
      assert.equal(await readSharedListView(client({ data: [row(over)], error: null }), T), null, JSON.stringify(over))
    }
    assert.equal(await readSharedListView(client({ data: [row({ position: 'a' })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ memo: 5 })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ votes: '1' })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ votes: -1 })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ votes: 1.5 })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ voters: null })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ voters: 'たなか' })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ voters: [1] })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ voters: [''] })], error: null }), T), null)
    assert.equal(await readSharedListView(client({ data: [row({ voters: Array.from({ length: 101 }, (_, i) => `n${i}`) })], error: null }), T), null)
  })

  it('投票者は 100 人までを返す', async () => {
    const names = Array.from({ length: 100 }, (_, i) => `n${i}`)
    const view = await readSharedListView(client({ data: [row({ votes: 100, voters: names })], error: null }), T)
    assert.equal(view?.places[0]?.voters.length, 100)
  })
})
