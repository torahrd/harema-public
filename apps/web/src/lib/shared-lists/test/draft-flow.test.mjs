// T-W7・T-W8・T-W11: 一時リストの下書きを持ち回る流れの決まり(draft-flow.ts・単位 temp-list-unsaved)。
// 印の読み・帯のボタン・下書きの店の組み立て・上限・お知らせを先に出すかの判定(画面に依らない純粋な関数)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  PICK_PARAM,
  SHEET_PARAM,
  detailHref,
  hasSheetMark,
  hasUnsavedItem,
  initialCheckedIds,
  itemsAfterPick,
  itemsOverLimit,
  memosForItems,
  needsConsentNotice,
  newAddDraft,
  newCreateDraft,
  parsePickParam,
  pickBarButton,
  pickHref,
  sheetReturnHref,
  startCreateOutcome,
  toCreateInputItems,
  withUnsavedPlace,
} from '../draft-flow.ts'
import { createDraftItemKey } from '@harema/shared/validations'
import { createDraftSchema } from '../create-draft.ts'

const SP1 = 'd0000000-0000-4000-8000-000000000001'
const SP2 = 'd0000000-0000-4000-8000-000000000002'
const SP3 = 'd0000000-0000-4000-8000-000000000003'
const SL = 'c0000000-0000-4000-8000-000000000009'
const saved = (id, g) => ({ kind: 'saved', savedPlaceId: id, googlePlaceId: g })
const unsaved = (g) => ({ kind: 'unsaved', googlePlaceId: g })

describe('T-W11 印(?pick・?sheet)の読み', () => {
  it('pick は create・add だけを読み、ほかは印なし', () => {
    assert.equal(PICK_PARAM, 'pick')
    assert.equal(parsePickParam('create'), 'create')
    assert.equal(parsePickParam('add'), 'add')
    for (const v of [undefined, null, '', 'CREATE', 'edit', ['create']]) assert.equal(parsePickParam(v), null)
  })
  it('sheet は create の時だけシートを開く印(下書きだけでは開かない)', () => {
    assert.equal(SHEET_PARAM, 'sheet')
    assert.equal(hasSheetMark('create'), true)
    for (const v of [undefined, null, '', 'add', 'true', ['create']]) assert.equal(hasSheetMark(v), false)
  })
  it('戻る道・行く道', () => {
    assert.equal(pickHref('create'), '/saved?pick=create')
    assert.equal(pickHref('add'), '/saved?pick=add')
    assert.equal(sheetReturnHref(), '/lists?sheet=create')
    assert.equal(detailHref(SL), `/lists/shared/${SL}`)
  })
})

describe('T-W8 「+ 一時リストを作成する」の扱い', () => {
  it('今ある一時リストが 0・1 個ならシートを開き、2 個なら開かず上限(count-limit)', () => {
    assert.equal(startCreateOutcome(0), 'open')
    assert.equal(startCreateOutcome(1), 'open')
    assert.equal(startCreateOutcome(2), 'limit')
    assert.equal(startCreateOutcome(3), 'limit')
  })
  it('新しい下書き: 作る途中は空の店・既定の日数・sharedListId なし。足す途中は sharedListId を持ち店は空', () => {
    const created = newCreateDraft()
    assert.equal(created.mode, 'create')
    assert.deepEqual(created.items, [])
    assert.equal(created.sharedListId, undefined)
    assert.equal(createDraftSchema.safeParse(created).success, true)
    const seeded = newCreateDraft([unsaved('ChIJ_x')])
    assert.deepEqual(seeded.items, [unsaved('ChIJ_x')])
    const add = newAddDraft(SL)
    assert.equal(add.mode, 'add')
    assert.equal(add.sharedListId, SL)
    assert.deepEqual(add.items, [])
    assert.equal(createDraftSchema.safeParse(add).success, true)
  })
})

describe('T-W11 選ぶ形の帯のボタン(1 つだけ)', () => {
  it('作る途中: 0 件は「追加せずに作成する」(押せる)・n 件は「n 件を追加して作成する」(押せる)', () => {
    assert.deepEqual(pickBarButton('create', 0), { key: 'createEmpty', enabled: true })
    assert.deepEqual(pickBarButton('create', 3), { key: 'createWithCount', n: 3, enabled: true })
  })
  it('足す途中: 0 件は押せず、1 件以上で「一時リストに入れる」', () => {
    assert.deepEqual(pickBarButton('add', 0), { key: 'addToList', enabled: false })
    assert.deepEqual(pickBarButton('add', 1), { key: 'addToList', enabled: true })
  })
})

