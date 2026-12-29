/** メモの画面の字のうち、地図の物。ja と en は同じ形にする。ほかの字は `memo.list`・`memo.common` に在る。 */
export const mapJa = {
  walkOnly: '徒歩圏内だけ',
  /** 絞っていないのに 1 軒も無い時。 */
  empty: 'まだ店がありません。',
}

export const mapEn = {
  walkOnly: 'Walkable only',
  empty: 'No saved places yet.',
} satisfies typeof mapJa
