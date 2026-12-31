// T-W2: 一時リストの下書き(create-draft.ts・単位 temp-list-unsaved・#509)。置く・読んでも消さない・期限なし・捨てるで消える・形の違う物は捨てて null。
// 本人の `sub` を一緒に置き、読む時に今の本人と違えば捨てる(同じタブで別の人がログインした時に、前の人の下書きが出ない)。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。storage は作り物)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { addTempItem, newTempDraft, tempItemFromGoogle } from '../../../../../../packages/shared/memo/temp.ts'
import {
  CREATE_DRAFT_KEY,
  discardCreateDraft,
  putCreateDraft,
  readCreateDraft,
} from '../create-draft.ts'

const SUB_A = 'firebase-sub-a'
const SUB_B = 'firebase-sub-b'
const SP1 = 'd0000000-0000-4000-8000-000000000001'
const SL = 'c0000000-0000-4000-8000-000000000009'

const SAVED = { kind: 'saved', savedPlaceId: SP1, googlePlaceId: null, shopDataId: '101' }
const google = (id) => ({ kind: 'unsaved', googlePlaceId: id, shopName: null, area: null })
/** 4 つの形の店を 1 つずつ持つ。 */
const DRAFT = {
  into: null,
  name: '忘年会',
  days: 14,
  items: [
    SAVED,
    { ...google('ChIJ_unsaved_1'), shopName: 'ためしの店' },
    { kind: 'shop', shopDataId: '202', shopName: '店のデータの店', genre: 'カフェ', area: '恵比寿' },
    { kind: 'text', shopName: '書いた字だけの店', area: null },
  ],
  memos: { [`saved:${SP1}`]: '個室あり', 'unsaved:ChIJ_unsaved_1': '' },
  sentId: null,
}

function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    map,
  }
}

describe('T-W2 create-draft: 置く・読む・捨てる', () => {
  it('置いた下書きが、そのまま読める(店の種類・メモ・日数・名前)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s), DRAFT)
  })

  it('読んでも消えない(何度でも読める。「店を選択」と送る前の確かめを行き来しても残る)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    for (let i = 0; i < 3; i += 1) {
      assert.deepEqual(readCreateDraft(SUB_A, () => s), DRAFT)
      assert.equal(s.map.size, 1, `${i + 1} 回読んだ後も残る`)
    }
  })

  it('期限は置かない(時刻を持たない・読む側も時計を読まない)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    const stored = JSON.parse(s.map.get(CREATE_DRAFT_KEY))
    assert.deepEqual(Object.keys(stored).sort(), ['draft', 'sub', 'v'])
    const body = readFileSync(new URL('../create-draft.ts', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    assert.doesNotMatch(body, /Date\b|\bnow\b|ttl|expire/i)
  })

  it('捨てるで消える。無い時に捨てても何も起きない', () => {
    const s = memoryStorage()
    discardCreateDraft(() => s)
    putCreateDraft(SUB_A, DRAFT, () => s)
    discardCreateDraft(() => s)
    assert.equal(s.map.size, 0)
    assert.equal(readCreateDraft(SUB_A, () => s), null)
  })

  it('置き直すと前の下書きは捨てられ、新しい物になる(共有から持って来た時)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    const fresh = { ...DRAFT, name: '新年会', items: [google('ChIJ_unsaved_2')], memos: {} }
    putCreateDraft(SUB_A, fresh, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s), fresh)
  })

  it('足す先(into)と、できた一時リストの id(sentId)を持てる。uuid でない物は置かない', () => {
    const s = memoryStorage()
    for (const draft of [{ ...DRAFT, into: SL }, { ...DRAFT, sentId: SL }]) {
      putCreateDraft(SUB_A, draft, () => s)
      assert.deepEqual(readCreateDraft(SUB_A, () => s), draft)
    }
    const bad = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, into: 'x' }, () => bad)
    putCreateDraft(SUB_A, { ...DRAFT, sentId: 'x' }, () => bad)
    assert.equal(bad.map.size, 0)
  })

  it('保存していない店だけ・店が 0 の下書きも置ける(20 店まで・21 店は置かない)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, items: [], memos: {} }, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s).items, [])
    const twenty = Array.from({ length: 20 }, (_, i) => google(`ChIJ_${i}`))
    putCreateDraft(SUB_A, { ...DRAFT, items: twenty, memos: {} }, () => s)
    assert.equal(readCreateDraft(SUB_A, () => s).items.length, 20)
    const over = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, items: [...twenty, google('ChIJ_x')], memos: {} }, () => over)
    assert.equal(over.map.size, 0)
  })

  it('Google の名前を送らない: 候補を選んでも、置く字に在るのは番号と本人の書いた字だけ', () => {
    const s = memoryStorage()
    const answer = { displayName: 'グーグルの返した名前', formattedAddress: 'グーグルの返した住所' }
    const item = tempItemFromGoogle('ChIJ_candidate', { shopName: '書いた字', area: null, ...answer })
    const { draft } = addTempItem(newTempDraft(null), item)
    putCreateDraft(SUB_A, draft, () => s)
    const stored = s.map.get(CREATE_DRAFT_KEY)
    assert.ok(stored.includes('ChIJ_candidate') && stored.includes('書いた字'))
    assert.ok(!stored.includes('グーグルの返した'))
  })
})

