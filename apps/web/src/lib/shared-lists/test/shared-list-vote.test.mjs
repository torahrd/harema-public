// 一時リストの投票のニックネーム(packages/shared/validations/shared-list-vote.ts)。web と iPhone が同じ関数と Zod を通る(W-13)。
// 計画 §5.2・§13.1 の D-13 と同じ例で、正規化の結果が DB(pgTAP 20 の D-13)の保存する形と同じであることを照らす。
// 人の数え方の正本は DB。ここは送る前の検査と、入力の欄の切りだけ。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkVoteNicknameInputSchema,
  clipSharedListNicknameInput,
  normalizeSharedListNickname,
  sharedListNicknameSchema,
  voteSharedListInputSchema,
} from '../../../../../../packages/shared/validations/shared-list-vote.ts'
import { hasForbiddenUsernameCharacter } from '../../../../../../packages/shared/validations/username.ts'

const SQL = readFileSync(
  fileURLToPath(new URL('../../../../../../packages/supabase/supabase/migrations/20261215000001_shared_lists.sql', import.meta.url)),
  'utf8',
)
const TOKEN = Array.from({ length: 64 }, (_, index) => (index % 16).toString(16)).join('') // 架空のリンクの値(16 進 64 字)

/** migration の nickname の CHECK の `nickname !~ '[...]'` の集合。PostgreSQL の `\uXXXX` と JS の `\uXXXX` は同じ書き方。 */
function dbNicknameForbiddenSet() {
  const match = SQL.match(/nickname !~ '(\[[^']+\])'/)
  assert.ok(match, 'migration に nickname の文字の CHECK がある')
  return new RegExp(match[1], 'u')
}

const codePoints = (text) => [...text].length
const GPID = 'ChIJ_place_A' // 架空の店の印(google_place_id)
const GOOGLE_PLACE_ID_MAX = 512 // packages/shared/constants/limits.ts の GOOGLE_PLACE_ID_MAX_LENGTH と同じ

describe('normalizeSharedListNickname(D-13 と同じ例)', () => {
  it('全角の英数・半角カナ・全角の空白・NBSP・EN SPACE は NFKC になり、前後の空白が除かれる', () => {
    assert.equal(normalizeSharedListNickname('ＹＵＫＩ'), 'YUKI')
    assert.equal(normalizeSharedListNickname('ﾕｷ'), 'ユキ')
    assert.equal(normalizeSharedListNickname('　さくら　'), 'さくら')
    assert.equal(normalizeSharedListNickname(' Mei '), 'Mei')
    assert.equal(normalizeSharedListNickname('１２３'), '123')
    assert.equal(normalizeSharedListNickname('  a b  '), 'a b', '内側の空白は残す')
  })
  it('ひらがなとカタカナ・ASCII の大文字小文字は畳まない(照合の値は DB の中だけ)', () => {
    assert.equal(normalizeSharedListNickname('ゆき'), 'ゆき')
    assert.equal(normalizeSharedListNickname('ユキ'), 'ユキ')
    assert.equal(normalizeSharedListNickname('Yuki'), 'Yuki')
    assert.equal(normalizeSharedListNickname('ÉLAN'), 'ÉLAN')
  })
  it('前後の空白は U+0020 だけを除く(DB の btrim と同じ。JS の trim ではない)', () => {
    assert.equal(normalizeSharedListNickname('a\t'), 'a\t')
    assert.equal(normalizeSharedListNickname('\n a'), '\n a')
    assert.equal(normalizeSharedListNickname('a '), 'a ')
    assert.equal(normalizeSharedListNickname('   '), '')
    assert.equal(normalizeSharedListNickname(''), '')
  })
  it('冪等(2 回通しても同じ)', () => {
    for (const text of ['ＹＵＫＩ', '　ﾕｷ　', '㍻abc', '  x ']) {
      const once = normalizeSharedListNickname(text)
      assert.equal(normalizeSharedListNickname(once), once)
    }
  })
})