describe('T-W11 選ぶ形の店の組み立て', () => {
  const rowIds = new Set([SP1, SP2])
  it('入る時のチェックは、下書きの保存した店のうち一覧に在る行だけ', () => {
    const draft = { ...newCreateDraft([saved(SP1, 'g1'), unsaved('g9'), saved(SP3, 'g3')]) }
    assert.deepEqual(initialCheckedIds(draft, rowIds), [SP1])
    assert.deepEqual(initialCheckedIds(null, rowIds), [])
  })
  it('帯を押した後: チェックの保存した店がチェックの順に先・下書きの保存していない店は後ろ・外した保存した店は除く', () => {
    const draft = [saved(SP1, 'g1'), unsaved('g9'), saved(SP2, 'g2')]
    const next = itemsAfterPick(draft, [
      { savedPlaceId: SP2, googlePlaceId: 'g2' },
      { savedPlaceId: SP3, googlePlaceId: 'g3' },
    ])
    assert.deepEqual(next, [saved(SP2, 'g2'), saved(SP3, 'g3'), unsaved('g9')])
  })
  it('同じ savedPlaceId のチェックは 1 つだけ(重ねて入れない)', () => {
    const row = { savedPlaceId: SP2, googlePlaceId: 'g2' }
    assert.deepEqual(itemsAfterPick([], [row, row]), [saved(SP2, 'g2')])
  })
  it('保存していない店 g1 を持つ下書きで g1 の保存した店にチェックを付けると、保存した店 1 行だけになる', () => {
    const next = itemsAfterPick([unsaved('g1'), unsaved('g9')], [{ savedPlaceId: SP1, googlePlaceId: 'g1' }])
    assert.deepEqual(next, [saved(SP1, 'g1'), unsaved('g9')])
    assert.equal(next.filter((item) => item.googlePlaceId === 'g1').length, 1)
  })
  it('0 件のまま押すと、シートの店は保存していない店だけになる', () => {
    assert.deepEqual(itemsAfterPick([saved(SP1, 'g1'), unsaved('g9')], []), [unsaved('g9')])
    assert.deepEqual(itemsAfterPick([], []), [])
  })
  it('メモは残る店の鍵の分だけに絞る(除いた保存していない店・外した保存した店のメモは消える)', () => {
    const draft = [saved(SP1, 'g1'), unsaved('g1'), unsaved('g9')]
    const memos = { [createDraftItemKey(saved(SP1, 'g1'))]: 'a', [createDraftItemKey(unsaved('g1'))]: 'b', [createDraftItemKey(unsaved('g9'))]: 'c' }
    const next = itemsAfterPick(draft, [{ savedPlaceId: SP2, googlePlaceId: 'g1' }])
    assert.deepEqual(next, [saved(SP2, 'g1'), unsaved('g9')])
    assert.deepEqual(memosForItems(next, memos), { [createDraftItemKey(unsaved('g9'))]: 'c' })
    assert.deepEqual(memosForItems([], memos), {})
  })
  it('20 店までは通り、21 店で上限', () => {
    assert.equal(itemsOverLimit(Array.from({ length: 20 }, (_, i) => i)), false)
    assert.equal(itemsOverLimit(Array.from({ length: 21 }, (_, i) => i)), true)
  })
})

describe('T-W10 検索で選んだ店の足し方', () => {
  it('保存していない店として末尾に足す', () => {
    const r = withUnsavedPlace([saved(SP1, 'g1')], 'g2')
    assert.equal(r.added, true)
    assert.deepEqual(r.items, [saved(SP1, 'g1'), unsaved('g2')])
  })
  it('同じ店(googlePlaceId が同じ。保存した店でも)が在れば足さない', () => {
    assert.equal(withUnsavedPlace([saved(SP1, 'g1')], 'g1').added, false)
    assert.equal(withUnsavedPlace([unsaved('g2')], 'g2').added, false)
  })
  it('保存していない店があるかの判定と、作る入力(メモは店の鍵で引く・無ければ空)', () => {
    assert.equal(hasUnsavedItem([saved(SP1, 'g1')]), false)
    assert.equal(hasUnsavedItem([saved(SP1, 'g1'), unsaved('g2')]), true)
    const items = [saved(SP1, 'g1'), unsaved('g2')]
    assert.deepEqual(toCreateInputItems(items, { [`saved:${SP1}`]: '個室', 'unsaved:g2': '' }), [
      { kind: 'saved', savedPlaceId: SP1, memo: '個室' },
      { kind: 'unsaved', googlePlaceId: 'g2', memo: '' },
    ])
    assert.deepEqual(toCreateInputItems([unsaved('g3')], {}), [{ kind: 'unsaved', googlePlaceId: 'g3', memo: '' }])
  })
})

describe('T-W7 お知らせ(同意の取り直し)を先に出すか', () => {
  it('保存していない店を含み・お知らせが要り・まだ同意していない時だけ出す', () => {
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: true, agreed: false }), true)
  })
  it('保存した店だけ・お知らせ不要(notice なし)・同意済みなら出さない(今のまま)', () => {
    assert.equal(needsConsentNotice({ hasUnsaved: false, noticeDue: true, agreed: false }), false)
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: false, agreed: false }), false)
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: true, agreed: true }), false)
  })
})
