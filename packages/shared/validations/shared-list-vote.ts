import { z } from 'zod'
import { SHARED_LIST_NICKNAME_MAX_LENGTH } from '../constants'
import { codePointLength } from './char-length'
import { googlePlaceIdSchema } from './saved-place'
import { sharedListPositionSchema, sharedListTokenSchema } from './shared-list'
import { hasForbiddenUsernameCharacter } from './username'

/**
 * 一時リストの投票のニックネーム(計画 §5.2)。人の数え方は DB の 1 か所が正本(`shared_list_vote_status`・`shared_list_vote` が
 * `btrim(normalize(入力, NFKC))` で保存する形を作り、`lower(… collate "C")` で照合の値を作る)。ここの関数と Zod は、送る前の検査と、
 * 入力の欄の切りだけを受け持つ(食い違っても DB が正で、画面は失敗の知らせになる)。web と iPhone が同じこれを通す。
 *
 * - 保存する形 = NFKC にして、前後の空白(U+0020 だけ)を除いた物。NFKC は全角の空白(U+3000)・NBSP(U+00A0)・EN SPACE(U+2002)などを
 *   U+0020 にするので、前後の空白の除きに入る。**JS の `trim()` は使わない**: DB の `btrim` は U+0020 だけを除き、`trim()` はタブ・改行・
 *   U+1680・U+2028 なども除くので、食い違う(それらは下の `hasForbiddenUsernameCharacter` か DB の CHECK が拒む側に残る)。
 * - 照合の値(ASCII の英字だけ小文字)は DB の中だけで使う。ひらがなとカタカナ・非 ASCII の大文字小文字は畳まない。画面は照合の値を持たない。
 */
export function normalizeSharedListNickname(value: string): string {
  const text = value.normalize('NFKC')
  let start = 0
  let end = text.length
  while (start < end && text.charCodeAt(start) === 0x20) start += 1
  while (end > start && text.charCodeAt(end - 1) === 0x20) end -= 1
  return text.slice(start, end)
}

/**
 * ニックネームの Zod。保存する形(`normalizeSharedListNickname`)にしてから、コードポイントで 1〜`SHARED_LIST_NICKNAME_MAX_LENGTH`(15)字・
 * 不可視・制御・方向制御の文字(`hasForbiddenUsernameCharacter`。DB の CHECK と同じ集合)を含まないことを確かめる。
 * 出力は保存する形の `string`(空白だけ・空は拒む)。
 */
export const sharedListNicknameSchema = z
  .string()
  .transform(normalizeSharedListNickname)
  .refine((value) => {
    const length = codePointLength(value)
    return length >= 1 && length <= SHARED_LIST_NICKNAME_MAX_LENGTH && !hasForbiddenUsernameCharacter(value)
  })

/**
 * 入力の欄の切り。入力のたびに、保存する形にした後の字数を数え、`SHARED_LIST_NICKNAME_MAX_LENGTH` を超える分を末尾から切る。
 * 欄に見せるのは入力のままの字(NFKC にした字ではない)なので、入力の先頭から数えて、保存する形が 15 字に収まる一番長い所で切る
 * (切り方はコードポイントの単位。リストの名前の欄 `list-editor-sheet.tsx` の `[...value].slice` と同じ)。
 * 塞ぐ損: 入力の 15 コードポイントで切ると、`㍻`(NFKC で `平成` の 2 字)などを含む 15 字は保存する形で 16 字になり、
 * 「1〜15 文字で入力してください。」を守っているのに DB の 22023 で失敗し、何度押しても通らない。
 * 入力を伸ばしても保存する形の字数は減らない(文字を足すと、直前の文字と合わさっても数は同じか増える)ので、二分探索で足りる。
 * 収まっていれば入力をそのまま返す。
 */
export function clipSharedListNicknameInput(value: string): string {
  const characters = [...value]
  const fits = (count: number): boolean =>
    codePointLength(normalizeSharedListNickname(characters.slice(0, count).join(''))) <= SHARED_LIST_NICKNAME_MAX_LENGTH
  if (fits(characters.length)) return value
  let low = 0
  let high = characters.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(middle)) low = middle
    else high = middle - 1
  }
  return characters.slice(0, low).join('')
}

/** 投票の操作。`cast` = 新しい票・`change` = 投票先の変更・`cancel` = 取り消し(DB の `shared_list_vote` の `p_action`)。 */
export const sharedListVoteActionSchema = z.enum(['cast', 'change', 'cancel'])
export type SharedListVoteAction = z.infer<typeof sharedListVoteActionSchema>

/**
 * 「次へ」の判定の入力(ログインなし・`shared_list_vote_status`)。リンクの値とニックネームだけ(印・利用者の ID は入れない)。
 * 出力の `nickname` は保存する形。
 */
export const checkVoteNicknameInputSchema = z.object({
  token: sharedListTokenSchema,
  nickname: sharedListNicknameSchema,
})
export type CheckVoteNicknameInput = z.infer<typeof checkVoteNicknameInputSchema>

/**
 * 投票の入力(ログインなし・`shared_list_vote`)。リンクの値・ニックネーム・操作と、店の位置(0〜19)と、その位置に画面が出していた店の印
 * (`googlePlaceId`。`shared_list_view` が返す値。`cast` と `change` だけ・`cancel` は両方持たない。持っていても出力に残らない)。
 * 位置だけだと、画面を開いた後に作成者が店を入れ替えた時に、別の店に票が入る(#388)ので、DB が位置の店の印と照らす。
 * ブラウザの印・Cookie は入力に含めない(ブラウザに何も残さない)。出力の `nickname` は保存する形。
 */
export const voteSharedListInputSchema = z.discriminatedUnion('action', [
  z.object({
    token: sharedListTokenSchema,
    nickname: sharedListNicknameSchema,
    action: z.literal('cast'),
    position: sharedListPositionSchema,
    googlePlaceId: googlePlaceIdSchema,
  }),
  z.object({
    token: sharedListTokenSchema,
    nickname: sharedListNicknameSchema,
    action: z.literal('change'),
    position: sharedListPositionSchema,
    googlePlaceId: googlePlaceIdSchema,
  }),
  z.object({
    token: sharedListTokenSchema,
    nickname: sharedListNicknameSchema,
    action: z.literal('cancel'),
  }),
])
export type VoteSharedListInput = z.infer<typeof voteSharedListInputSchema>
