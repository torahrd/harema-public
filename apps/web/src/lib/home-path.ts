/**
 * アプリの中で移る先の道(harema#454)。どれも固定の文字列で、入力から作らない。import は持たない(node のテストが直接読む)。
 * `lib/auth/{core,browser-flow}.ts` は import を持てないので、`DEFAULT_NEXT_PATH` に同じ値を書く(同じことは test/home-path.test.mjs が見る)。
 */

/** 最初に開く画面(メモの一覧)。 */
export const HOME_PATH = '/memo'
/** 最初の画面の、地図の側。 */
export const HOME_MAP_PATH = '/memo?view=map'
/** 今までの地図の画面。共有から届いた店を保存する時だけ開く。 */
export const SHARE_MAP_PATH = '/map?share=1'

/** URL の `share` の値が、共有の地図の印か。 */
export function isShareMap(share: unknown): boolean {
  return share === '1'
}
