// 共有のリスト(一時リスト)の契約: shared の定数と Zod が、29 本目の migration(20261215000001)の数字と食い違わない。
// 2・20・30・1〜90・100・15 は所有者の決定または計画の決めた値(harema#152・計画 改訂 3)。変える時は、新しい migration と一緒にこの値を直す。
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  LIST_NAME_MAX_LENGTH,
  MEMO_MAX_LENGTH,
  SHARED_LIST_DAYS_DEFAULT,
  SHARED_LIST_DAYS_MAX,
  SHARED_LIST_DAYS_MIN,
  SHARED_LIST_MAX_PER_USER,
  SHARED_LIST_NICKNAME_MAX_LENGTH,
  SHARED_LIST_PLACES_MAX,
  SHARED_LIST_TOKEN_LENGTH,
  SHARED_LIST_VOTERS_MAX,
} from '../../../../../../packages/shared/constants/limits.ts'
import * as sharedConstants from '../../../../../../packages/shared/constants/index.ts'
import {
  createSharedListInputSchema,
  deleteSharedListInputSchema,
  importSharedListInputSchema,
  setSharedListExpiryInputSchema,
  sharedListDaysSchema,
  sharedListPositionSchema,
  sharedListTokenSchema,
  updateSharedListMemoInputSchema,
} from '../../../../../../packages/shared/validations/shared-list.ts'
import { voteSharedListInputSchema } from '../../../../../../packages/shared/validations/shared-list-vote.ts'

const SQL = readFileSync(
  fileURLToPath(new URL('../../../../../../packages/supabase/supabase/migrations/20261215000001_shared_lists.sql', import.meta.url)),
  'utf8',
)
const UUID = 'c0000000-0000-4000-8000-000000000001'
const UUID2 = 'c0000000-0000-4000-8000-000000000002'
const TOKEN = 'a'.repeat(64)

describe('定数と migration 29 の数字', () => {
  it('migration の名前は 20261215000001_shared_lists.sql(旧い 20261209000001 の名前は使わない)', () => {
    const dir = fileURLToPath(new URL('../../../../../../packages/supabase/supabase/migrations/', import.meta.url))
    const names = readdirSync(dir)
    assert.ok(names.includes('20261215000001_shared_lists.sql'))
    assert.ok(!names.includes('20261209000001_shared_lists.sql'))
  })
  it('1 人 2 個(54000 の判定と detail)', () => {
    assert.equal(SHARED_LIST_MAX_PER_USER, 2)
    assert.ok(SQL.includes(`>= ${SHARED_LIST_MAX_PER_USER} then`))
    assert.ok(SQL.includes(`detail = 'max=${SHARED_LIST_MAX_PER_USER}'`))
  })
  it('店 20 個(position の CHECK は 0〜19)', () => {
    assert.equal(SHARED_LIST_PLACES_MAX, 20)
    assert.ok(SQL.includes(`check (position between 0 and ${SHARED_LIST_PLACES_MAX - 1})`))
  })
  it('期限は既定 30 日・1〜90 日(表の既定値と CHECK・2 つの関数の日数の確かめ)', () => {
    assert.equal(SHARED_LIST_DAYS_DEFAULT, 30)
    assert.equal(SHARED_LIST_DAYS_MIN, 1)
    assert.equal(SHARED_LIST_DAYS_MAX, 90)
    assert.ok(SQL.includes(`default (now() + interval '${SHARED_LIST_DAYS_DEFAULT} days')`))
    assert.ok(SQL.includes(`between created_at + interval '${SHARED_LIST_DAYS_MIN} day' and created_at + interval '${SHARED_LIST_DAYS_MAX} days'`))
    // create_shared_list・set_shared_list_expiry の日数の確かめ(2 か所)
    const checks = SQL.match(new RegExp(`p_days not between ${SHARED_LIST_DAYS_MIN} and ${SHARED_LIST_DAYS_MAX}`, 'g')) ?? []
    assert.equal(checks.length, 2)
  })
  it('投票は 100 人(ニックネーム)まで(shared_list_vote_status の full と shared_list_vote の判定・detail)', () => {
    assert.equal(SHARED_LIST_VOTERS_MAX, 100)
    const checks = SQL.match(new RegExp(`\\) >= ${SHARED_LIST_VOTERS_MAX} then`, 'g')) ?? []
    assert.equal(checks.length, 2)
    assert.ok(SQL.includes(`detail = 'max=${SHARED_LIST_VOTERS_MAX}'`))
  })
  it('ニックネームは 1〜15 字(票の表の CHECK・状態の関数・投票の関数の 3 か所)', () => {
    assert.equal(SHARED_LIST_NICKNAME_MAX_LENGTH, 15)
    assert.ok(SQL.includes(`and char_length(nickname) between 1 and ${SHARED_LIST_NICKNAME_MAX_LENGTH}`))
    const checks = SQL.match(new RegExp(`char_length\\(v_nick\\) not between 1 and ${SHARED_LIST_NICKNAME_MAX_LENGTH}`, 'g')) ?? []
    assert.equal(checks.length, 2)
  })
  it('専用のメモは 500 字(普段のメモの MEMO_MAX_LENGTH と同じ・DB の CHECK)', () => {
    assert.equal(MEMO_MAX_LENGTH, 500)
    assert.ok(SQL.includes(`char_length(memo) between 1 and ${MEMO_MAX_LENGTH}`))
  })
  it('リンクの値は 16 進 64 字(DB の正規表現)', () => {
    assert.equal(SHARED_LIST_TOKEN_LENGTH, 64)
    assert.ok(SQL.includes(`'^[0-9a-f]{${SHARED_LIST_TOKEN_LENGTH}}$'`))
  })
  it('名前は 1〜15 字(リストの名前と同じ)', () => {
    assert.equal(LIST_NAME_MAX_LENGTH, 15)
    assert.ok(SQL.includes(`char_length(name) between 1 and ${LIST_NAME_MAX_LENGTH}`))
  })
  it('旧い名前 SHARED_LIST_TTL_DAYS は無い(既定・最小・最大の 3 つに置き換えた)', () => {
    assert.equal('SHARED_LIST_TTL_DAYS' in sharedConstants, false)
  })
})

