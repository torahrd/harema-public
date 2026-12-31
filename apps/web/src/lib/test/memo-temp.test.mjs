// 一時リストを選ぶ・書く・送る形の決まり(packages/shared/memo/temp.ts)と、その入力の検証(harema#509)。web と iPhone が同じ物を使う。
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  addTempItem,
  applyTempRead,
  canPickRow,
  canSendTemp,
  findTimedOutTemp,
  formatTempDate,
  initTempLists,
  isInTemp,
  isPicked,
  isTempCountFull,
  joinTempDraft,
  newTempDraft,
  putTempList,
  removeTempList,
  setTempMemo,
  startTempRead,
  syncTempDraft,
  tempAddInput,
  tempCreateInput,
  tempDbPlace,
  tempItemFromGoogle,
  tempItemFromRow,
  tempItemFromShop,
  tempItemFromText,
  tempItemKey,
  tempPickButton,
  togglePick,
} from '../../../../../packages/shared/memo/index.ts'
import { en } from '../../../../../packages/shared/i18n/en.ts'
import { ja } from '../../../../../packages/shared/i18n/ja.ts'
import {
  addTempListPlacesInputSchema,
  createTempListInputSchema,
  tempDraftSchema,
  voteTempListInputSchema,
} from '../../../../../packages/shared/validations/index.ts'

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const google = (n) => `ChIJtesttesttest${String(n).padStart(4, '0')}`
const row = (n, ids = {}) => ({ id: uuid(n), googlePlaceId: google(n), shopDataId: null, ...ids })
const LIST = uuid(900)
const DICTIONARY = { ja, en }
const dateText = (value, locale) =>
  formatTempDate(value, locale, (parts) =>
    DICTIONARY[locale].web.sharedList.temp.date.replace(/\{(\w+)\}/g, (_, name) => parts[name]),
  )
const places = (count) =>
  Array.from({ length: count }, (_, n) => ({
    savedPlaceId: uuid(500 + n),
    googlePlaceId: google(500 + n),
    shopDataId: null,
  }))
const pickAll = (draft, rows, inside = []) => rows.reduce((next, r) => togglePick(next, r, inside).draft, draft)
const rows = (count) => Array.from({ length: count }, (_, n) => row(n + 1))
const textItem = (shopName, area = null) => tempItemFromText({ shopName, area })

