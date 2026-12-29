import { SESSION_CHANGED_KEY } from './session-ended'

/**
 * ブラウザが文書ごと残した控え(bfcache)から戻った時と、ほかのタブで本人が替わった時(`tellOtherTabs()` の合図)に、中身を見せずに頁を読み直す(harema#484・仕様 §6.1)。
 * 読み直すと、サーバがログインを判じ直す。応答の `no-store` だけでは、Chrome の控えは止まらない。
 * `(app)` の layout が body の頭に置く(LP・規約・更新情報の頁は人の物を持たないので置かない)。
 *
 * - effect で付けない: 文書は、React の起動より前でも控えに入る。body の inline script なら、画面の中身より先に聞き手が付く。
 * - 隠すのは `<body>`: `<html>` を隠すと地の色も消える。`visibility` は、`visible` を指す子だけが見えるので使わない。
 *   `<body>` の style に書かず `<style>` を足す: 控えから戻った後に React が起動して食い違うと、`<body>` の属性は消される。
 * - `popstate` も聞く: 読み直しが届く前に同じ文書の中で「戻る」と、読み直しが取り消されて白いまま残る。
 *   読み直す時にだけ付けるので、ふだんの「戻る」には何も足さない。
 */
export const RESTORE_SCRIPT = `(function(){
var w=window;
function again(){w.location.reload()}
function leave(){
var s=document.createElement('style');
s.textContent='body{display:none!important}';
document.head.appendChild(s);
w.addEventListener('popstate',again);
again()}
w.addEventListener('pageshow',function(e){if(e.persisted)leave()});
w.addEventListener('storage',function(e){if(e.key===${JSON.stringify(SESSION_CHANGED_KEY)}&&e.newValue)leave()});
})();`
