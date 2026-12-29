// 取り込みのファイルの読み(F-1〜F-3)と、店の番号から Place ID を組む所(N-1・N-2)。中身は全て架空(N の番号は公式の文書の例)。harema#119
// F-4 は、日本語のアカウントの実例(2026-10 の書き出し)と同じフォルダ名・ファイル名・見出し・URL の形の見本。店の番号とメモは架空。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deflateRawSync, gzipSync } from 'node:zlib'
import { placeIdFromMapsUrl, readPlaceImportFiles } from '@harema/shared/place-import'

const utf8 = (text) => new TextEncoder().encode(text)
const file = (name, bytes) => ({
  name,
  size: bytes.byteLength,
  arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
})

/** 架空の zip を組む。`method` 8 = deflate・0 = 無圧縮。`size` は書き込む「展開後の大きさ」(偽れる)。 */
function zip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data, method = 8, size, flags = 0x800 } of entries) {
    const path = utf8(name)
    const body = method === 8 ? deflateRawSync(data) : data
    const local = new Uint8Array(30 + path.length + body.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(26, path.length, true)
    local.set(path, 30)
    local.set(body, 30 + path.length)
    const central = new Uint8Array(46 + path.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(8, flags, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, body.length, true)
    cv.setUint32(24, size ?? data.length, true)
    cv.setUint16(28, path.length, true)
    cv.setUint32(42, offset, true)
    central.set(path, 46)
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centrals.reduce((n, c) => n + c.length, 0), true)
  ev.setUint32(16, offset, true)
  return new Uint8Array(Buffer.concat([...locals, ...centrals, end]))
}

const url = (n, name = 'x') => `https://www.google.com/maps/place/${name}/data=!4m2!3m1!1s0x60188b0000000001:0x${n.toString(16)}`
const id = (n) => placeIdFromMapsUrl(url(n))

// 店 4 つ(改行と引用符の入ったメモ・コメントだけの店・名前の空の店・組めない店)
const body = [
  `みほん食堂,"一行目`,
  `二行目, ""おすすめ""",${url(1)},,`,
  `喫茶みほん,,${url(2)},,コメントのほう`,
  `,メモ三,${url(3, '%E3%81%BF%E3%81%BB%E3%82%93%E9%85%92%E5%A0%B4')},,`,
  `番号なしの店,,https://www.google.com/maps/place/x/data=!4m2,,`,
].join('\r\n')
const HEADERS = {
  英語: 'Title,Note,URL,Tags,Comment',
  日本語: 'タイトル,メモ,URL,タグ,コメント',
  知らない語: 'Titre,Remarque,Lien,Balises,Commentaire',
}
const csvText = (header, preamble = '') => `${preamble}${header}\r\n,,,,\r\n${body}\r\n`
const expected = (name) => ({
  ok: true,
  lists: [
    {
      name,
      places: [
        { placeId: id(1), name: 'みほん食堂', memo: '一行目\n二行目, "おすすめ"' },
        { placeId: id(2), name: '喫茶みほん', memo: 'コメントのほう' },
        { placeId: id(3), name: 'みほん酒場', memo: 'メモ三' },
      ],
      unresolved: ['番号なしの店'],
      memoCut: 0,
    },
  ],
})

describe('F-1 形が違っても同じ行が取れる', () => {
  for (const [language, header] of Object.entries(HEADERS)) {
    it(`見出しが${language}の CSV 単体`, async () => {
      assert.deepEqual(await readPlaceImportFiles([file('行きたい店.csv', utf8(csvText(header)))]), expected('行きたい店'))
    })
    it(`見出しが${language}・BOM・前書きつき`, async () => {
      const text = `\uFEFF${csvText(header, 'リストの説明の行\r\n\r\n')}`
      assert.deepEqual(await readPlaceImportFiles([file('行きたい店.csv', utf8(text))]), expected('行きたい店'))
    })
    it(`見出しが${language}・日本語名のフォルダの zip`, async () => {
      const bytes = zip([
        { name: 'Takeout/保存済み/', data: utf8(''), method: 0 },
        { name: 'Takeout/保存済み/行きたい店.csv', data: utf8(csvText(header)) },
        { name: 'Takeout/保存済み/概要.html', data: utf8('<p>x</p>') },
      ])
      assert.deepEqual(await readPlaceImportFiles([file('takeout-1.zip', bytes)]), expected('行きたい店'))
    })
  }
  it('無圧縮の zip も読める', async () => {
    const bytes = zip([{ name: 'a/行きたい店.csv', data: utf8(csvText(HEADERS.英語)), method: 0 }])
    assert.deepEqual(await readPlaceImportFiles([file('t.zip', bytes)]), expected('行きたい店'))
  })
  it('見出しの行が無くても同じ行が取れる', async () => {
    assert.deepEqual(await readPlaceImportFiles([file('行きたい店.csv', utf8(body))]), expected('行きたい店'))
  })
  it('URL の列が 3 列目でなくても読める(店名,URL の 2 列・URL が最初の列)', async () => {
    const two = await readPlaceImportFiles([file('a.csv', utf8(`Title,URL\nみほん食堂,${url(1)}\n`))])
    assert.deepEqual(two.lists[0].places, [{ placeId: id(1), name: 'みほん食堂', memo: '' }])
    const first = await readPlaceImportFiles([file('a.csv', utf8(`URL,Title,Note\n${url(1)},みほん食堂,めも\n`))])
    assert.deepEqual(first.lists[0].places, [{ placeId: id(1), name: 'みほん食堂', memo: 'めも' }])
  })
  it('CSV を複数選べる・マップの店の URL が 1 つも無い CSV は出さない', async () => {
    const result = await readPlaceImportFiles([
      file('一.csv', utf8(csvText(HEADERS.英語))),
      file('買い物.csv', utf8('Title,Note,URL\n本,,https://example.com/book\n')),
      file('二.csv', utf8(`Title,Note,URL\nみほん食堂,,${url(1)}\n`)),
    ])
    assert.deepEqual(result.lists.map((list) => list.name), ['一', '二'])
  })
  it('同じ店は 1 つにまとめ、メモは空でない最初の物を使う', async () => {
    const text = `Title,Note,URL\nみほん食堂,,${url(1)}\n別の名前,あとのメモ,${url(1)}\n三つ目,捨てるメモ,${url(1)}\n`
    const { lists } = await readPlaceImportFiles([file('a.csv', utf8(text))])
    assert.deepEqual(lists[0].places, [{ placeId: id(1), name: 'みほん食堂', memo: 'あとのメモ' }])
  })
  it('メモは 500 字(コードポイント)で切り、切った数を返す', async () => {
    const text = `Title,Note,URL\n甲,${'🍣'.repeat(501)},${url(1)}\n乙,${'🍣'.repeat(500)},${url(2)}\n`
    const { lists } = await readPlaceImportFiles([file('a.csv', utf8(text))])
    assert.deepEqual(lists[0].places.map((place) => place.memo), ['🍣'.repeat(500), '🍣'.repeat(500)])
    assert.equal(lists[0].memoCut, 1)
  })
})

describe('F-2 マップの店でない URL の行は外れる', () => {
  const number = '!1s0x60188b0000000001:0x2'
  const others = [
    'https://www.google.com/search?q=ramen',
    `https://www.google.com/imgres?imgurl=${number}`,
    `https://www.google.com/shopping/product/1/data=${number}`,
    `https://evil.example/maps/place/x/data=${number}`,
    `http://www.google.com/maps/place/x/data=${number}`,
    `https://www.google.com.evil.example/maps/place/x/data=${number}`,
    `https://www.google.com@evil.example/maps/place/x/data=${number}`,
    `https://www.google.com:8443/maps/place/x/data=${number}`,
  ]
  for (const other of others) {
    it(other, async () => {
      const text = `Title,Note,URL\nみほん食堂,,${url(1)}\nほか,,${other}\n`
      const { lists } = await readPlaceImportFiles([file('a.csv', utf8(text))])
      assert.deepEqual(lists[0].places.map((place) => place.placeId), [id(1)])
      assert.deepEqual(lists[0].unresolved, [])
    })
  }
  for (const host of ['google.com', 'maps.google.com']) {
    it(`${host} の店の URL は読む`, async () => {
      const text = `Title,Note,URL\nみほん食堂,,https://${host}/maps/place/x/data=${number}\n`
      const { lists } = await readPlaceImportFiles([file('a.csv', utf8(text))])
      assert.equal(lists[0].places.length, 1)
    })
  }
})

describe('F-4 日本語のアカウントの実例と同じ形', () => {
  const head = 'タイトル,メモ,URL,タグ,コメント'
  const path = (name, n) => url(n, encodeURIComponent(name).replaceAll('%20', '+'))
  // 行 = 店名と、メモの有無が混ざる店・英字の店・地図に置いたピン
  const trip = [
    `みほん島,【観光】【マスト】,${path('みほん島', 1)},,`,
    `みほんパーク,,${path('みほんパーク', 2)},,`,
    `The Mihon,【おやつ：コーヒー】みほんラテがおすすめ☕️,${path('The Mihon', 3)},,`,
    'ドロップされたピン,,"https://www.google.com/maps/search/26.1234567,127.7654321",,',
  ]
  // 改行の字と BOM の有無は実例の画面から読めないため、どの組でも同じに読めることを見る
  for (const newline of ['\r\n', '\n']) {
    for (const bom of ['', '\uFEFF']) {
      it(`改行 ${JSON.stringify(newline)}・BOM ${bom === '' ? '無し' : '有り'}`, async () => {
        const csv = (rows) => utf8(`${bom}${[head, ...rows].join(newline)}${newline}`)
        const bytes = zip([
          { name: 'Takeout/保存済み/お気に入りの場所.csv', data: csv([]) },
          { name: 'Takeout/保存済み/沖縄旅行202609.csv', data: csv(trip) },
          { name: 'Takeout/保存済み/行ってみたい.csv', data: csv([`みほん食堂,,${path('みほん食堂', 4)},,`]) },
        ])
        assert.deepEqual(await readPlaceImportFiles([file('takeout-20261022T151310Z-1-001.zip', bytes)]), {
          ok: true,
          lists: [
            {
              name: '沖縄旅行202609',
              places: [
                { placeId: id(1), name: 'みほん島', memo: '【観光】【マスト】' },
                { placeId: id(2), name: 'みほんパーク', memo: '' },
                { placeId: id(3), name: 'The Mihon', memo: '【おやつ：コーヒー】みほんラテがおすすめ☕️' },
              ],
              unresolved: ['ドロップされたピン'],
              memoCut: 0,
            },
            { name: '行ってみたい', places: [{ placeId: id(4), name: 'みほん食堂', memo: '' }], unresolved: [], memoCut: 0 },
          ],
        })
      })
    }
  }
})

describe('F-5 店でないマップの URL は「取り込めなかった店」に数える', () => {
  const head = 'タイトル,メモ,URL,タグ,コメント'
  const pin = '"https://www.google.com/maps/search/26.1234567,127.7654321"'
  it('ピンだけのリストも、名前と数が出る', async () => {
    const { lists } = await readPlaceImportFiles([
      file('ピン.csv', utf8(`${head}\nピン一,,${pin},,\nピン二,メモ,${pin},,\n`)),
      file('店.csv', utf8(`${head}\nみほん食堂,,${url(1)},,\n`)),
    ])
    assert.deepEqual(lists.map(({ name, places, unresolved }) => [name, places.length, unresolved]), [
      ['ピン', 0, ['ピン一', 'ピン二']],
      ['店', 1, []],
    ])
  })
  for (const other of ['https://maps.google.com/?cid=123', 'https://www.google.com/maps?q=1,2', 'https://www.google.com/maps/search/ramen']) {
    it(`店の行に混ざった ${other}`, async () => {
      const { lists } = await readPlaceImportFiles([file('a.csv', utf8(`${head}\nみほん食堂,,${url(1)},,\nほか,,"${other}",,\n`))])
      assert.deepEqual([lists[0].places.length, lists[0].unresolved], [1, ['ほか']])
    })
  }
})

describe('F-6 欄の多いファイルで固まらない', () => {
  // 直す前は、1 つで 10 秒を超えた(欄ごとの new URL の例外)
  it('大きさの上限ちょうどまで欄だけを並べた CSV を、5 秒の内に読み終える', async () => {
    const start = performance.now()
    const result = await readPlaceImportFiles([file('a.csv', utf8('a,'.repeat((5 * 1024 * 1024) / 2)))])
    assert.deepEqual(result, { ok: true, lists: [] })
    assert.ok(performance.now() - start < 5000)
  })
})

describe('F-3 決まった理由で断る', () => {
  const MB = 1024 * 1024
  const reasonOf = async (...files) => {
    const result = await readPlaceImportFiles(files)
    return result.ok ? 'ok' : result.reason
  }
  const one = { name: 'a.csv', data: utf8(`Title,Note,URL\nみほん食堂,,${url(1)}\n`) }

  it('20 MB を超えるファイルは、中身を読まずに断る', async () => {
    let read = 0
    const arrayBuffer = async () => {
      read += 1
      return new ArrayBuffer(0)
    }
    assert.equal(await reasonOf({ name: 'a.zip', size: 20 * MB + 1, arrayBuffer }), 'too_large')
    assert.equal(read, 0)
  })
  it('CSV が 501 個の zip は too_many_files・500 個は読む', async () => {
    const many = (n) => zip(Array.from({ length: n }, (_, i) => ({ ...one, name: `${i}.csv` })))
    assert.equal(await reasonOf(file('a.zip', many(501))), 'too_many_files')
    assert.equal(await reasonOf(file('a.zip', many(500))), 'ok')
  })
  it('展開後 5 MB を超える CSV は too_large(書かれた大きさを偽っていても)', async () => {
    const bomb = new Uint8Array(5 * MB + 1).fill(0x61)
    assert.equal(await reasonOf(file('a.zip', zip([{ name: 'a.csv', data: bomb }]))), 'too_large')
    assert.equal(await reasonOf(file('a.zip', zip([{ name: 'a.csv', data: bomb, size: 10 }]))), 'too_large')
    assert.equal(await reasonOf(file('a.csv', bomb)), 'too_large')
  })
  it('展開後の合計が 20 MB を超える zip は too_large・ファイルをまたいでも数える', async () => {
    const five = new Uint8Array(5 * MB).fill(0x61)
    const entries = (n) => Array.from({ length: n }, (_, i) => ({ name: `${i}.csv`, data: five }))
    assert.equal(await reasonOf(file('a.zip', zip(entries(4)))), 'ok')
    assert.equal(await reasonOf(file('a.zip', zip([...entries(4), one]))), 'too_large')
    assert.equal(await reasonOf(file('a.zip', zip(entries(4))), file('b.csv', one.data)), 'too_large')
  })
  it('5,000 行を超える保存リストは too_many_rows・保存リストでない CSV の行数では断らない', async () => {
    const rows = (n) => utf8(Array.from({ length: n }, (_, i) => `店,,${url(i + 1)}`).join('\n'))
    assert.equal(await reasonOf(file('a.csv', rows(5001))), 'too_many_rows')
    assert.equal(await reasonOf(file('a.csv', rows(5000))), 'ok')
    assert.equal(await reasonOf(file('a.csv', utf8('a,b\n'.repeat(5001)))), 'ok')
  })
  it('壊れた zip は broken(終わりが無い・途中で切れた・中身が違う・大きさが合わない・暗号・知らない圧縮)', async () => {
    const good = zip([one])
    assert.equal(await reasonOf(file('a.zip', good)), 'ok')
    assert.equal(await reasonOf(file('a.zip', utf8('zip ではない'))), 'broken')
    assert.equal(await reasonOf(file('a.zip', new Uint8Array(0))), 'broken')
    assert.equal(await reasonOf(file('a.zip', good.slice(0, good.length - 30))), 'broken')
    assert.equal(await reasonOf(file('a.zip', good.slice(20))), 'broken')
    const damaged = good.slice()
    damaged.fill(0xff, 35, 60)
    assert.equal(await reasonOf(file('a.zip', damaged)), 'broken')
    assert.equal(await reasonOf(file('a.zip', zip([{ ...one, size: 3 }]))), 'broken')
    assert.equal(await reasonOf(file('a.zip', zip([{ ...one, flags: 1 }]))), 'broken')
    assert.equal(await reasonOf(file('a.zip', zip([{ ...one, method: 12 }]))), 'broken')
  })
  it('.tgz は tgz(名前を .zip に変えていても)・ほかの形は unsupported', async () => {
    const gz = new Uint8Array(gzipSync('x'))
    assert.equal(await reasonOf(file('takeout.tgz', gz)), 'tgz')
    assert.equal(await reasonOf(file('takeout.zip', gz)), 'tgz')
    assert.equal(await reasonOf(file('Saved Places.json', utf8('{}'))), 'unsupported')
  })
})

describe('N-1 番号から Place ID を組む(公式の文書の例)', () => {
  it('組 1 が一字も違わず一致する', () => {
    assert.equal(
      placeIdFromMapsUrl('https://www.google.com/maps/place/x/data=!4m2!3m1!1s0x808fba02425dad8f:0x6c296c66619367e0'),
      'ChIJj61dQgK6j4AR4GeTYWZsKWw',
    )
  })
  it('組 2: 後ろの番号 10281119596374313554 が、ID の後ろの 8 byte と同じ並びになる', () => {
    const official = Buffer.from('ChIJN1t_tDeuEmsRUsoyG83frY4', 'base64url')
    const b = 10281119596374313554n
    assert.equal(official.readBigUInt64LE(12), b)
    const a = official.readBigUInt64LE(3)
    assert.equal(
      placeIdFromMapsUrl(`https://www.google.com/maps/place/x/data=!4m2!3m1!1s0x${a.toString(16)}:0x${b.toString(16)}`),
      'ChIJN1t_tDeuEmsRUsoyG83frY4',
    )
  })
})

describe('N-2 組めない番号', () => {
  const make = (data) => placeIdFromMapsUrl(`https://www.google.com/maps/place/x/data=!4m2!3m1!1s${data}`)
  for (const data of [
    '0x0:0x6c296c66619367e0',
    '0x808fba02425dad8f:0x0',
    '0x0000:0x1',
    '',
    '0x808fba02425dad8f',
    '0x1808fba02425dad8f:0x1',
    '0x1:0x16c296c66619367e0',
    '0x80zz:0x1',
    '0x1:0x6c29g',
    'ChIJj61dQgK6j4AR4GeTYWZsKWw',
  ]) {
    it(`${data || '番号なし'} は null`, () => assert.equal(make(data), null))
  }
  it('頭の 0 が落ちた短い番号は、0 を足した番号と同じ ID になる', () => {
    assert.equal(make('0x1:0x2'), make('0x0000000000000001:0x0000000000000002'))
    assert.match(make('0x1:0x2'), /^ChIJ[A-Za-z0-9_-]{23}$/)
  })
  it('番号の後ろに続きがある URL も読む', () => {
    assert.equal(make('0x808fba02425dad8f:0x6c296c66619367e0!8m2!3d1!4d2?hl=ja'), 'ChIJj61dQgK6j4AR4GeTYWZsKWw')
  })
})
