import { BIZ_UDMincho } from 'next/font/google'
import localFont from 'next/font/local'

/**
 * メモの画面の書体(harema#454)。和文は BIZ UD明朝、欧文と数字は EB Garamond を 108% に拡大して混ぜる。どちらも標準の太さだけ。
 * EB Garamond は拡大(`size-adjust`)を付けるために自前で置く(ラテンの字だけ・SIL Open Font License 1.1 の全文は `fonts/OFL.txt`)。
 * 字体の変数は `/memo` と LP(`/`・`/en`)だけに付け、ほかの頁には読ませない。
 */
const mincho = BIZ_UDMincho({
  weight: '400',
  variable: '--font-memo-mincho',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
})

const garamond = localFont({
  src: './fonts/eb-garamond-latin.woff2',
  weight: '400',
  style: 'normal',
  variable: '--font-memo-garamond',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [{ prop: 'size-adjust', value: '108%' }],
})

export const memoFontClass = `${mincho.variable} ${garamond.variable}`
