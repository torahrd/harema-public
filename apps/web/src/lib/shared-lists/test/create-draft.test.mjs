// T-W2: 一時リストの下書き(create-draft.ts・単位 temp-list-unsaved)。置く・読んでも消さない・期限なし・捨てるで消える・形の違う物は捨てて null。
// 本人の `sub` を一緒に置き、読む時に今の本人と違えば捨てる(同じタブで別の人がログインした時に、前の人の下書きが出ない)。
// 実行: `pnpm --filter web test`(node の type stripping で直接読む。storage は作り物)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  CREATE_DRAFT_KEY,
  createDraftItemKey,
  createDraftSchema,
  discardCreateDraft,
  putCreateDraft,
  readCreateDraft,
} from '../create-draft.ts'

const SUB_A = 'firebase-sub-a'
const SUB_B = 'firebase-sub-b'
const SP1 = 'd0000000-0000-4000-8000-000000000001'
const SL = 'c0000000-0000-4000-8000-000000000009'

const DRAFT = {
  mode: 'create',
  name: '忘年会',
  days: 14,
  items: [
    { kind: 'saved', savedPlaceId: SP1, googlePlaceId: 'ChIJ_saved_1' },
    { kind: 'unsaved', googlePlaceId: 'ChIJ_unsaved_1' },
  ],
  memos: { [`saved:${SP1}`]: '個室あり', 'unsaved:ChIJ_unsaved_1': '' },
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

  it('読んでも消えない(何度でも読める。選ぶ形と作成するシートを行き来しても残る)', () => {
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

  it('置き直すと前の下書きは捨てられ、新しい物になる(新しく「+ 一時リストを作成する」から始める時)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, DRAFT, () => s)
    const fresh = { ...DRAFT, name: '新年会', items: [{ kind: 'unsaved', googlePlaceId: 'ChIJ_unsaved_2' }], memos: {} }
    putCreateDraft(SUB_A, fresh, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s), fresh)
  })

  it('足す途中(mode add)は sharedListId を持つ・作る途中(create)は持たない。食い違う物は置かない', () => {
    const s = memoryStorage()
    const add = { ...DRAFT, mode: 'add', sharedListId: SL }
    putCreateDraft(SUB_A, add, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s), add)
    const bad = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, mode: 'add' }, () => bad)
    putCreateDraft(SUB_A, { ...DRAFT, mode: 'create', sharedListId: SL }, () => bad)
    assert.equal(bad.map.size, 0)
  })

  it('保存していない店だけ・店が 0 の下書きも置ける(20 店まで・21 店は置かない)', () => {
    const s = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, items: [], memos: {} }, () => s)
    assert.deepEqual(readCreateDraft(SUB_A, () => s).items, [])
    const twenty = Array.from({ length: 20 }, (_, i) => ({ kind: 'unsaved', googlePlaceId: `ChIJ_${i}` }))
    putCreateDraft(SUB_A, { ...DRAFT, items: twenty, memos: {} }, () => s)
    assert.equal(readCreateDraft(SUB_A, () => s).items.length, 20)
    const over = memoryStorage()
    putCreateDraft(SUB_A, { ...DRAFT, items: [...twenty, { kind: 'unsaved', googlePlaceId: 'ChIJ_x' }], memos: {} }, () => over)
    assert.equal(over.map.size, 0)
  })

  it('店の識別の鍵: 保存した店は saved:<id>・保存していない店は unsaved:<googlePlaceId>', () => {
    assert.equal(createDraftItemKey(DRAFT.items[0]), `saved:${SP1}`)
    assert.equal(createDraftItemKey(DRAFT.items[1]), 'unsaved:ChIJ_unsaved_1')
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
      { v: 1, draft: DRAFT },
      { v: 1, sub: '', draft: DRAFT },
      { v: 2, sub: SUB_A, draft: DRAFT },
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
  const stored = (draft) => JSON.stringify({ v: 1, sub: SUB_A, draft })
  it('壊れた JSON・JSON でない物・null は null で捨てる', () => {
    for (const raw of ['{oops', 'null', '3', '"x"', '[]']) {
      const s = memoryStorage()
      s.setItem(CREATE_DRAFT_KEY, raw)
      assert.equal(readCreateDraft(SUB_A, () => s), null, raw)
      assert.equal(s.map.size, 0, raw)
    }
  })

  it('下書きの中身が外れた物(mode・日数・店の種類・uuid でない保存した店・名前が長すぎる・店が 21 個)は null で捨てる', () => {
    const bads = [
      { ...DRAFT, mode: 'edit' },
      { ...DRAFT, days: 0 },
      { ...DRAFT, days: 91 },
      { ...DRAFT, days: 1.5 },
      { ...DRAFT, items: [{ kind: 'other', googlePlaceId: 'x' }] },
      { ...DRAFT, items: [{ kind: 'saved', savedPlaceId: 'not-uuid', googlePlaceId: 'x' }] },
      { ...DRAFT, items: [{ kind: 'saved', savedPlaceId: SP1 }] },
      { ...DRAFT, items: [{ kind: 'unsaved', googlePlaceId: '' }] },
      { ...DRAFT, name: 'あ'.repeat(101) },
      { ...DRAFT, memos: { a: 3 } },
      { ...DRAFT, mode: 'add' },
      { ...DRAFT, items: Array.from({ length: 21 }, (_, i) => ({ kind: 'unsaved', googlePlaceId: `ChIJ_${i}` })) },
    ]
    for (const bad of bads) {
      const s = memoryStorage()
      s.setItem(CREATE_DRAFT_KEY, stored(bad))
      assert.equal(readCreateDraft(SUB_A, () => s), null, JSON.stringify(bad).slice(0, 80))
      assert.equal(s.map.size, 0)
    }
  })

  it('形(createDraftSchema)は置く時にも確かめる', () => {
    assert.equal(createDraftSchema.safeParse(DRAFT).success, true)
    assert.equal(createDraftSchema.safeParse({ ...DRAFT, days: 0 }).success, false)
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
