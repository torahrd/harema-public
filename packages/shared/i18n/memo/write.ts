/**
 * メモの書く所(書く行・候補・保存の前の詳細の「保存する」)の文。鍵は `memo.write.*`。
 * 文は見本(harema#454・mock14)のまま。`{name}` は店の名前(差し込みは next-intl と、iOS の `i18n/format.ts` の `fill` が同じ書き方で読む)。
 * 失敗の文はここに置かない(保存 = `web.common.errorTryLater`・候補 = 地図の検索の失敗の文)。
 */
export const writeJa = {
  /** 書くのをやめて、押す前の表示へ戻る。 */
  back: '戻る',
  /** 入力の見本の字と、読み上げの名前。 */
  nameLabel: '店の名前',
  /** リストの札の並びの読み上げの名前。 */
  listsLabel: 'リスト',
  detail: '詳細',
  /** 「詳細」の読み上げの名前(どの店の詳細かが分かるように)。 */
  detailLabel: '{name}の詳細を書いて保存',
  rawDetailLabel: '詳細を書いて保存',
  /** 候補を選ばずに残す行。2 つの塊のまま並べ、塊の途中では折らない。 */
  rawQuote: '「{name}」',
  rawAdd: 'のまま書き足す',
  /** 保存の前の詳細の右下。 */
  save: '保存する',
}

export const writeEn = {
  back: 'Back',
  nameLabel: 'Name of the place',
  listsLabel: 'Lists',
  detail: 'Details',
  detailLabel: 'Add details for {name} and save',
  rawDetailLabel: 'Add details and save',
  rawQuote: '“{name}”',
  rawAdd: 'Add as written',
  save: 'Save',
} satisfies typeof writeJa
