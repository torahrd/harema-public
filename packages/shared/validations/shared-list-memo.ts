import { z } from 'zod'
import { MEMO_MAX_LENGTH } from '../constants'
import { codePointLength } from './char-length'
import { hasForbiddenUsernameCharacter } from './username'

/**
 * 共有のリスト(一時リスト)の店ごとの専用のメモ(`shared_list_places.memo`)の文字の除き。
 * 写す時(保存した店の普段のメモ `saved_places.memo` を専用のメモの欄に入れる時)と送る時(作る・直す)に、
 * web と iPhone が**同じこの関数**を通す。
 *
 * - CR(U+000D)・CRLF は LF(U+000A)に直す(DB の CHECK は CR を拒む。画面が改行を CR で持つ端末があるため)。
 * - DB の CHECK(29 本目の `shared_list_places.memo`)と同じ集合を除く: 制御(C0・DEL・C1)・ゼロ幅・方向制御・BOM。
 *   名前の CHECK(`hasForbiddenUsernameCharacter` と同じ集合)から**改行 U+000A だけを許す**。ZWJ U+200D と異体字セレクタ U+FE00〜FE0F は
 *   絵文字に要るので残す。タブは除く(DB が拒むため)。
 * 集合の判定は `hasForbiddenUsernameCharacter`(単一の真実源)を使う。DB の正規表現との一致は
 * `apps/web/src/lib/shared-lists/test/shared-list-memo.test.mjs` が全コードポイントで照らす。
 * 長さの検査・前後の空白の扱いはここでしない(`sharedListMemoSchema`)。
 */
export function sanitizeSharedListMemo(value: string): string {
  let out = ''
  for (const character of value.replace(/\r\n?/g, '\n')) {
    if (character === '\n' || !hasForbiddenUsernameCharacter(character)) out += character
  }
  return out
}

/**
 * 専用のメモの Zod(送る側・web も iPhone も同じ)。文字を除いた(`sanitizeSharedListMemo`)後、前後の空白を除き、
 * 空なら `null`(DB は空文字を拒み、メモ無しは null)。残りがコードポイントで 500 字(`MEMO_MAX_LENGTH`・DB の CHECK の鏡像)を超えれば拒む
 * (切り詰めない)。出力は `string`(1〜500 字)か `null`。
 */
export const sharedListMemoSchema = z
  .string()
  .transform((value) => {
    const cleaned = sanitizeSharedListMemo(value).trim()
    return cleaned === '' ? null : cleaned
  })
  .refine((value) => value === null || codePointLength(value) <= MEMO_MAX_LENGTH)
