import { sortMemoLists } from '@harema/shared/memo'

/** 店の画面の純粋な計算(字数・改行・Enter・リストの並び・シェアの中身)。 */

export type TextEdit = {
  readonly text: string
  /** 欄に戻す時の、カーソルの位置(UTF-16 の数え方)。 */
  readonly caret: number
}

/**
 * 字数の上限(コードポイント)で止める。越えた分は、いま入れた字の終わりから落とす(`maxLength` と同じ。
 * 途中に書き足した時に、前から在る末尾の字を消さない)。`caret` は入れた後のカーソルの位置。
 */
export function limitEdit(before: string, after: string, caret: number, max: number): TextEdit {
  const next = [...after]
  const over = next.length - max
  if (over <= 0) return { text: after, caret }
  const previous = [...before]
  const caretAt = [...after.slice(0, caret)].length
  // カーソルより後ろの、前と同じ字は残す。入れた字は、その手前まで。
  let kept = 0
  while (
    kept < next.length - caretAt &&
    kept < previous.length &&
    next[next.length - 1 - kept] === previous[previous.length - 1 - kept]
  ) {
    kept += 1
  }
  const end = next.length - kept
  const head = next.slice(0, Math.max(0, end - over))
  // 前から上限を越えていた時(ふだんは無い)も、必ず上限までにする。
  const text = [...head, ...next.slice(end)].slice(0, max).join('')
  return { text, caret: Math.min(head.join('').length, text.length) }
}

/** 改行を除く(1 行の欄と同じ。店の名前は折り返すために複数行の欄を使っている)。 */
export function dropLineBreaks(text: string, caret: number): TextEdit {
  const strip = (value: string) => value.replace(/[\r\n\u2028\u2029]/g, '')
  return { text: strip(text), caret: strip(text.slice(0, caret)).length }
}

/** 欄を離れる Enter か。変換を確定する Enter では離れない(Safari は確定の Enter を、変換の後に keyCode 229 で送る)。 */
export function isLeaveEnter(event: { key: string; keyCode: number; isComposing: boolean }): boolean {
  return event.key === 'Enter' && !event.isComposing && event.keyCode !== 229
}

/** リストの行の並び。入っているリストが左、入っていないリストが右。どちらも作った順。 */
export function orderShopLists<T extends { id: string; created_at: string }>(
  lists: readonly T[],
  listIds: readonly string[],
): { list: T; selected: boolean }[] {
  const sorted = sortMemoLists(lists).map((list) => ({ list, selected: listIds.includes(list.id) }))
  return [...sorted.filter((item) => item.selected), ...sorted.filter((item) => !item.selected)]
}

/** シェアで渡す物。店の名前と Google マップの URL だけ(メモ・出典・状態は渡さない)。 */
export function shareContent(shop: { name: string; url: string }): { text: string; url: string } {
  return { text: shop.name, url: shop.url }
}
