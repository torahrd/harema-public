'use client'

import { useRouter } from 'next/navigation'
import { startTransition } from 'react'
import { ERROR_EYEBROW } from '@/app/error-copy'
import { JpText } from '@/app/_ui/jp-text'
import { memoFontClass } from '@/app/memo/fonts'
import '@/app/_shell/entry.css'

/** 画面に出す文言。(site) は日本語の辞書、(app) は表示言語の辞書から渡す。 */
export type ErrorViewCopy = { heading: readonly string[]; lede: string; action: string }

/**
 * 500(spec §5)。root layout の下で起きた例外 —— 例えば /map の Server Component が
 * 取得失敗を throw したもの —— をここが受ける。
 *
 * **エラーの内容(message / stack / digest)は画面に出さない**(spec §6.1 の確定「エラーの
 * 内容はクライアントへ出さず固定文言のみ」)。報告先のサービスを持たないので `console.error`
 * も置かない —— 出す先が無いログは、開発者ツールに例外を二重に流すだけになる。
 *
 * 造形は not-found-view.tsx と同じ(_shell/entry.css)。アクションは「再試行」1 つだけ(中身は下の retry)。
 */

export default function ErrorView({ reset, copy }: { reset: () => void; copy: ErrorViewCopy }) {
  const router = useRouter()

  /**
   * `reset()` は境界の状態を消して配下を再レンダするだけで、Server Component を取り直さない ——
   * 500 の原因はサーバ側の取得失敗なので、これだけでは同じ結果が返って 500 面のまま留まる
   * (WP-13 実測:押しても Places へのリクエストが 1 本も出なかった)。取り直しは
   * `router.refresh()` が担い、同じ transition に入れて画面の差し替えを 1 回にまとめる。
   * Next 16 が内部で持つ retry(`startTransition(() => { refresh(); reset() })`)と同じ手順を、
   * 公開 API だけで組む —— boundary が渡す `unstable_retry` は名前のとおり不安定で、改名されれば
   * `onClick` が undefined になり、いま直しているのと同じ「押しても何も起きない」に無言で戻る。
   */
  const retry = () => {
    startTransition(() => {
      router.refresh()
      reset()
    })
  }

  return (
    <main className={`entry entry-lost ${memoFontClass}`}>
      <div className="e-body">
        <p className="e-tag"><i aria-hidden="true" />{ERROR_EYEBROW}</p>
        <h1>
          {copy.heading[0]}
          <br />
          {copy.heading[1]}
        </h1>
        <div className="e-act">
          <p className="e-ld"><JpText text={copy.lede} /></p>
          <button type="button" className="e-cta" onClick={retry}>{copy.action}</button>
        </div>
      </div>
    </main>
  )
}