describe('印の付け外し', () => {
  it('押した順に並び、もう一度押すと外れて、書いたメモも消える', () => {
    let draft = pickAll(newTempDraft(null), [row(2), row(1)])
    assert.deepEqual(draft.items.map((item) => item.savedPlaceId), [uuid(2), uuid(1)])
    draft = setTempMemo(draft, tempItemKey(draft.items[0]), 'ためしのメモ')
    const off = togglePick(draft, row(2))
    assert.equal(off.result, 'removed')
    assert.equal(isPicked(off.draft, uuid(2)), false)
    assert.deepEqual(off.draft.memos, {})
  })

  it('21 店目は付かない', () => {
    const draft = pickAll(newTempDraft(null), rows(20))
    assert.equal(draft.items.length, 20)
    const over = togglePick(draft, row(21))
    assert.equal(over.result, 'limit')
    assert.equal(over.draft, draft)
    assert.equal(addTempItem(draft, textItem('ためしの店')).result, 'limit')
  })

  it('18 店の一時リストには 2 店まで', () => {
    const inside = places(18)
    const draft = pickAll(newTempDraft(LIST), rows(2), inside)
    assert.equal(draft.items.length, 2)
    assert.equal(togglePick(draft, row(3), inside).result, 'limit')
  })

  it('もう入っている店は選べて、止めの数に数えない', () => {
    const inside = places(18)
    const same = { id: inside[0].savedPlaceId, googlePlaceId: inside[0].googlePlaceId, shopDataId: null }
    const draft = pickAll(newTempDraft(LIST), [same, ...rows(2)], inside)
    assert.equal(draft.items.length, 3)
    assert.equal(togglePick(draft, row(3), inside).result, 'limit')
    const full = pickAll(newTempDraft(LIST), rows(2), inside)
    assert.equal(togglePick(full, same, inside).result, 'added')
    assert.equal(togglePick(newTempDraft(LIST), row(1), places(20)).result, 'limit')
  })

  it('ペンで足した同じ店は 1 つ。同じ字でも場所が違えば別の店', () => {
    const one = addTempItem(newTempDraft(null), textItem('ためしの店', '架空町')).draft
    assert.equal(addTempItem(one, textItem(' ためしの店 ', '架空町')).result, 'already')
    assert.equal(addTempItem(one, textItem('ためしの店', '架空市')).result, 'added')
    const saved = pickAll(newTempDraft(null), [row(1)])
    assert.equal(addTempItem(saved, tempItemFromGoogle(google(1), null)).result, 'already')
  })

  it('共有から来た店は、作る途中の下書きに足す(名前・期限・メモは残る)。途中でなければ来た下書き', () => {
    const next = newTempDraft(null, [tempItemFromGoogle(google(9), null)])
    const now = { ...setTempMemo(pickAll(newTempDraft(null), rows(5)), `saved:${uuid(1)}`, 'ためしのメモ'), name: '作り物', days: 7 }
    assert.deepEqual(joinTempDraft(now, next), { draft: { ...now, items: [...now.items, ...next.items] }, result: 'added' })
    for (const other of [null, { ...now, into: LIST }, { ...now, sentId: LIST }]) assert.equal(joinTempDraft(other, next).draft, next)
    const same = newTempDraft(null, [tempItemFromGoogle(google(1), null)])
    assert.deepEqual(joinTempDraft(now, same), { draft: now, result: 'already' })
    const full = pickAll(newTempDraft(null), rows(20))
    assert.deepEqual(joinTempDraft(full, { ...next, items: [...same.items, tempItemFromGoogle(google(21), null)] }), { draft: full, result: 'limit' })
  })

  it('保存していない店を足した後に同じ保存した店を選ぶと、その場所で置き換わりメモが移る', () => {
    const shop = { shopDataId: '77', shopName: 'ためしの店', genre: null, area: null }
    let draft = newTempDraft(null)
    for (const item of [tempItemFromGoogle(google(1), null), textItem('別の店'), tempItemFromShop(shop)]) {
      draft = addTempItem(draft, item).draft
    }
    draft = setTempMemo(draft, `unsaved:${google(1)}`, 'ためしのメモ')
    const next = togglePick(draft, row(1, { shopDataId: '77' })).draft
    assert.deepEqual(next.items.map((item) => item.kind), ['saved', 'text'])
    assert.deepEqual(next.memos, { [`saved:${uuid(1)}`]: 'ためしのメモ' })
  })

  it('保存から消えた店の印とメモを落とし、後から付いた番号を写す。替わらなければ同じ物を返す', () => {
    let draft = pickAll(newTempDraft(null), [row(1), row(2, { googlePlaceId: null })])
    draft = setTempMemo(draft, `saved:${uuid(1)}`, 'ためしのメモ')
    assert.equal(syncTempDraft(draft, [row(1), row(2, { googlePlaceId: null })]), draft)
    const next = syncTempDraft(draft, [row(2)])
    assert.deepEqual(next.items, [tempItemFromRow(row(2))])
    assert.deepEqual(next.memos, {})
  })

  it('もう入っているかは、保存した店・Google の番号・店データの番号のどれかで見る', () => {
    const none = { savedPlaceId: null, googlePlaceId: null, shopDataId: null }
    assert.equal(isInTemp(tempItemFromRow(row(1)), [{ ...none, savedPlaceId: uuid(1) }]), true)
    assert.equal(isInTemp(tempItemFromRow(row(1)), [{ ...none, googlePlaceId: google(1) }]), true)
    assert.equal(isInTemp(tempItemFromRow(row(1, { googlePlaceId: null, shopDataId: '7' })), [{ ...none, shopDataId: '7' }]), true)
    assert.equal(isInTemp(tempItemFromRow(row(1, { googlePlaceId: null })), [none]), false)
    assert.equal(isInTemp(textItem('ためしの店'), [none]), false)
  })

  it('番号の無い店は、門が開くまで選べない', () => {
    assert.equal(canPickRow({ googlePlaceId: null }, false), false)
    assert.equal(canPickRow({ googlePlaceId: null }, true), true)
    assert.equal(canPickRow({ googlePlaceId: google(1) }, false), true)
  })
})