describe('sharedListNicknameSchema(D-13 と同じ例で、DB の結果と同じ)', () => {
  it('㍻ と 13 字(入力 14 字)は NFKC の後 15 字で通り、平成で始まる', () => {
    const parsed = sharedListNicknameSchema.parse('㍻' + 'a'.repeat(13))
    assert.equal(parsed, '平成' + 'a'.repeat(13))
    assert.equal(codePoints(parsed), 15)
  })
  it('㍻ と 14 字(入力 15 字)は NFKC の後 16 字で拒む', () => {
    assert.equal(codePoints('㍻' + 'b'.repeat(14)), 15)
    assert.equal(sharedListNicknameSchema.safeParse('㍻' + 'b'.repeat(14)).success, false)
  })
  it('1〜15 字(コードポイント)。絵文字は 1 字に数える', () => {
    assert.equal(sharedListNicknameSchema.safeParse('あ'.repeat(15)).success, true)
    assert.equal(sharedListNicknameSchema.safeParse('あ'.repeat(16)).success, false)
    assert.equal(sharedListNicknameSchema.safeParse('a').success, true)
    assert.equal(sharedListNicknameSchema.safeParse('😀'.repeat(15)).success, true)
    assert.equal(sharedListNicknameSchema.safeParse('😀'.repeat(16)).success, false)
  })
  it('空・空白だけ(半角・全角・NBSP)は拒む', () => {
    for (const text of ['', ' ', '   ', '　　', ' ', ' 　  ']) {
      assert.equal(sharedListNicknameSchema.safeParse(text).success, false, JSON.stringify(text))
    }
  })
  it('不可視・制御・方向制御・ゼロ幅・BOM・タブは拒む。ZWJ と異体字セレクタ(絵文字)は通す', () => {
    for (const bad of ['ab‮cd', 'ab​', 'ab\t', '\tab', 'ab﻿', 'a\u0085b', 'a\u007fb']) {
      assert.equal(sharedListNicknameSchema.safeParse(bad).success, false, JSON.stringify(bad))
    }
    assert.equal(sharedListNicknameSchema.safeParse('👨‍👩️').success, true)
  })
  it('文字列でなければ拒む', () => {
    for (const bad of [null, undefined, 1, {}, ['a']]) assert.equal(sharedListNicknameSchema.safeParse(bad).success, false)
  })
  it('出力は保存する形(表示にも使う)。大文字小文字は入力のまま', () => {
    assert.equal(sharedListNicknameSchema.parse('　Yuki '), 'Yuki')
    assert.equal(sharedListNicknameSchema.parse('ＹＵＫＩ'), 'YUKI')
  })
})

