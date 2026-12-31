// 一時リストに保存していない店を入れる入力の形(単位 temp-list-unsaved・PLAN 4.3)。
// 店は kind で分ける判別の和(saved = saved_places.id・unsaved = google_place_id。番号の無い 2 種は memo-temp.test.mjs)・共有の拡張から本体への渡しの tempListPlace・
// 受け口の入力と応答。DB の側(place_id 列・門)は pgTAP 23 が守る。実行: `pnpm --filter web test`。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  addTempListPlacesInputSchema,
  createTempListInputSchema,
} from '../../../../../../packages/shared/validations/shared-list.ts'
import {
  resolveUnsavedPlaceInputSchema,
  resolveUnsavedPlaceResponseSchema,
  tempPlaceRefKey,
  tempPlaceRefSchema,
} from '../../../../../../packages/shared/validations/shared-list-unsaved.ts'
import { shareHandoffSchema } from '../../../../../../packages/shared/validations/share-handoff.ts'

const UUID = 'c0000000-0000-4000-8000-000000000001'
const UUID2 = 'c0000000-0000-4000-8000-000000000002'
const base = { name: '忘年会', days: 30 }

describe('作る入力の店(判別の和)', () => {
  it('保存した店・保存していない店を混ぜて通り、メモを送らなければ null・順は配列の順', () => {
    const parsed = createTempListInputSchema.parse({
      ...base,
      items: [
        { kind: 'unsaved', googlePlaceId: ' ChIJ_unsaved ' },
        { kind: 'saved', savedPlaceId: UUID, memo: '  専用  ' },
        { kind: 'unsaved', googlePlaceId: 'ChIJ_two', memo: '   ' },
      ],
    })
    assert.deepEqual(parsed.items, [
      { kind: 'unsaved', googlePlaceId: 'ChIJ_unsaved', shopName: null, area: null, memo: null },
      { kind: 'saved', savedPlaceId: UUID, memo: '専用' },
      { kind: 'unsaved', googlePlaceId: 'ChIJ_two', shopName: null, area: null, memo: null },
    ])
  })
  it('kind が無い・知らない kind・鍵の取り違え(saved に googlePlaceId・unsaved に savedPlaceId)は拒む', () => {
    for (const item of [
      { savedPlaceId: UUID },
      { kind: 'other', savedPlaceId: UUID },
      { kind: 'saved', googlePlaceId: 'ChIJ_x' },
      { kind: 'unsaved', savedPlaceId: UUID },
      { kind: 'saved', savedPlaceId: 'not-uuid' },
      { kind: 'unsaved', googlePlaceId: '' },
      { kind: 'unsaved', googlePlaceId: '   ' },
      { kind: 'unsaved', googlePlaceId: 'x'.repeat(1000) },
    ]) {
      assert.equal(tempPlaceRefSchema.safeParse(item).success, false, JSON.stringify(item))
    }
  })
  it('余分な鍵(sub・placeId・userId)は落ちる(サーバが sub を決める・places の id は呼ぶ側から受けない)', () => {
    const parsed = tempPlaceRefSchema.parse({ kind: 'unsaved', googlePlaceId: 'ChIJ_x', placeId: UUID, userId: 'u' })
    assert.deepEqual(parsed, { kind: 'unsaved', googlePlaceId: 'ChIJ_x', shopName: null, area: null })
  })
  it('重なり: 同じ保存した店・同じ googlePlaceId は拒む。保存した店と保存していない店の組は別の店として数える(核が placeId で除く)', () => {
    const dup = (items) => createTempListInputSchema.safeParse({ ...base, items }).success
    assert.equal(dup([{ kind: 'saved', savedPlaceId: UUID }, { kind: 'saved', savedPlaceId: UUID }]), false)
    assert.equal(dup([{ kind: 'unsaved', googlePlaceId: 'ChIJ_a' }, { kind: 'unsaved', googlePlaceId: 'ChIJ_a' }]), false)
    assert.equal(dup([{ kind: 'saved', savedPlaceId: UUID }, { kind: 'saved', savedPlaceId: UUID2 }]), true)
    assert.equal(dup([{ kind: 'saved', savedPlaceId: UUID }, { kind: 'unsaved', googlePlaceId: 'ChIJ_a' }]), true)
  })
  it('1〜20 店は今のまま(0 と 21 は拒む・20 は通る)・保存していない店だけでも通る', () => {
    const many = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'unsaved', googlePlaceId: `ChIJ_${i}` }))
    assert.equal(createTempListInputSchema.safeParse({ ...base, items: [] }).success, false)
    assert.equal(createTempListInputSchema.safeParse({ ...base, items: many(21) }).success, false)
    assert.equal(createTempListInputSchema.safeParse({ ...base, items: many(20) }).success, true)
    assert.equal(createTempListInputSchema.safeParse({ ...base, items: many(1) }).success, true)
  })
  it('重なりの鍵は kind ごとに別の名前空間', () => {
    assert.notEqual(
      tempPlaceRefKey({ kind: 'saved', savedPlaceId: UUID }),
      tempPlaceRefKey({ kind: 'unsaved', googlePlaceId: UUID }),
    )
  })
})