describe('ボタン', () => {
  it('作る時は 0 店でも進め、足す時は 0 店では押せない', () => {
    assert.deepEqual(tempPickButton(newTempDraft(null)), { key: 'sendNone', n: 0, enabled: true })
    assert.deepEqual(tempPickButton(pickAll(newTempDraft(null), rows(3))), { key: 'sendCount', n: 3, enabled: true })
    assert.deepEqual(tempPickButton(newTempDraft(LIST)), { key: 'addToList', n: 0, enabled: false })
    assert.deepEqual(tempPickButton(pickAll(newTempDraft(LIST), rows(1))), { key: 'addToList', n: 1, enabled: true })
  })

  it('「送る」は、名前・1 店以上・同意がそろった時だけ押せる', () => {
    const draft = { ...pickAll(newTempDraft(null), rows(1)), name: 'ためし' }
    assert.equal(canSendTemp(draft, true), true)
    assert.equal(canSendTemp(draft, false), false)
    assert.equal(canSendTemp({ ...draft, name: ' ' }, true), false)
    assert.equal(canSendTemp({ ...draft, name: 'あ'.repeat(16) }, true), false)
    assert.equal(canSendTemp({ ...draft, items: [] }, true), false)
  })

  it('一時リストは 2 個まで', () => {
    assert.equal(isTempCountFull(1), false)
    assert.equal(isTempCountFull(2), true)
  })
})

describe('送る形', () => {
  const shop = { shopDataId: '77', shopName: 'データの店', genre: '喫茶', area: '架空町', position: { lat: 1, lng: 2 } }
  const all = () => {
    let draft = pickAll(newTempDraft(null), [row(1)])
    for (const item of [
      tempItemFromGoogle(google(2), { shopName: 'ためしの店', area: '架空町' }),
      tempItemFromShop(shop),
      textItem('書いた店', '架空市'),
    ]) {
      draft = addTempItem(draft, item).draft
    }
    return setTempMemo({ ...draft, name: 'ためし' }, 'shop:77', 'ためしのメモ')
  }

  it('Google の名前を送らない(偽の答えの名前・住所・営業時間がどこにも残らない)', () => {
    const answer = { shopName: '本人の字', area: null, displayName: 'G-NAME', formattedAddress: 'G-ADDRESS', openingHours: 'G-HOURS' }
    const draft = addTempItem({ ...newTempDraft(null), name: 'ためし' }, tempItemFromGoogle(google(1), answer)).draft
    const input = tempCreateInput(draft, true)
    assert.deepEqual(input.items, [
      { kind: 'unsaved', googlePlaceId: google(1), shopName: '本人の字', area: null, memo: null },
    ])
    assert.doesNotMatch(JSON.stringify([draft, input]), /G-/)
    const parsed = createTempListInputSchema.parse(input).items[0]
    assert.deepEqual(tempDbPlace(parsed, uuid(8)), { place_id: uuid(8), shop_name: '本人の字' })
  })

  it('店データの候補は番号だけ、保存した店は id だけを送る', () => {
    const { items } = createTempListInputSchema.parse(tempCreateInput(all(), true))
    assert.deepEqual(items, [
      { kind: 'saved', savedPlaceId: uuid(1), memo: null },
      { kind: 'unsaved', googlePlaceId: google(2), shopName: 'ためしの店', area: '架空町', memo: null },
      { kind: 'shop', shopDataId: '77', memo: 'ためしのメモ' },
      { kind: 'text', shopName: '書いた店', area: '架空市', memo: null },
    ])
    assert.deepEqual(items.map((item) => tempDbPlace(item, uuid(8))), [
      { saved_place_id: uuid(1) },
      { place_id: uuid(8), shop_name: 'ためしの店', area: '架空町' },
      { shop_id: 77 },
      { shop_name: '書いた店', area: '架空市' },
    ])
  })

  it('門が閉じている間は、Google の候補を番号だけで送る', () => {
    const draft = addTempItem(newTempDraft(LIST), tempItemFromGoogle(google(2), { shopName: 'ためしの店', area: '架空町' })).draft
    const input = tempAddInput(LIST, draft.items, false)
    assert.deepEqual(input, { sharedListId: LIST, items: [{ kind: 'unsaved', googlePlaceId: google(2) }] })
    const [item] = addTempListPlacesInputSchema.parse(input).items
    assert.deepEqual(tempDbPlace(item, uuid(8)), { place_id: uuid(8) })
  })

  it('実在を確かめていない Google の候補は、DB に渡す形にしない', () => {
    assert.equal(tempDbPlace({ kind: 'unsaved', shopName: null, area: null }, null), null)
  })

  it('書いた字は 100 字・40 字(コードポイント)で切り、空なら店にしない', () => {
    const item = textItem('𠮷'.repeat(101), 'あ'.repeat(41))
    assert.equal(Array.from(item.shopName).length, 100)
    assert.equal(Array.from(item.area).length, 40)
    assert.equal(textItem('  '), null)
    assert.deepEqual(tempItemFromGoogle(google(1), { shopName: ' ', area: '架空町' }), tempItemFromGoogle(google(1), null))
  })
})

