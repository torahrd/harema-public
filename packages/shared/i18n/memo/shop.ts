/**
 * メモの画面の字のうち、店の画面の物。鍵は `memo.shop.*`。ja と en は同じ形にする。
 * 今の画面と同じ字は、今の鍵を使う: メモの名前 = `web.saveSheet.memoLabel`・出典の名前 = `web.saveSheet.sourceLabel`・状態 = `web.saveSheet.statusLabel`・
 * リスト = `web.lists.label`・「＋」= `web.lists.newList`・Google マップで開く = `web.placeDetail.mapsLabel`。
 */
export const shopJa = {
  back: '戻る',
  /** 欄の読み上げの名前と、空の時の見本の字。 */
  name: '店の名前',
  genre: 'ジャンル',
  area: '場所',
  memoPlaceholder: 'メモを書く',
  sourcePlaceholder: 'URL またはテキスト',
  /** 出典の URL を開く字。`{name}` は「Instagram」などのサイトの名前。 */
  sourceLink: '{name} で見る',
  /** 出典の URL を直す所の、読み上げの名前。 */
  sourceEdit: '出典を変更',
  hours: '営業時間・電話・website',
  share: 'シェア',
  /** 削除が通った後の知らせ。 */
  deleted: '削除しました。',
}

export const shopEn = {
  back: 'Back',
  name: 'Place name',
  genre: 'Genre',
  area: 'Area',
  memoPlaceholder: 'Add a note',
  sourcePlaceholder: 'URL or text',
  sourceLink: 'View on {name}',
  sourceEdit: 'Edit source',
  hours: 'Hours, phone, website',
  share: 'Share',
  deleted: 'Deleted.',
} satisfies typeof shopJa