describe('T-W2 create-draft: 本人の照らし(ログアウト・退会・別の人のログイン)', () => {
  it('置いた本人と違う sub で読むと null で、下書きは捨てられる(次に元の本人が読んでも出ない)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    assert.equal(readCreateDraft(SUB_B, () => s), null)
    assert.equal(s.map.size, 0, '別の人が読んだ時点で捨てる')
    assert.equal(readCreateDraft(SUB_A, () => s), null)
  })

  it('置く時に sub が空なら置かない', () => {
    const s = memoryStorage()
    putCreateDraft('', DRAFT, () => s)
    assert.equal(s.map.size, 0)
  })

  it('sub を持たない・形の違う入れ物(旧い形・別の v)は捨てて null', () => {
    for (const stored of [
      { v: 2, draft: DRAFT },
      { v: 2, sub: '', draft: DRAFT },
      { v: 1, sub: SUB_A, draft: { mode: 'create', name: '', days: 30, items: [], memos: {} } },
      { v: 1, sub: SUB_A, draft: DRAFT },
      { v: 3, sub: SUB_A, draft: DRAFT },
      { sub: SUB_A, draft: DRAFT },
      DRAFT,
    ]) {
      const s = memoryStorage()
      s.setItem(CREATE_DRAFT_KEY, JSON.stringify(stored))
      assert.equal(readCreateDraft(SUB_A, () => s), null)
      assert.equal(s.map.size, 0)
    }
  })
})

describe('T-W2 create-draft: 形の違う物・壊れた物は捨てて null', () => {
  const stored = (draft) => JSON.stringify({ v: 2, sub: SUB_A, draft })
  it('壊れた JSON・JSON でない物・null は null で捨てる', () => {
    for (const raw of ['{oops', 'null', '3', '"x"', '[]']) {
      const s = memoryStorage()
      s.setItem(CREATE_DRAFT_KEY, raw)
      assert.equal(readCreateDraft(SUB_A, () => s), null, raw)
      assert.equal(s.map.size, 0, raw)
    }
  })

  it('下書きの中身が外れた物(足す先・日数・店の種類・uuid でない保存した店・名前が長すぎる・店が 21 個)は null で捨てる', () => {
    const bads = [
      { ...DRAFT, into: undefined },
      { ...DRAFT, sentId: undefined },
      { ...DRAFT, days: 0 },
      { ...DRAFT, days: 91 },
      { ...DRAFT, days: 1.5 },
      { ...DRAFT, items: [{ kind: 'other', googlePlaceId: 'x' }] },
      { ...DRAFT, items: [{ ...SAVED, savedPlaceId: 'not-uuid' }] },
      { ...DRAFT, items: [{ kind: 'saved', savedPlaceId: SP1 }] },
      { ...DRAFT, items: [google('')] },
      { ...DRAFT, name: 'あ'.repeat(101) },
      { ...DRAFT, memos: { a: 3 } },
      { ...DRAFT, items: [{ kind: 'text', shopName: '', area: null }] },
      { ...DRAFT, items: Array.from({ length: 21 }, (_, i) => google(`ChIJ_${i}`)) },
    ]
    for (const bad of bads) {
      const s = memoryStorage()
      s.setItem(CREATE_DRAFT_KEY, stored(bad))
      assert.equal(readCreateDraft(SUB_A, () => s), null, JSON.stringify(bad).slice(0, 80))
      assert.equal(s.map.size, 0)
    }
  })
})

describe('T-W2 create-draft: 保存が使えない環境でも投げない', () => {
  const broken = () => ({
    getItem: () => {
      throw new Error('denied')
    },
    setItem: () => {
      throw new Error('denied')
    },
    removeItem: () => {
      throw new Error('denied')
    },
  })
  it('置く・読む・捨てるのどれも投げない(読むは null)', () => {
    assert.doesNotThrow(() => putCreateDraft(SUB_A, DRAFT, broken))
    assert.equal(readCreateDraft(SUB_A, broken), null)
    assert.doesNotThrow(() => discardCreateDraft(broken))
    assert.doesNotThrow(() => readCreateDraft(SUB_A, () => ({ getItem: () => '{oops', setItem() {}, removeItem: broken().removeItem })))
  })
})