describe('入力の検証', () => {
  const create = (items) => createTempListInputSchema.safeParse({ name: 'ためし', days: 30, items }).success

  it('0 店・21 店・同じ店・知らない種・番号の無い字・不可視の字を拒む', () => {
    const saved = (n) => ({ kind: 'saved', savedPlaceId: uuid(n) })
    assert.equal(create([saved(1)]), true)
    assert.equal(create([]), false)
    assert.equal(create(Array.from({ length: 20 }, (_, n) => saved(n))), true)
    assert.equal(create(Array.from({ length: 21 }, (_, n) => saved(n))), false)
    assert.equal(create([saved(1), saved(1)]), false)
    assert.equal(create([{ kind: 'text', shopName: 'ためしの店' }, { kind: 'text', shopName: ' ためしの店 ', area: '' }]), false)
    assert.equal(create([{ kind: 'other', savedPlaceId: uuid(1) }]), false)
    assert.equal(create([{ kind: 'text', shopName: ' ' }]), false)
    assert.equal(create([{ kind: 'text', shopName: 'ためし\u202e店' }]), false)
    assert.equal(create([{ kind: 'shop', shopDataId: '0' }]), false)
    assert.equal(create([{ kind: 'shop', shopDataId: '9007199254740992' }]), false)
  })

  it('余分な項目は残らない(店データの候補に付けた名前・座標)', () => {
    const { items } = createTempListInputSchema.parse({
      name: 'ためし',
      days: 30,
      items: [{ kind: 'shop', shopDataId: '7', shopName: '偽の名前', latitude: 1 }],
    })
    assert.deepEqual(items, [{ kind: 'shop', shopDataId: '7', memo: null }])
  })

  it('投票は行の id で指し、取り消しは店を持たない', () => {
    const base = { token: 'a'.repeat(64), nickname: 'ためし' }
    const ok = (value) => voteTempListInputSchema.safeParse({ ...base, ...value }).success
    assert.equal(ok({ action: 'cancel' }), true)
    assert.equal(ok({ action: 'cast', rowId: uuid(1) }), true)
    assert.equal(ok({ action: 'change', rowId: uuid(1) }), true)
    assert.equal(ok({ action: 'cast' }), false)
    assert.equal(ok({ action: 'cast', rowId: '1' }), false)
  })

  it('下書きは置いて読み直しても同じ。知らない形は拒む', () => {
    const draft = addTempItem(pickAll(newTempDraft(null), rows(2)), textItem('ためしの店')).draft
    assert.deepEqual(tempDraftSchema.parse(JSON.parse(JSON.stringify(draft))), draft)
    assert.equal(tempDraftSchema.safeParse({ ...draft, into: 'x' }).success, false)
    assert.equal(tempDraftSchema.safeParse({ v: 1, items: [] }).success, false)
  })
})

