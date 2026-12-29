/**
 * メモの一覧(最初に開く画面)の文。鍵は `memo.list.*`。web と iPhone が同じ物を引く。
 * 文は見本(harema#454・mock14)のまま。`{genre}`・`{count}` の差し込みは next-intl と、iOS の `i18n/format.ts` の `fill` が同じ書き方で読む。
 * ここに置かない物: 状態の名前(行きたい・また行きたい・もういい)= `savedPlaceStatus.*`・Google から取れない時 = `web.savedList.detailsUnavailable`・
 * 位置情報の帯 = `web.map.locationBanner`・タブと「すべて」「決定」「店を追加」・徒歩の字・下の帯の字 = `memo.common`。
 */
export const listJa = {
  /** 見出しの右端の「＋」「－」の読み上げの名前。 */
  controlsShow: '絞り込みと並べ替えを出す',
  controlsHide: '絞り込みと並べ替えを隠す',
  genre: 'ジャンル',
  /** 2 つ以上選んだ時の見出し。1 つの時は、そのジャンルの名前を出す。 */
  genreCount: 'ジャンル {count}',
  /** 選んだジャンルの右の「×」の読み上げの名前。 */
  genreClear: '外す',
  /** 行のジャンルを押す所の読み上げの名前。 */
  genreOnly: '{genre}だけにする',
  /** 鍵は `@harema/shared/memo` の `MemoSort` と同じ。 */
  sort: {
    newest: '新しい順',
    oldest: '古い順',
    near: '近い順',
    area: '場所ごと',
    genre: 'ジャンルごと',
  },
  /** 絞って 0 件の時。 */
  noMatch: '当てはまる店がありません。',
  showAll: 'すべて見る',
}

export const listEn = {
  controlsShow: 'Show filter and sort',
  controlsHide: 'Hide filter and sort',
  genre: 'Genre',
  genreCount: 'Genres {count}',
  genreClear: 'Clear',
  genreOnly: 'Show only {genre}',
  sort: {
    newest: 'Newest',
    oldest: 'Oldest',
    near: 'Nearest',
    area: 'By area',
    genre: 'By genre',
  },
  noMatch: 'No matching places.',
  showAll: 'Show all',
} satisfies typeof listJa
