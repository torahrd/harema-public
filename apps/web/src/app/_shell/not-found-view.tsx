import Link from 'next/link'
import { NOT_FOUND_EYEBROW } from '@/app/error-copy'
import { JpText } from '@/app/_ui/jp-text'
import { memoFontClass } from '@/app/memo/fonts'
import '@/app/_shell/entry.css'

/** 画面に出す文言。(site) は日本語の辞書、(app) は表示言語の辞書から渡す。 */
export type NotFoundViewCopy = { heading: readonly string[]; lede: string; action: string }

/**
 * 404(spec §5「独立画面を設けないもの」の Next 標準 3 ファイルのうち 1 枚)。root に置くので、
 * `notFound()` の呼び出しと、どのルートにも一致しない URL の両方をここが受ける。
 *
 * 見た目は LP とメモの画面にそろえる(_shell/entry.css)。見出しの下に短い線と札、軸から文とボタン。
 *
 * Server Component なので、アクションは `<Link>`(= `<a>`)で書く。
 */

/** `homeHref`: 戻る先。英語の公開ページの 404 は `/en`、それ以外は `/`。 */
export default function NotFoundView({ copy, homeHref = '/' }: { copy: NotFoundViewCopy; homeHref?: string }) {
  return (
    <main className={`entry entry-lost ${memoFontClass}`}>
      <div className="e-body">
        <p className="e-tag"><i aria-hidden="true" />{NOT_FOUND_EYEBROW}</p>
        <h1>
          {copy.heading[0]}
          <br />
          {copy.heading[1]}
        </h1>
        <div className="e-act">
          <p className="e-ld"><JpText text={copy.lede} /></p>
          <Link className="e-cta" href={homeHref}>{copy.action}</Link>
        </div>
      </div>
    </main>
  )
}