describe('手元の要約', () => {
  const list = (n, name = 'ためし') => ({ id: uuid(n), name })

  it('作った直後に古い読み直しが届いても残る', () => {
    const before = startTempRead(initTempLists([list(1)]))
    let state = putTempList(before.state, list(2))
    state = applyTempRead(state, before.read, [list(1)])
    assert.deepEqual(state.lists, [list(1), list(2)])
    // もう 1 回、前に始めた読み直しでなく、後に始めた読み直しの答えが入れば、そちらが正。
    const after = startTempRead(state)
    assert.deepEqual(applyTempRead(after.state, after.read, [list(1)]).lists, [list(1)])
  })

  it('消した直後に古い読み直しが届いても戻らない', () => {
    const before = startTempRead(initTempLists([list(1), list(2)]))
    const state = applyTempRead(removeTempList(before.state, uuid(2)), before.read, [list(1), list(2)])
    assert.deepEqual(state.lists, [list(1)])
  })

  it('変えた直後に古い読み直しが届いても、変えた物のまま', () => {
    const before = startTempRead(initTempLists([list(1)]))
    const state = applyTempRead(putTempList(before.state, list(1, '新しい名前')), before.read, [list(1)])
    assert.deepEqual(state.lists, [list(1, '新しい名前')])
  })

  it('後に始めた読み直しの答えの後に、前の答えが届いても捨てる', () => {
    const first = startTempRead(initTempLists([]))
    const second = startTempRead(first.state)
    const state = applyTempRead(second.state, second.read, [list(1)])
    assert.equal(applyTempRead(state, first.read, []), state)
  })
})

describe('時間切れの後', () => {
  const found = (n, placeCount = 3, name = 'ためし') => ({ id: uuid(n), name, placeCount })
  const sent = { name: ' ためし ', placeCount: 3 }

  it('前に無く、名前と店の数が同じ 1 つだけを開く', () => {
    assert.equal(findTimedOutTemp([], sent, [found(1)]), uuid(1))
    assert.equal(findTimedOutTemp([uuid(1)], sent, [found(1), found(2)]), uuid(2))
  })

  it('前から在る同じ名前を開かない', () => {
    assert.equal(findTimedOutTemp([uuid(1)], sent, [found(1)]), null)
  })

  it('店の数か名前の違う物・同じ物が 2 つの時は開かない', () => {
    assert.equal(findTimedOutTemp([], sent, [found(1, 2), found(2, 3, '別')]), null)
    assert.equal(findTimedOutTemp([], sent, [found(1), found(2)]), null)
  })
})

describe('期限の字', () => {
  const before = process.env.TZ
  afterEach(() => {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  })

  it('期限の字は端末の時刻帯で変わらない', () => {
    for (const zone of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = zone
      assert.equal(dateText('2030-01-28T11:00:00Z', 'ja'), '1月28日 20:00', zone)
      assert.equal(dateText(Date.UTC(2030, 0, 28, 11), 'en'), 'Jan 28, 20:00', zone)
    }
  })

  it('UTC の 14:59 と 15:00 で日が替わる。年末と年始も年を出さない', () => {
    assert.equal(dateText('2030-06-01T14:59:00Z', 'ja'), '6月1日 23:59')
    assert.equal(dateText('2030-06-01T15:00:00Z', 'ja'), '6月2日 00:00')
    assert.equal(dateText('2030-12-31T14:59:59Z', 'en'), 'Dec 31, 23:59')
    assert.equal(dateText('2030-12-31T15:00:00Z', 'en'), 'Jan 1, 00:00')
  })

  it('読めない値は空', () => {
    assert.equal(dateText('', 'ja'), '')
    assert.equal(dateText('x', 'en'), '')
    assert.equal(dateText(Number.NaN, 'ja'), '')
  })
})
