// メモの行の計算(packages/shared/memo)。web と iPhone が同じ答えにするための正本。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MEMO_SORTS,
  cutListName,
  distanceMeters,
  filterGenres,
  findSavedRow,
  genresOf,
  googleNamed,
  groupMemo,
  lineColors,
  listSaveInput,
  shownRows,
  memoColumns,
  memoMapHeight,
  sortMemo,
  sortMemoLists,
  startListEdit,
  toMemoRows,
  walkLabel,
  walkMinutes,
  WALK_LIMIT_M,
  WALK_LIMIT_MIN,
  withLists,
  withinWalk,
} from '../../../../../../packages/shared/memo/index.ts'
import { PIN_SWATCHES } from '../../../../../../packages/shared/pin-colors/index.ts'

const row = (id, over = {}) => ({
  id,
  status: 'want_to_go',
  createdAt: `2026-12-0${id}T00:00:00Z`,
  googlePlaceId: null,
  shopDataId: null,
  position: null,
  listIds: [],
  shopName: id,
  genre: null,
  area: null,
  ...over,
})
const ids = (rows) => rows.map((r) => r.id).join('')
const SHIBUYA = { lat: 35.658, lng: 139.7016 }
const EBISU = { lat: 35.6467, lng: 139.71 }

describe('DB の行から', () => {
  const place = { google_place_id: 'g1', latitude: 35.1, longitude: 139.1 }
  const saved = (over) => ({ id: '1', status: 'want_to_go', created_at: '2026-12-01T00:00:00Z', places: null, ...over })
  it('places の無い行も残す', () => {
    const [only, ...rest] = toMemoRows([saved({ shop_name: '名前だけの店', genre: '鮨', area: '渋谷' })])
    assert.equal(rest.length, 0)
    assert.deepEqual(only, row('1', { createdAt: '2026-12-01T00:00:00Z', shopName: '名前だけの店', genre: '鮨', area: '渋谷' }))
  })
  it('店の座標が places より先', () => {
    const [made] = toMemoRows([saved({ shop_id: 22, shop_latitude: 35.6, shop_longitude: 139.7, places: place })])
    assert.deepEqual(made.position, { lat: 35.6, lng: 139.7 })
    assert.equal(made.shopDataId, '22')
    assert.equal(made.googlePlaceId, 'g1')
  })
  it('店の座標が無ければ places の座標。どちらも無ければ null(緯度だけの物も)', () => {
    assert.deepEqual(toMemoRows([saved({ places: place })])[0].position, { lat: 35.1, lng: 139.1 })
    assert.equal(toMemoRows([saved({ places: { ...place, longitude: null } })])[0].position, null)
    assert.equal(toMemoRows([saved({ shop_latitude: 0, shop_longitude: 0 })])[0].position.lat, 0)
  })
  it('読んでいない列は null', () => {
    const [made] = toMemoRows([saved({ places: place })])
    assert.deepEqual([made.shopName, made.genre, made.area, made.shopDataId], [null, null, null, null])
  })
  it('入っているリストを付ける。無い店は空', () => {
    const made = withLists([row('1'), row('2')], new Map([['1', ['a', 'b']]]))
    assert.deepEqual(made.map((r) => r.listIds), [['a', 'b'], []])
  })
})

