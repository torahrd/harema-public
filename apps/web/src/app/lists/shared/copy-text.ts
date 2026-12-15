/**
 * 文字をクリップボードへ入れる(ブラウザの Clipboard API)。入ったら true。使えない・拒まれた時は false(投げない)。
 * 一時リストのリンクの「リンクをコピーする」が使う。
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