describe('足す入力', () => {
  it('保存した店・保存していない店(メモなし)を 1〜20 個・重複なしで受ける', () => {
    const ok = addTempListPlacesInputSchema.parse({
      sharedListId: UUID,
      items: [{ kind: 'saved', savedPlaceId: UUID2 }, { kind: 'unsaved', googlePlaceId: 'ChIJ_a', memo: 'x' }],
    })
    assert.deepEqual(ok.items, [{ kind: 'saved', savedPlaceId: UUID2 }, { kind: 'unsaved', googlePlaceId: 'ChIJ_a', shopName: null, area: null }])
    const bad = (items) => addTempListPlacesInputSchema.safeParse({ sharedListId: UUID, items }).success
    assert.equal(bad([]), false)
    assert.equal(bad([{ kind: 'unsaved', googlePlaceId: 'a' }, { kind: 'unsaved', googlePlaceId: 'a' }]), false)
    assert.equal(bad(Array.from({ length: 21 }, (_, i) => ({ kind: 'unsaved', googlePlaceId: `p${i}` }))), false)
    assert.equal(bad(Array.from({ length: 20 }, (_, i) => ({ kind: 'unsaved', googlePlaceId: `p${i}` }))), true)
    assert.equal(addTempListPlacesInputSchema.safeParse({ sharedListId: 'x', items: [{ kind: 'saved', savedPlaceId: UUID }] }).success, false)
  })
})

describe('受け口の入力と応答', () => {
  it('入力は googlePlaceId だけ(trim・空は拒む・余分な鍵は落ちる)', () => {
    assert.deepEqual(resolveUnsavedPlaceInputSchema.parse({ googlePlaceId: ' ChIJ_a ', userId: 'u', placeId: UUID }), { googlePlaceId: 'ChIJ_a' })
    for (const bad of [{}, { googlePlaceId: '' }, { googlePlaceId: 1 }]) assert.equal(resolveUnsavedPlaceInputSchema.safeParse(bad).success, false)
  })
  it('応答は places.id(uuid)だけ', () => {
    assert.deepEqual(resolveUnsavedPlaceResponseSchema.parse({ placeId: UUID }), { placeId: UUID })
    assert.equal(resolveUnsavedPlaceResponseSchema.safeParse({ placeId: 'x' }).success, false)
    assert.equal(resolveUnsavedPlaceResponseSchema.safeParse({}).success, false)
  })
})

describe('拡張から本体への渡し(tempListPlace)', () => {
  const handoff = { v: 1, query: 'q', sourceText: null, createdAt: 1 }
  it('無ければ今までの渡しのまま・あれば googlePlaceId(と sharedListId)を読む', () => {
    assert.equal(shareHandoffSchema.parse(handoff).tempListPlace, undefined)
    assert.deepEqual(shareHandoffSchema.parse({ ...handoff, tempListPlace: { googlePlaceId: 'ChIJ_a' } }).tempListPlace, { googlePlaceId: 'ChIJ_a' })
    assert.deepEqual(
      shareHandoffSchema.parse({ ...handoff, tempListPlace: { googlePlaceId: 'ChIJ_a', sharedListId: UUID } }).tempListPlace,
      { googlePlaceId: 'ChIJ_a', sharedListId: UUID },
    )
  })
  it('googlePlaceId が無い・空・sharedListId が uuid でない渡しは拒む(読まれずに捨てられる)', () => {
    for (const tempListPlace of [{}, { googlePlaceId: '' }, { googlePlaceId: 'ChIJ_a', sharedListId: 'x' }, 'ChIJ_a']) {
      assert.equal(shareHandoffSchema.safeParse({ ...handoff, tempListPlace }).success, false, JSON.stringify(tempListPlace))
    }
  })
  it('v は 1 のまま', () => {
    assert.equal(shareHandoffSchema.safeParse({ ...handoff, v: 2, tempListPlace: { googlePlaceId: 'a' } }).success, false)
  })
})