describe('DB の nickname の CHECK の集合との一致', () => {
  it('全コードポイント(0〜0xFFFF のサロゲート以外)で、shared の判定と同じ(NUL は DB の text に入らないので除く)', () => {
    const forbidden = dbNicknameForbiddenSet()
    let checked = 0
    for (let code = 1; code <= 0xffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue
      const character = String.fromCodePoint(code)
      assert.equal(hasForbiddenUsernameCharacter(character), forbidden.test(character), `U+${code.toString(16).padStart(4, '0')}`)
      checked += 1
    }
    assert.ok(checked > 60000)
    assert.equal(forbidden.test('‍'), false, 'DB は ZWJ を許す')
    assert.equal(forbidden.test('️'), false, 'DB は異体字セレクタを許す')
  })
  it('migration の字数の CHECK は 1〜15(shared の SHARED_LIST_NICKNAME_MAX_LENGTH と同じ)', () => {
    assert.ok(/nickname text not null check \([\s\S]*?char_length\(nickname\) between 1 and 15/.test(SQL))
  })
})

describe('clipSharedListNicknameInput(欄の切り・W-13)', () => {
  it('収まっていれば入力をそのまま返す(NFKC にしない・前後の空白も残す)', () => {
    assert.equal(clipSharedListNicknameInput(''), '')
    assert.equal(clipSharedListNicknameInput('ＹＵＫＩ'), 'ＹＵＫＩ')
    assert.equal(clipSharedListNicknameInput('  ゆき  '), '  ゆき  ')
    assert.equal(clipSharedListNicknameInput('あ'.repeat(15)), 'あ'.repeat(15))
  })
  it('16 字目から末尾を切る(コードポイントの単位。絵文字を割らない)', () => {
    assert.equal(clipSharedListNicknameInput('あ'.repeat(16)), 'あ'.repeat(15))
    assert.equal(clipSharedListNicknameInput('😀'.repeat(20)), '😀'.repeat(15))
  })
  it('㍻ と 14 字(入力 15 字・NFKC の後 16 字)は、NFKC の後 15 字に収まる所(㍻ と 13 字)で切る。Zod はその値を通す', () => {
    const clipped = clipSharedListNicknameInput('㍻' + 'b'.repeat(14))
    assert.equal(clipped, '㍻' + 'b'.repeat(13))
    assert.equal(sharedListNicknameSchema.safeParse(clipped).success, true)
    assert.equal(codePoints(normalizeSharedListNickname(clipped)), 15)
  })
  it('㍻ だけ 15 字を並べても、保存する形が 15 字に収まる所で切る(欄に見せるのは入力のままの字)', () => {
    const clipped = clipSharedListNicknameInput('㍻'.repeat(15))
    assert.equal(clipped, '㍻'.repeat(7))
    assert.equal(codePoints(normalizeSharedListNickname(clipped)), 14)
    assert.equal(sharedListNicknameSchema.safeParse(clipped).success, true)
  })
  it('切った結果は、元の入力の先頭の部分で、どの入力でも Zod を通す(空白だけの入力は除く)', () => {
    const samples = ['㍻'.repeat(30), 'ａ'.repeat(40), '　'.repeat(5) + 'あ'.repeat(20), 'ﾊﾟ'.repeat(20), '平成'.repeat(10), 'x'.repeat(100)]
    for (const sample of samples) {
      const clipped = clipSharedListNicknameInput(sample)
      assert.ok(sample.startsWith(clipped))
      assert.equal(sharedListNicknameSchema.safeParse(clipped).success, true, JSON.stringify(sample))
      // 1 字足すと 15 字を超える(= 一番長い所で切っている)
      if (clipped !== sample) {
        const next = [...sample].slice(0, [...clipped].length + 1).join('')
        assert.ok(codePoints(normalizeSharedListNickname(next)) > 15, JSON.stringify(sample))
      }
    }
  })
  it('前後の空白は字数に数えない(後ろの空白は残る)', () => {
    assert.equal(clipSharedListNicknameInput('あ'.repeat(15) + '  '), 'あ'.repeat(15) + '  ')
    assert.equal(clipSharedListNicknameInput('  ' + 'あ'.repeat(16)), '  ' + 'あ'.repeat(15))
  })
  it('半角カナの濁点は直前の字と合わさる(字数が増えない)ので、その分も入る', () => {
    // ｶﾞ は NFKC で ガ(1 字)。15 組 = 15 字。
    assert.equal(clipSharedListNicknameInput('ｶﾞ'.repeat(15)), 'ｶﾞ'.repeat(15))
    assert.equal(clipSharedListNicknameInput('ｶﾞ'.repeat(16)), 'ｶﾞ'.repeat(15))
  })
})

describe('checkVoteNicknameInputSchema・voteSharedListInputSchema', () => {
  it('判定の入力: token とニックネーム(保存する形)だけ。形の違う token・誤りのニックネームは拒む', () => {
    assert.deepEqual(checkVoteNicknameInputSchema.parse({ token: TOKEN, nickname: '　ＹＵＫＩ ', extra: 1 }), { token: TOKEN, nickname: 'YUKI' })
    assert.equal(checkVoteNicknameInputSchema.safeParse({ token: 'short', nickname: 'a' }).success, false)
    assert.equal(checkVoteNicknameInputSchema.safeParse({ token: TOKEN.toUpperCase(), nickname: 'a' }).success, false)
    assert.equal(checkVoteNicknameInputSchema.safeParse({ token: TOKEN, nickname: '   ' }).success, false)
  })
  it('cast・change は店の位置(0〜19)と、画面に出していた店の印(googlePlaceId)が要る', () => {
    assert.deepEqual(voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'ゆき', action: 'cast', position: 0, googlePlaceId: GPID }), {
      token: TOKEN,
      nickname: 'ゆき',
      action: 'cast',
      position: 0,
      googlePlaceId: GPID,
    })
    assert.equal(
      voteSharedListInputSchema.safeParse({ token: TOKEN, nickname: 'ゆき', action: 'change', position: 19, googlePlaceId: GPID }).success,
      true,
    )
    for (const position of [20, -1, 1.5]) {
      assert.equal(
        voteSharedListInputSchema.safeParse({ token: TOKEN, nickname: 'ゆき', action: 'cast', position, googlePlaceId: GPID }).success,
        false,
        String(position),
      )
    }
    assert.equal(voteSharedListInputSchema.safeParse({ token: TOKEN, nickname: 'ゆき', action: 'cast', googlePlaceId: GPID }).success, false)
    assert.equal(voteSharedListInputSchema.safeParse({ token: TOKEN, nickname: 'ゆき', action: 'change', googlePlaceId: GPID }).success, false)
  })
  it('cast・change は店の印が無い・空・形が違う(googlePlaceIdSchema の外)と拒む', () => {
    for (const action of ['cast', 'change']) {
      const base = { token: TOKEN, nickname: 'ゆき', action, position: 0 }
      assert.equal(voteSharedListInputSchema.safeParse(base).success, false, `${action} 印なし`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: '' }).success, false, `${action} 空`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: '   ' }).success, false, `${action} 空白だけ`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: null }).success, false, `${action} null`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: 7 }).success, false, `${action} 数`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: 'x'.repeat(GOOGLE_PLACE_ID_MAX + 1) }).success, false, `${action} 長すぎる`)
      assert.equal(voteSharedListInputSchema.safeParse({ ...base, googlePlaceId: 'x'.repeat(GOOGLE_PLACE_ID_MAX) }).success, true, `${action} 上限ちょうど`)
    }
  })
  it('cancel は店の位置と店の印を持たない(渡しても出力に残らない)', () => {
    assert.deepEqual(voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'ゆき', action: 'cancel' }), { token: TOKEN, nickname: 'ゆき', action: 'cancel' })
    assert.deepEqual(
      voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'ゆき', action: 'cancel', position: 3, googlePlaceId: GPID }),
      { token: TOKEN, nickname: 'ゆき', action: 'cancel' },
    )
  })
  it('知らない操作・古い形(on・印)は拒む。ブラウザの印の入力は無い', () => {
    assert.equal(voteSharedListInputSchema.safeParse({ token: TOKEN, nickname: 'ゆき', action: 'vote', position: 0, googlePlaceId: GPID }).success, false)
    assert.equal(voteSharedListInputSchema.safeParse({ token: TOKEN, position: 0, on: true }).success, false)
    const parsed = voteSharedListInputSchema.parse({ token: TOKEN, nickname: 'ゆき', action: 'cast', position: 0, googlePlaceId: GPID, voter: 'a'.repeat(32) })
    assert.equal('voter' in parsed, false)
  })
})
