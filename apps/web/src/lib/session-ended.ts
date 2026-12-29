import { markSessionNotice } from './session-notice'

/** ほかのタブへの合図の鍵(`restore-reload.ts` が聞く)。 */
export const SESSION_CHANGED_KEY = 'harema:session-changed'

/**
 * ログアウト・退会・ログインで本人が替わった事を、ほかのタブに知らせる(前の人の画面を出したままにしない)。受けたタブは、中身を隠して読み直す。
 * 置くのは時刻だけで、すぐ消す。`BroadcastChannel` は、開いている頁がブラウザの控えに入らなくなるので使わない。
 * `leaveToLogin()` からは呼ばない(読み直したタブのガードも `leaveToLogin()` で移るので、タブどうしの読み直しが続く)。
 */
export function tellOtherTabs(): void {
  try {
    window.localStorage.setItem(SESSION_CHANGED_KEY, String(Date.now()))
    window.localStorage.removeItem(SESSION_CHANGED_KEY)
  } catch {
    // 保存が使えない環境。ほかのタブは、次の操作か読み直しで判じ直す。
  }
}

/**
 * ログインが切れていると分かった時(操作の答えと、頁のガードの `SessionEndedRedirect`)に、「ログアウトされました。」の合図を置いて `/login` へ移る。
 * 頁ごと移る。頁の中の移動(`router.replace`)だと、このタブに残った画面がブラウザの「戻る」で出る(harema#484)。
 * `/login` が届くまでは今の文書が生きているので、その間の「戻る」で前の画面を見せない(`<body>` を隠す。`<html>` でないのは、地の色を残すため)。
 * 戻ると移動が取り消されるので、`popstate` でもう 1 度移る。別の頁へ離れた後、ブラウザの控え(bfcache)からこの文書のまま戻った時も移る(白い画面のまま残さない)。
 * 控えから戻った時は、`(app)` の頁では `restore-reload.ts` の読み直しも走る。どちらが勝っても `/login` に着く(読み直した頁のガードが移す)。
 * 聞き手は外さない(部品が外れた後の「戻る」でも働く。文書が替わると一緒に消える)。2 回呼ぶと同じ所へもう 1 度移るだけ。行き先は固定の文字列だけ(入力から作らない)。
 */
export function leaveToLogin(): void {
  markSessionNotice()
  leaveTo('/login')
}

/** ログアウト・退会が済んだ後に、トップページへ移る。ほかのタブにも知らせる。移り方は上と同じ(届くまでの「戻る」で、済んだ人の画面を残さない)。 */
export function leaveToTop(): void {
  tellOtherTabs()
  leaveTo('/')
}

function leaveTo(path: '/login' | '/'): void {
  const move = () => window.location.replace(path)
  document.body.style.display = 'none'
  window.addEventListener('popstate', move)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) move()
  })
  move()
}
