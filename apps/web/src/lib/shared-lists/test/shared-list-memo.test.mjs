// 専用のメモの文字の除き(packages/shared/validations/shared-list-memo.ts)。web と iPhone が同じ関数を通る。
// DB の CHECK(29 本目の shared_list_places.memo の正規表現)と同じ集合を除くことを、migration の文字から取り出して全コードポイントで照らす。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { sanitizeSharedListMemo, sharedListMemoSchema } from '../../../../../../packages/shared/validations/shared-list-memo.ts'

const SQL = readFileSync(
  fileURLToPath(new URL('../../../../../../packages/supabase/supabase/migrations/20261215000001_shared_lists.sql', import.meta.url)),
  'utf8',
)

/** migration の memo の CHECK の `memo !~ '[...]'` の集合。PostgreSQL の `\uXXXX` と JS の `\uXXXX` は同じ書き方。 */
function dbMemoForbiddenSet() {
  const match = SQL.match(/memo !~ '(\[[^']+\])'/)
  assert.ok(match, 'migration に memo の文字の CHECK がある')
  return new RegExp(match[1], 'u')
}

describe('sanitizeSharedListMemo', () => {
  it('普通の文・改行・絵文字(ZWJ・異体字セレクタ)・日本語はそのまま', () => {
    const text = '予約は 18:00〜\n席は奥 👨‍👩‍👧 ❤️ ほか「かぎ括弧」'
    assert.equal(sanitizeSharedListMemo(text), text)
  })
  it('CRLF と CR は LF に直す', () => {
    assert.equal(sanitizeSharedListMemo('a\r\nb\rc\nd'), 'a\nb\nc\nd')
  })
  it('制御(タブ・NUL・DEL・C1)・ゼロ幅・方向制御・BOM を除く', () => {
    assert.equal(sanitizeSharedListMemo('a\tb\u0000c\u007fd\u0085e'), 'abcde')
    assert.equal(sanitizeSharedListMemo('a​b‌c‎d‏e⁠f﻿g'), 'abcdefg')
    assert.equal(sanitizeSharedListMemo('a‮b‪c⁦d⁩e'), 'abcde')
  })
  it('冪等(2 回通しても同じ)', () => {
    const once = sanitizeSharedListMemo('x\r\ny‮\tz')
    assert.equal(sanitizeSharedListMemo(once), once)
  })
  it('DB の CHECK の集合と全コードポイント(0〜0xFFFF のサロゲート以外)で一致: CR 以外は、DB が拒む字だけを除く', () => {
    const forbidden = dbMemoForbiddenSet()
    let checked = 0
    for (let code = 0; code <= 0xffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue
      if (code === 0x0d) continue // CR は LF に直す(下の別の検査)
      if (code === 0x00) continue // NUL は PostgreSQL の text に入らないので DB の集合に無い(shared は除く。下で見る)
      const character = String.fromCodePoint(code)
      const kept = sanitizeSharedListMemo(`a${character}b`) === `a${character}b`
      assert.equal(kept, !forbidden.test(character), `U+${code.toString(16).padStart(4, '0')}`)
      checked += 1
    }
    assert.ok(checked > 60000)
    assert.equal(sanitizeSharedListMemo('a\u0000b'), 'ab')
    assert.equal(forbidden.test('\r'), true, 'DB は CR を拒む(shared が LF に直してから送る)')
    assert.equal(forbidden.test('\n'), false, 'DB は LF を許す')
    assert.equal(forbidden.test('‍'), false, 'DB は ZWJ を許す')
    assert.equal(forbidden.test('️'), false, 'DB は異体字セレクタを許す')
  })
  it('除いた結果は DB の集合に当たらない(CR が残らない)', () => {
    const forbidden = dbMemoForbiddenSet()
    for (const text of ['a\r\nb', 'x\ry', '‮\u0000\t\r', 'ふつう\n2 行目']) {
      assert.equal(forbidden.test(sanitizeSharedListMemo(text)), false)
    }
  })
})

describe('sharedListMemoSchema', () => {
  it('文字を除き、前後の空白を除き、空なら null', () => {
    assert.equal(sharedListMemoSchema.parse('  a\r\nb  '), 'a\nb')
    assert.equal(sharedListMemoSchema.parse(''), null)
    assert.equal(sharedListMemoSchema.parse('​ \t'), null)
  })
  it('500 字(コードポイント)まで。改行の CRLF は 1 字に数える', () => {
    assert.equal(sharedListMemoSchema.safeParse('あ'.repeat(500)).success, true)
    assert.equal(sharedListMemoSchema.safeParse('あ'.repeat(501)).success, false)
    assert.equal(sharedListMemoSchema.safeParse('a' + '\r\n' + 'あ'.repeat(498)).success, true, 'a + LF + 498 = 500 字')
    assert.equal(sharedListMemoSchema.safeParse('a' + '\r\n' + 'あ'.repeat(499)).success, false)
  })
  it('文字列でなければ拒む', () => {
    for (const bad of [null, undefined, 1, {}]) assert.equal(sharedListMemoSchema.safeParse(bad).success, false)
  }
  )
})
