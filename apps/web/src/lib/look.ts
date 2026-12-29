import { THEME_COLOR } from '../app/theme-color'

/**
 * 外観の選び(端末と同じ・明るい・暗い)。この端末の `localStorage` にだけ残し、ログアウトでも消さない。
 *
 * 色は全部、CSS の `@media (prefers-color-scheme: …)` で決めてある。選びが在る時は、その条件を CSSOM で `all` / `not all` に書き換え、
 * 「端末と同じ」に戻す時に元へ戻す。CSS の側に選びの分の決まりを二重に書かずに済み、選んでいない人の CSS には何もしない。
 * React の hook(`useLook`)は `app/map/use-color-scheme.ts` に置く(ここは Server Component の layout も読むので、hook を入れない)。
 * 初めの色がちらつかないよう、`(app)` の layout が `LOOK_SCRIPT` を body の頭で走らせる(LP と規約の頁には置かないので、端末の色のまま)。
 */
export type MemoLook = 'system' | 'light' | 'dark'

const KEY = 'harema:look'
/** script が window に置く名前。 */
const GLOBAL = '__haremaLook'

type LookHandle = { value: MemoLook; set: (look: MemoLook) => void }

declare global {
  interface Window {
    [GLOBAL]?: LookHandle
  }
}

/**
 * `<head>` で同期に走らせる script(固定の文字だけ)。選びが在る時だけ、地の色(`--bg`)を先にその外観の物にする。
 * CSS が届いてから body の頭の `LOOK_SCRIPT` が走るまでに、body の地だけが端末の色で 1 度描かれることがあるため。CSS を書き換えた `LOOK_SCRIPT` が外す。
 * `<html>` の `background-color` に書いても、`<body>` が自分の地の色(`var(--bg)`)で上から塗るので効かない。
 */
export const LOOK_HEAD_SCRIPT = `(function(){
var v;try{v=window.localStorage.getItem('${KEY}')}catch(_){}
var c=v==='light'?'${THEME_COLOR.light}':v==='dark'?'${THEME_COLOR.dark}':'';
if(c)document.documentElement.style.setProperty('--bg',c)})();`

/**
 * body の頭で同期に走らせる script(固定の文字だけ。利用者の値は入れない)。
 * - `localStorage` が読めない・知らない値の時は「端末と同じ」。
 * - 書き換えるのは、条件が `(prefers-color-scheme: light)` か `(prefers-color-scheme: dark)` だけの物。ほかの条件と組んだ物は無い(テストが照らす)。
 * - 頁を移った時に後から届く CSS は `load` で、Next.js が作り直す `theme-color` の meta は head の子の変化で当て直す。
 */
export const LOOK_SCRIPT = `(function(){
var d=document,w=window,K='${KEY}',P=/^\\(prefers-color-scheme:\\s*(light|dark)\\)$/;
var seen=new Set(),rules=[],metas=[];
function known(v){return v==='light'||v==='dark'?v:'system'}
function read(){try{return known(w.localStorage.getItem(K))}catch(_){return 'system'}}
var s=w.${GLOBAL}={value:read(),set:function(v){
s.value=known(v);
try{if(s.value==='system')w.localStorage.removeItem(K);else w.localStorage.setItem(K,s.value)}catch(_){}
apply()}};
function walk(list){for(var i=0;i<list.length;i++){var r=list[i];
if(r.media&&!seen.has(r)){seen.add(r);var m=P.exec(r.media.mediaText);if(m)rules.push({media:r.media,scheme:m[1],text:r.media.mediaText})}
if(r.cssRules)walk(r.cssRules)}}
function scan(){
for(var i=0;i<d.styleSheets.length;i++){try{walk(d.styleSheets[i].cssRules)}catch(_){}}
var list=d.querySelectorAll('meta[name="theme-color"]');
for(var j=0;j<list.length;j++){var e=list[j],m=P.exec(e.getAttribute('media')||'');if(m&&!seen.has(e)){seen.add(e);metas.push({meta:e,scheme:m[1],text:m[0]})}}}
function want(x){return s.value==='system'?x.text:x.scheme===s.value?'all':'not all'}
function apply(){
if(s.value!=='system')scan();
rules.forEach(function(x){var t=want(x);if(x.media.mediaText!==t)x.media.mediaText=t});
metas.forEach(function(x){var t=want(x);if(x.meta.getAttribute('media')!==t)x.meta.setAttribute('media',t)});
d.documentElement.style.removeProperty('--bg');
d.documentElement.style.colorScheme=s.value==='system'?'':s.value}
function again(){if(s.value!=='system')apply()}
d.addEventListener('load',function(e){var t=e.target;if(t&&(t.nodeName==='LINK'||t.nodeName==='STYLE'))again()},true);
new MutationObserver(again).observe(d.head,{childList:true});
again()})();`

const listeners = new Set<() => void>()

/** 選びの変化を受ける(`useSyncExternalStore` の購読の形)。 */
export function subscribeLook(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

/** 今の選び。script の無い頁では「端末と同じ」。 */
export function currentLook(): MemoLook {
  return window[GLOBAL]?.value ?? 'system'
}

/** 選び直す。色はすぐ替わり、この端末に残る。 */
export function setLook(look: MemoLook): void {
  window[GLOBAL]?.set(look)
  for (const listener of listeners) listener()
}