describe('リストを作る・直す', () => {
  const list = { id: 'a', name: '夜', icon: '夜', color: '#657FC7', created_at: '2026-01-01T00:00:00Z' }
  it('作る時の初めの色は、使っていない初めの色(大文字と小文字は同じ色)', () => {
    assert.deepEqual(startListEdit(null, []), { name: '', color: PIN_SWATCHES[0] })
    const used = [PIN_SWATCHES[0].toLowerCase(), PIN_SWATCHES[2], null]
    assert.equal(startListEdit(null, used.map((color) => ({ ...list, color }))).color, PIN_SWATCHES[1])
  })
  it('色の無いリストは、どれも選ばない', () => {
    assert.deepEqual(startListEdit({ ...list, color: null }, [list]), { name: '夜', color: null })
  })
  it('変えていない色は送らない。アイコンは今の値を渡す', () => {
    assert.deepEqual(listSaveInput(list, { name: ' 夜ごはん ', color: '#657FC7' }), {
      kind: 'update',
      input: { listId: 'a', name: '夜ごはん', icon: '夜' },
    })
    assert.deepEqual(listSaveInput({ ...list, color: null }, { name: '夜', color: null }).input, { listId: 'a', name: '夜', icon: '夜' })
  })
  it('変えた色は送る。作る時は、初めの色のままでも送る', () => {
    assert.equal(listSaveInput(list, { name: '夜', color: '#EC8594' }).input.color, '#EC8594')
    assert.deepEqual(listSaveInput(null, { name: '旅先', color: '#EC8594' }), {
      kind: 'create',
      input: { name: '旅先', icon: null, color: '#EC8594' },
    })
  })
  it('16 字目は切る(絵文字も 1 字)', () => {
    assert.equal(cutListName('あ'.repeat(16)), 'あ'.repeat(15))
    assert.equal(cutListName('🍣'.repeat(16)), '🍣'.repeat(15))
  })
  it('貼った字に混じる見えない字は落とす(残すと保存できない)。絵文字の結合は残し、15 字は落とした後で数える', () => {
    assert.equal(cutListName('\ufeff夜\u200bごはん\u200e'), '夜ごはん')
    assert.equal(cutListName('夜\tごはん\n'), '夜 ごはん')
    assert.equal(cutListName('👨\u200d👩\u200d👧'), '👨\u200d👩\u200d👧')
    assert.equal(cutListName('\u200b'.repeat(3) + 'あ'.repeat(15)), 'あ'.repeat(15))
    assert.equal(listSaveInput(null, { name: cutListName('夜\u200bごはん'), color: null }).kind, 'create')
  })
  it('空と、使えない字は送らない', () => {
    assert.equal(listSaveInput(null, { name: '　 ', color: null }).kind, 'empty')
    assert.equal(listSaveInput(list, { name: '夜\u202e', color: null }).kind, 'invalid')
  })
})

describe('線の色', () => {
  const lists = [
    { id: 'b', name: 'お茶', icon: null, color: '#76B171', created_at: '2026-02-01T00:00:00Z' },
    { id: 'a', name: '夜', icon: null, color: '#657FC7', created_at: '2026-01-01T00:00:00Z' },
    { id: 'c', name: '旅先', icon: null, color: null, created_at: '2026-03-01T00:00:00Z' },
  ]
  it('入っているリストを作った順に等分する。色なしのリストは null のまま数える', () => {
    assert.deepEqual(lineColors(['c', 'b', 'a'], lists), ['#657FC7', '#76B171', null])
  })
  it('どのリストにも入っていない店・消えたリストだけの店は、薄い字の色の 1 本', () => {
    assert.deepEqual(lineColors([], lists), [null])
    assert.deepEqual(lineColors(['gone'], lists), [null])
  })
  it('リストは作った順(元の並びを変えない)', () => {
    assert.equal(ids(sortMemoLists(lists)), 'abc')
    assert.equal(ids(lists), 'bac')
  })
})

describe('分ける・絞る', () => {
  const rows = [row('1', { status: 'no_thanks', genre: '鮨' }), row('2', { genre: 'カフェ' }), row('3', { status: 'visit_again' }), row('4', { genre: '鮨' })]
  it('行きたい・また行きたい・もういいに分け、元の並びを保つ', () => {
    const groups = groupMemo(rows)
    assert.equal([groups.want, groups.again, groups.noThanks].map(ids).join('/'), '24/3/1')
  })
  it('ジャンルは同じ物を 1 つにする。無い店は数えない', () => {
    assert.deepEqual(genresOf(rows).toSorted(), ['カフェ', '鮨'])
  })
  it('複数のジャンルはどれかに当たれば残す。選んでいなければ全件', () => {
    assert.equal(ids(filterGenres(rows, ['鮨', 'カフェ'])), '124')
    assert.equal(ids(filterGenres(rows, [])), '1234')
  })
})

describe('もう保存した店か', () => {
  const rows = [row('1', { googlePlaceId: 'g1' }), row('2', { shopDataId: '22' }), row('3')]
  it('店データの番号か Google の番号が同じ行を返す', () => {
    assert.equal(findSavedRow(rows, { googlePlaceId: 'g1', shopDataId: null })?.id, '1')
    assert.equal(findSavedRow(rows, { googlePlaceId: null, shopDataId: '22' })?.id, '2')
  })
  it('番号の無い店どうしを同じ店と見ない', () => {
    assert.equal(findSavedRow(rows, { googlePlaceId: null, shopDataId: null }), undefined)
  })
})

