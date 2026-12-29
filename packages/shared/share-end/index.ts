/**
 * 共有から開いた地図の終わり(web の `/map?share=1` と、iPhone の地図の検索の要求で同じ決まり。harema#454)。純粋。
 *
 * 最後に閉じた物。`place` = 場所の候補を選んで検索が閉じた(その場所の地図を見せている)・
 * `empty` = 開いた時に、届いた物が無かった(web だけ。空の共有・読み直し)。
 */
export type ShareClosed = 'search' | 'place' | 'sheet' | 'empty'

/**
 * 共有の地図を終えて、最初の画面へ移るか。検索か保存のシートを閉じた(か、届いた物が無かった)後で、上に何も出ていない時。
 * 場所の候補を選んだ後は、地図から店を選ぶので残る。通信が無い間も、移った先が開けないので残る。
 */
export function shareEnds(state: {
  readonly share: boolean
  readonly closed: ShareClosed | null
  readonly searchOpen: boolean
  readonly sheetOpen: boolean
  readonly toastOpen: boolean
  /** メニューと、窓(改定のお知らせ・ホーム画面の案内・メニューから開いた物)。閉じてから移る。 */
  readonly overlayOpen: boolean
  readonly offline: boolean
}): boolean {
  if (!state.share || state.closed === null || state.closed === 'place') return false
  return !state.searchOpen && !state.sheetOpen && !state.toastOpen && !state.overlayOpen && !state.offline
}
