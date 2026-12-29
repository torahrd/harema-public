/** 書く所の、web だけの純粋な関数(DOM・通信を触らない)。iPhone と共有する物は `@harema/shared/memo` に在る。 */
import { SHOP_NAME_MAX_LENGTH, meetsSearchMinLength } from '@harema/shared/constants'
import { cleanTyped, typedFromText, type MemoDraft, type MemoDraftEdits, type MemoTyped } from '@harema/shared/memo'
import { createMemoShopEditor, type MemoShopEditor, type MemoShopPatch } from '@harema/shared/memo-shop'
import type { ShopCandidate, ShopSearchResponse } from '@harema/shared/shop-search'
import type { SaveMemoShopResult } from '@harema/shared/validations'

// ── 位置 ──

/** 書く行の上端を置く所(送れる親の上端から)。iPhone の Safari は、キーボードが出ると見える範囲が下へずれるので、その分を足す。 */
export function writeTop({
  marginTop,
  scrollerTop,
  viewportTop,
}: {
  marginTop: number
  scrollerTop: number
  viewportTop: number
}): number {
  return marginTop + Math.max(0, viewportTop - scrollerTop)
}

/** 書く行(送れる親の中の上端 `slotTop`)を `top` に置く時の `scrollTop`。 */
export function liftTarget(slotTop: number, top: number): number {
  return Math.max(0, slotTop - top)
}

export function needsLift(now: number, target: number): boolean {
  return Math.abs(now - target) > 1
}

// ── 候補 ──

/** 店データの検索の最後の返事と、その時に送った字。 */
export type ShopSearch = { readonly text: string; readonly response: ShopSearchResponse }

/** Google の候補を引いてよいか。店データを引けない人と、今の字で店データが見つからない時だけ。 */
export function googleOpen(open: boolean, search: ShopSearch | null, text: string): boolean {
  if (!open) return true
  if (search === null || search.text !== text) return false
  return search.response.ok ? search.response.shops.length === 0 : search.response.reason === 'consent_required'
}

/** 今の字への Google の答え。 */
export type GoogleAnswer<G> = 'waiting' | 'failed' | readonly G[]

/** 出している候補。Google の物は、取った時の字と一緒に持つ。 */
export type Shown<G> =
  | { readonly kind: 'shops'; readonly shops: readonly ShopCandidate[] }
  | { readonly kind: 'google'; readonly text: string; readonly items: readonly G[] }

/** 片方がもう片方の頭と一致する(続きを書いた・後ろを消した)。 */
function continues(before: string, now: string): boolean {
  const a = cleanTyped(before)
  const b = cleanTyped(now)
  return a.startsWith(b) || b.startsWith(a)
}

/**
 * 次に出す候補。答えを待つ間は前の物を残す(消すと「のまま書き足す」が 1 行目へ動き、押し間違える)。
 * Google の物は続きの時だけ残す(別の字になった後に押すと、前の店の番号に今の字の名前が付く)。
 */
export function nextShown<G>(
  before: Shown<G> | null,
  {
    open,
    search,
    text,
    composing,
    google,
  }: {
    open: boolean
    search: ShopSearch | null
    text: string
    composing: boolean
    google: GoogleAnswer<G>
  },
): Shown<G> | null {
  if (text === '') return null
  const kept = before?.kind === 'google' && continues(before.text, text) ? before : null
  if (open) {
    if (search === null || search.text !== text) return before?.kind === 'shops' ? before : kept
    if (search.response.ok && search.response.shops.length > 0) {
      const { shops } = search.response
      return before?.kind === 'shops' && before.shops === shops ? before : { kind: 'shops', shops }
    }
  }
  if (!googleOpen(open, search, text)) return null
  if (!composing && !meetsSearchMinLength(text)) return null
  if (google === 'waiting') return kept
  if (google === 'failed' || google.length === 0) return null
  return before?.kind === 'google' && before.items === google && before.text === text
    ? before
    : { kind: 'google', text, items: google }
}

/** 書いた字の、店の名前と場所。今の字への返事が無い時は、全部を店の名前とする。 */
export function typedOf(search: ShopSearch | null, text: string): MemoTyped {
  return search !== null && search.text === text && search.response.ok ? search.response.typed : typedFromText(text)
}

// ── 入力 ──

/** 変換を決める・やめるためのキーか(Safari は、変換を決めた Enter を `isComposing` が偽・229 で送る)。 */
export function isImeKey(event: { readonly isComposing: boolean; readonly keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229
}

/** 店の名前の字数(コードポイント)で止める。 */
export function limitName(text: string): string {
  return Array.from(text).slice(0, SHOP_NAME_MAX_LENGTH).join('')
}

// ── 保存の前の詳細 ──

/** 送らずに溜める editor。まだ行が無いので、メモと出典は初めから書ける。 */
export function createDraftEditor({ shopName, genre, area, status }: MemoDraft): MemoShopEditor {
  const editor = createMemoShopEditor({ row: { shopName, genre, area, status } })
  editor.load({ memo: '', sourceText: '' })
  return editor
}

/** 保存に渡す書き直し。状態は下書きの側に入れるので外す。名前は空にできない(空の時は項目ごと無い)。 */
export function draftEdits(changes: MemoShopPatch): MemoDraftEdits {
  const { shopName, ...rest } = changes
  delete rest.status
  return typeof shopName === 'string' ? { ...rest, shopName } : rest
}

/** 改定への同意が要る項目(店の名前・ジャンル・場所)を書き直したか。空にした物(null)も入る。 */
export function editsShopFields({ shopName, genre, area }: MemoDraftEdits): boolean {
  return shopName !== undefined || genre !== undefined || area !== undefined
}

// ── 保存 ──

export type SaveOutcome = 'saved' | 'kept' | 'login' | 'consent' | 'failed'

/** 保存の返事の扱い。`written` はメモか出典を書いたか(前から在る店だと、書いた字がどこにも入っていないので閉じない)。 */
export function saveOutcome(result: SaveMemoShopResult, written: boolean): SaveOutcome {
  if (result.ok) return 'saved'
  switch (result.reason) {
    case 'already_saved':
      return written ? 'kept' : 'saved'
    case 'unauthenticated':
      return 'login'
    case 'consent_required':
      return 'consent'
    default:
      return 'failed'
  }
}