describe('並べ替え', () => {
  const rows = [
    row('1', { area: '渋谷', genre: '鮨', position: SHIBUYA }),
    row('2', { area: null, genre: '', position: null }),
    row('3', { area: '恵比寿', genre: null, position: EBISU }),
    row('4', { area: '渋谷', genre: '鮨', position: null }),
  ]
  it('5 つの順。先頭が既定(新しい順)', () => {
    assert.deepEqual([...MEMO_SORTS], ['newest', 'oldest', 'near', 'area', 'genre'])
  })
  it('新しい順・古い順', () => {
    assert.equal(ids(sortMemo(rows, 'newest', null)), '4321')
    assert.equal(ids(sortMemo(rows, 'oldest', null)), '1234')
  })
  it('近い順は、場所の無い店を最後に新しい順で置く。今いる所が無ければ新しい順', () => {
    assert.equal(ids(sortMemo(rows, 'near', EBISU)), '3142')
    assert.equal(ids(sortMemo(rows, 'near', null)), '4321')
  })
  it('場所ごと・ジャンルごとは、同じ物をまとめて中は新しい順、空は最後', () => {
    const area = ids(sortMemo(rows, 'area', null))
    assert.ok(area.includes('41') && area.endsWith('2'), area)
    assert.equal(ids(sortMemo(rows, 'genre', null)), '4132')
  })
})

describe('徒歩', () => {
  it('渋谷と恵比寿の直線はおよそ 1.5 km', () => {
    const m = distanceMeters(SHIBUYA, EBISU)
    assert.ok(m > 1400 && m < 1550, String(m))
  })
  it('直線 × 1.3 ÷ 分速 80 m。1 分より短い時は 1 分', () => {
    assert.equal(walkMinutes(0), 1)
    assert.equal(walkMinutes(677), 11)
    assert.equal(walkMinutes(WALK_LIMIT_M), 15)
  })
  it('「徒歩圏内だけ」は、画面に出る分で比べる(「徒歩15分」と出る店を消さない)', () => {
    assert.ok(WALK_LIMIT_M < 940)
    assert.equal(walkMinutes(940), WALK_LIMIT_MIN)
    assert.equal(withinWalk(940), true)
    assert.equal(withinWalk(960), false)
  })
  it('60 分までは分、超えたら直線の km', () => {
    assert.deepEqual(walkLabel(677), { kind: 'walk', minutes: 11 })
    assert.deepEqual(walkLabel(3692), { kind: 'walk', minutes: 60 })
    assert.deepEqual(walkLabel(4000), { kind: 'km', km: 4 })
  })
})

describe('組み', () => {
  it('幅 359 以下だけ狭い組み', () => {
    assert.deepEqual(memoColumns(359), { left: 88, gap: 20, right: 20 })
    assert.deepEqual(memoColumns(360), { left: 104, gap: 22, right: 26 })
  })
  it('地図の高さは 330 と画面の 37% の小さい方', () => {
    assert.equal(memoMapHeight(852), 315)
    assert.equal(memoMapHeight(1200), 330)
  })
})

describe('GM1 「Google Maps」の印を出すか', () => {
  const google = (id, over = {}) => row(id, { shopName: null, googlePlaceId: `g-${id}`, ...over })
  const named = row('n', { shopName: '見本の店', googlePlaceId: 'g-n', genre: '喫茶' })
  it('名前を持つ行だけなら出さない。Google の店と結べていない行も数えない', () => {
    assert.equal(googleNamed([]), false)
    assert.equal(googleNamed([named, row('x', { shopName: null, googlePlaceId: null })]), false)
  })
  it('Google から店名を取る行が 1 つでも在れば出す', () => {
    assert.equal(googleNamed([named, google('a')]), true)
  })
  it('絞って Google の行が消えたら出さない', () => {
    const rows = [named, google('a', { genre: '定食' })]
    assert.equal(googleNamed(filterGenres(rows, ['定食'])), true)
    assert.equal(googleNamed(filterGenres(rows, ['喫茶'])), false)
  })
  it('「もういい」にだけ在る時は、開いている間だけ出す', () => {
    const groups = groupMemo([named, google('a', { status: 'no_thanks' })])
    assert.equal(googleNamed(shownRows(groups, false)), false)
    assert.equal(googleNamed(shownRows(groups, true)), true)
  })
})