describe('入力の Zod', () => {
  it('token は小文字の 16 進 64 字だけ', () => {
    assert.equal(sharedListTokenSchema.safeParse('0'.repeat(64)).success, true)
    for (const bad of ['0'.repeat(63), '0'.repeat(65), 'G'.repeat(64), 'A'.repeat(64), '', null, 1]) {
      assert.equal(sharedListTokenSchema.safeParse(bad).success, false)
    }
  })
  it('日数は整数の 1〜90 だけ', () => {
    for (const ok of [1, 30, 90]) assert.equal(sharedListDaysSchema.safeParse(ok).success, true, String(ok))
    for (const bad of [0, 91, -1, 1.5, NaN, '30', null, undefined]) assert.equal(sharedListDaysSchema.safeParse(bad).success, false, String(bad))
  })
  it('位置は整数の 0〜19 だけ', () => {
    for (const ok of [0, 19]) assert.equal(sharedListPositionSchema.safeParse(ok).success, true)
    for (const bad of [-1, 20, 0.5, '0', null]) assert.equal(sharedListPositionSchema.safeParse(bad).success, false, String(bad))
  })

  describe('作る入力(名前・日数・店と各メモ)', () => {
    const base = { name: '忘年会', days: 30, items: [{ kind: 'saved', savedPlaceId: UUID }] }
    it('余分な鍵(userId・token・expiresAt)を落とし、メモを送らなければ null になる', () => {
      const parsed = createSharedListInputSchema.parse({ ...base, userId: 'x', token: 'y', expiresAt: 'z' })
      assert.deepEqual(parsed, { name: '忘年会', days: 30, items: [{ kind: 'saved', savedPlaceId: UUID, memo: null }] })
    })
    it('名前は trim され、メモは文字を除き前後を除いた値になる(空・空白だけは null)', () => {
      const parsed = createSharedListInputSchema.parse({
        name: ' 忘年会 ',
        days: 7,
        items: [
          { kind: 'saved', savedPlaceId: UUID, memo: '  1 行目\r\n2 行目‮ ' },
          { kind: 'saved', savedPlaceId: UUID2, memo: '   ' },
        ],
      })
      assert.equal(parsed.name, '忘年会')
      assert.deepEqual(parsed.items, [
        { kind: 'saved', savedPlaceId: UUID, memo: '1 行目\n2 行目' },
        { kind: 'saved', savedPlaceId: UUID2, memo: null },
      ])
    })
    it('メモは 500 字まで(コードポイント)。501 字は拒む・切り詰めない', () => {
      const memoOf = (memo) => createSharedListInputSchema.safeParse({ ...base, items: [{ kind: 'saved', savedPlaceId: UUID, memo }] })
      assert.equal(memoOf('あ'.repeat(500)).success, true)
      assert.equal(memoOf('あ'.repeat(501)).success, false)
      assert.equal(memoOf('😀'.repeat(500)).success, true)
      assert.equal(memoOf('😀'.repeat(501)).success, false)
      assert.equal(memoOf(null).success, true)
      assert.equal(memoOf(1).success, false)
    })
    it('名前 16 字・日数 0 と 91・店 0 個と 21 個・同じ店の重複・uuid でない店は拒む。20 個は通る', () => {
      const many = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'saved', savedPlaceId: `c0000000-0000-4000-8000-0000000003${String(i).padStart(2, '0')}` }))
      for (const bad of [
        { ...base, name: 'あ'.repeat(16) },
        { ...base, name: '' },
        { ...base, days: 0 },
        { ...base, days: 91 },
        { ...base, days: undefined },
        { ...base, items: [] },
        { ...base, items: many(21) },
        { ...base, items: [{ kind: 'saved', savedPlaceId: UUID }, { kind: 'saved', savedPlaceId: UUID }] },
        { ...base, items: [{ kind: 'saved', savedPlaceId: 'not-uuid' }] },
        { ...base, items: undefined },
      ]) {
        assert.equal(createSharedListInputSchema.safeParse(bad).success, false)
      }
      assert.equal(createSharedListInputSchema.safeParse({ ...base, items: many(20) }).success, true)
      assert.equal(createSharedListInputSchema.safeParse({ ...base, days: 1 }).success, true)
      assert.equal(createSharedListInputSchema.safeParse({ ...base, days: 90 }).success, true)
    })
  })

  it('止める入力・一括保存の入力は余分な鍵を落とす', () => {
    assert.deepEqual(deleteSharedListInputSchema.parse({ sharedListId: UUID, userId: 'x' }), { sharedListId: UUID })
    assert.deepEqual(importSharedListInputSchema.parse({ token: TOKEN, userId: 'x' }), { token: TOKEN })
  })

  it('期限を変える入力は uuid と日数 1〜90 だけ(余分な鍵を落とす)', () => {
    assert.deepEqual(setSharedListExpiryInputSchema.parse({ sharedListId: UUID, days: 90, expiresAt: 'x' }), { sharedListId: UUID, days: 90 })
    for (const bad of [{ sharedListId: UUID, days: 0 }, { sharedListId: UUID, days: 91 }, { sharedListId: 'x', days: 5 }, { days: 5 }]) {
      assert.equal(setSharedListExpiryInputSchema.safeParse(bad).success, false)
    }
  })

  describe('メモを直す入力', () => {
    it('文字を除いた値になり、null・空・空白だけはメモを消す(null)', () => {
      const parse = (memo) => updateSharedListMemoInputSchema.parse({ sharedListId: UUID, position: 3, memo })
      assert.deepEqual(parse(' 席は 6 時 \r '), { sharedListId: UUID, position: 3, memo: '席は 6 時' })
      assert.equal(parse(null).memo, null)
      assert.equal(parse('').memo, null)
      assert.equal(parse('  \n ').memo, null)
    })
    it('位置が 0〜19 でない・memo の鍵が無い・501 字は拒む。余分な鍵は落とす', () => {
      for (const bad of [
        { sharedListId: UUID, position: 20, memo: null },
        { sharedListId: UUID, position: -1, memo: null },
        { sharedListId: UUID, memo: null },
        { sharedListId: UUID, position: 0 },
        { sharedListId: UUID, position: 0, memo: 'あ'.repeat(501) },
      ]) {
        assert.equal(updateSharedListMemoInputSchema.safeParse(bad).success, false)
      }
      assert.deepEqual(updateSharedListMemoInputSchema.parse({ sharedListId: UUID, position: 0, memo: 'a', userId: 'x' }), {
        sharedListId: UUID,
        position: 0,
        memo: 'a',
      })
    })
  })

  it('投票の入力は token・ニックネーム・操作と、cast・change の位置 0〜19 と店の印だけ(ブラウザの印・cookie は入力に含めない・cancel は位置も店の印も持たない)', () => {
    assert.deepEqual(
      voteSharedListInputSchema.parse({ token: TOKEN, nickname: ' ＹＵＫＩ ', action: 'change', position: 19, googlePlaceId: 'ChIJ_x', voter: 'x' }),
      { token: TOKEN, nickname: 'YUKI', action: 'change', position: 19, googlePlaceId: 'ChIJ_x' },
    )
    assert.deepEqual(voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'a', action: 'cast', position: 0, googlePlaceId: 'ChIJ_x' }), {
      token: TOKEN,
      nickname: 'a',
      action: 'cast',
      position: 0,
      googlePlaceId: 'ChIJ_x',
    })
    assert.deepEqual(voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'a', action: 'cancel', position: 3, googlePlaceId: 'ChIJ_x' }), {
      token: TOKEN,
      nickname: 'a',
      action: 'cancel',
    })
    for (const bad of [
      { token: TOKEN, nickname: 'a', action: 'cast', position: 20, googlePlaceId: 'ChIJ_x' },
      { token: TOKEN, nickname: 'a', action: 'cast', position: 0 },
      { token: TOKEN, nickname: 'a', action: 'change', position: 0 },
      { token: TOKEN, nickname: 'a', action: 'cast', googlePlaceId: 'ChIJ_x' },
      { token: TOKEN, nickname: 'a', action: 'cast' },
      { token: TOKEN, nickname: 'a', action: 'change' },
      { token: TOKEN, nickname: 'a', action: 'on', position: 0, googlePlaceId: 'ChIJ_x' },
      { token: TOKEN, nickname: 'a', position: 0, googlePlaceId: 'ChIJ_x', on: true },
      { token: TOKEN, nickname: '', action: 'cancel' },
      { token: TOKEN, nickname: ' ', action: 'cancel' },
      { token: TOKEN, nickname: 'あ'.repeat(16), action: 'cancel' },
      { token: 'A'.repeat(64), nickname: 'a', action: 'cancel' },
      { nickname: 'a', action: 'cancel' },
    ]) {
      assert.equal(voteSharedListInputSchema.safeParse(bad).success, false, JSON.stringify(bad))
    }
  })
})
