import Script from 'next/script'
import { analyticsEnv } from '@/env/analytics'
import { PUBLIC_ANALYTICS_PATHS } from '@/lib/site'
import { hasSessionCookie } from '@/lib/auth/session-presence'
import { requestNonce } from '@/lib/security/nonce'

/**
 * 公開ページ(LP・利用規約・プライバシーポリシー・更新情報・Coming soon)だけに置く Google アナリティクス 4 の部品
 * (所有者の決定 2026-11-03 12:13 JST)。ログインの後の画面の URL(店の識別子を含む `/places/...` など)を
 * Google へ送らない(プライバシーポリシー第 5 条 1 項)。そのための 2 段:
 * 1. 公開ページからログインへのリンクは、root layout が違うので文書ごと読み直す(タグの残った文書で
 *    ログイン後の画面へ進まない)。
 * 2. それでも同じ文書のままログイン後の画面へ移ったとき(ログイン画面から公開ページへ寄った後の戻る・
 *    router.replace など)のために、
 *    Google の公式の止め方 `window['ga-disable-<ID>']` を、公開ページの外では true にする。履歴の変化に
 *    Google の部品より先に反応するよう、見張りを置いてから gtag.js を読み込む。
 * 3. 同じ origin の前の頁の URL(地図の画面の `?list=<リストの id>`・共有のリンクの `/s/<値>` など)も Google へ送らない。
 *    `page_referrer` の既定は `document.referrer`(Referrer-Policy は同じ origin に URL の全体を渡す)なので、同じ origin の
 *    referrer のうち公開ページの一覧(PUBLIC_ANALYTICS_PATHS)の外の物は、origin だけ(末尾の `/` 付き)にして渡す。
 *    別の origin の referrer は今のまま(その origin 自身が決めた値で、こちらの URL ではない)。
 * `/login` へのリンクを押した回数は、`data-ga-event` の名前だけのイベント(`click_start_top`・`click_start_bottom`・
 * `click_start_header`・`click_login_header`)で送る(harema#452)。session の cookie がある要求では送らない(プライバシーポリシー第 12 条 2 項)。
 * `ga4-init` は文書につき 1 回しか動かないので、cookie が無い要求でだけ目印 `data-ga-clicks` を描き、押した時に有無を見る。
 * 限界: 開いたままの頁や、同じ文書のままの戻る・進むで出た頁は描き直さないので、別のタブでログインした後に押すと送られうる。
 * 測定 ID が無い build(local・Preview の既定)では何も出さない。
 * ID は env の検証で `G-` + 英大文字と数字に限っているので、下の文字列に埋めても式を壊さない。
 */
export async function SiteAnalytics() {
  const id = analyticsEnv.gaMeasurementId
  if (!id) return null
  const publicPaths = JSON.stringify(PUBLIC_ANALYTICS_PATHS)
  const signedIn = await hasSessionCookie()
  const init = `(function(){
var id='${id}',key='ga-disable-'+id,pub=${publicPaths};
function upd(){window[key]=pub.indexOf(location.pathname)<0;}
upd();
if(!window.__haremaGaGuard){window.__haremaGaGuard=1;
['pushState','replaceState'].forEach(function(m){var o=history[m];history[m]=function(){var r=o.apply(this,arguments);upd();return r;};});
addEventListener('popstate',upd);
document.addEventListener('click',function(e){var t=e.target,a=t&&t.closest?t.closest('a[data-ga-event]'):null;if(a&&!window[key]&&document.querySelector('[data-ga-clicks]'))gtag('event',a.getAttribute('data-ga-event'));},true);}
window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments);};
var ref='';try{var u=new URL(document.referrer);ref=(u.origin===location.origin&&pub.indexOf(u.pathname)<0)?u.origin+'/':document.referrer;}catch(e){}
gtag('js',new Date());gtag('config',id,{page_referrer:ref});
var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+id;document.head.appendChild(s);
})();`
  // CSP の nonce。gtag.js は、この nonce つきの script が足す(`'strict-dynamic'` が通す)。
  const nonce = await requestNonce()
  return (
    <>
      {signedIn ? null : <span hidden data-ga-clicks="" />}
      <Script id="ga4-init" strategy="afterInteractive" nonce={nonce}>
        {init}
      </Script>
    </>
  )
}
