/**
 * 応答のセキュリティヘッダー(security-headers の単位・harema#152)。値の正本はここ 1 か所で、
 * `next.config.ts` の `headers()`・`proxy.ts`・単体テスト(`test/security-headers.test.mjs`)が同じ物を読む。
 *
 * 置き方の約束: 相対 import だけ・env を読まない・`server-only` を付けない(`next.config.ts` と node の検査から
 * 直接読むため。lp-only.ts と同じ)。値は呼ぶ側が渡す。
 *
 * CSP の出どころを足す時: 下の `CSP_SOURCES` の該当 directive に 1 行足し、`test/security-headers.test.mjs` の
 * 期待を同じ変更で直す。`script-src` に `'unsafe-eval'` を本番へ入れない(開発の `isDev` だけ)。
 * `'wasm-unsafe-eval'` は本番にも入れる(下の `buildContentSecurityPolicy` の script-src の行の注)。
 */

/** 全ての応答に付ける固定のヘッダー(`next.config.ts` の `headers()` が使う)。 */
export const FIXED_SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  // 下位の名前(`x.harema.app` など)から session の cookie を投げ込まれる道を塞ぐ(includeSubDomains)。
  // Vercel の既定は `max-age=63072000;` だけなので、同じ値で上書きして 1 本にする。preload は付けない(取り消しに時間がかかる)。
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // 今のブラウザの既定と同じ値。Maps のブラウザ用の鍵はリファラで制限しているので、絞ると地図が止まりうる。
  // 全ての道でこの値 1 つにし、道ごとの上書きを置かない(共有リンクの Maps Embed も同じ)。
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'accelerometer=(), camera=(), geolocation=(self), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  },
]

/**
 * proxy を通らない道(proxy の matcher が外す道)のうち HTML を返しうる所に付ける固定の CSP。
 * proxy を通る道は nonce つきの CSP が付くので、この値とは重ならない(応答に CSP が 2 つ付くと頁が壊れる)。
 */
export const FIXED_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

/**
 * `FIXED_CSP` を付ける道(`next.config.ts` の `headers()` の source)。proxy.ts の matcher の除外と同じ範囲のうち、
 * 応答が HTML になりうる所。`_next/image` で始まる道は、画像を返す時は Next.js が自分で CSP を付け、それ以外は
 * Content-Type の無い 400・404 の決まった文を返す(HTML でない・実測)ので足さない。
 * matcher の除外(否定の先読み)は前方一致なので、`/auth/session/x`・`/auth/sessionx`・`/favicon.icox`・
 * `/_next/staticx` のような続きのある道(無い頁の 404)も proxy を通らない。source も `:rest(.*)` で前方一致にそろえる
 * (完全一致の道も含む)。形は Next.js 同梱の path-to-regexp で確かめた物(`:path*` は `/` の続きしか取らない)。
 * matcher の正規表現の細部も source に写す: (1) `favicon.ico` の `.` は任意の 1 字に当たるので、`/faviconXico`・
 * `/favicon-ico` も proxy を通らない。source は `favicon.ico.*` で同じ `.` の読みにする。(2) 画像の除外 `.*\.(?:…)$` は
 * 拡張子の前が空でも当たるので、`/.png`・`/x/.png` も proxy を通らない。source は `:rest(.*\.(?:…))` で、`.png` の前が
 * 空の道(`/:path*.(…)` は当たらない)も拾う。
 */
export const FIXED_CSP_SOURCES: readonly string[] = [
  '/:rest(.*\\.(?:svg|png|jpg|jpeg|gif|webp))',
  '/:rest(favicon.ico.*)',
  '/auth/session:rest(.*)',
  '/api/mobile/:path*',
  // 無い `_next/static...` の 404 は HTML で返る(実測)ので足す。実在の js・css に付いても、文書でないので働きは変わらない。
  '/_next/static:rest(.*)',
]

export type CspOptions = {
  /** 要求ごとの nonce(base64)。 */
  nonce: string
  /** `next dev` の時だけ true。`script-src` に `'unsafe-eval'` を足す(Next.js の文書)。 */
  isDev: boolean
  /** `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` の値。ログインの受け口の iframe の出どころ(`https://<値>`)。 */
  firebaseAuthDomain: string
  /** local の検査だけ。`loopbackHttpOrigin()` を通した発行の口の origin。 */
  firebaseAuthEmulatorOrigin?: string | undefined
}

const GOOGLE_APIS = 'https://*.googleapis.com'
const GOOGLE_STATIC = 'https://*.gstatic.com'
const GOOGLE_COM = 'https://*.google.com'
const GOOGLE_USER_CONTENT = 'https://*.googleusercontent.com'
const GTM = 'https://www.googletagmanager.com'
const GA = 'https://*.google-analytics.com'

/**
 * 固定の出どころ(directive ごと)。nonce・開発・Firebase の値で変わる物は `buildContentSecurityPolicy` が足す。
 * 根拠: Maps は Google の文書「Content Security Policy Guide」の strict CSP の見本、GA4 は「Use Tag Manager with a
 * Content Security Policy」の表。Firebase Auth の出どころは SDK の動きから読んだ物(公式の CSP の文書は無い)で、
 * gapi の script(`https://apis.google.com/js/api.js`)は `'strict-dynamic'` が通し、認証の通信は `*.googleapis.com` が通す。
 */
const CSP_SOURCES = {
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'img-src': ["'self'", 'data:', 'blob:', GOOGLE_APIS, GOOGLE_STATIC, GOOGLE_COM, GOOGLE_USER_CONTENT, GTM, GA],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  // 共有リンクの見る画面(`/s/[token]`)の Maps Embed の iframe(`https://www.google.com/maps/embed/v1/place`)。
  // ログインの受け口の iframe(authDomain)と local の発行の口は、下の `buildContentSecurityPolicy` が足す。
  'frame-src': ['https://www.google.com'],
  'connect-src': ["'self'", 'data:', 'blob:', GOOGLE_APIS, GOOGLE_STATIC, GOOGLE_COM, GTM, GA],
  'worker-src': ['blob:'],
  'manifest-src': ["'self'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
  'object-src': ["'none'"],
} as const satisfies Record<string, readonly string[]>

/** Firebase の authDomain として CSP の語に埋めてよい形(host と任意の port だけ)。`;` や空白で directive を壊させない。 */
const AUTH_DOMAIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]{1,5})?$/

/**
 * local の発行の口(`NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`)を、loopback の http の origin にする。
 * browser.ts と同じく、loopback の http 以外・読めない値は使わない(undefined)。
 */
export function loopbackHttpOrigin(value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost'
  return url.protocol === 'http:' && loopback ? url.origin : undefined
}

/** proxy が要求ごとに付ける CSP(nonce つき)。 */
export function buildContentSecurityPolicy(opts: CspOptions): string {
  const emulator = opts.firebaseAuthEmulatorOrigin
  const authFrame = AUTH_DOMAIN_RE.test(opts.firebaseAuthDomain) ? [`https://${opts.firebaseAuthDomain}`] : []
  const directives: Array<[string, readonly string[]]> = [
    ['default-src', ["'none'"]],
    // `'wasm-unsafe-eval'`: Google の地図の部品(ベクターの描画)が WebAssembly を組み立てる。2026-12-10 の公開の後、本番の web の
    // 地図から地名・駅・施設の印の字が全部消え、この組み立ての止まりを原因と見て足した。許すのは WebAssembly の組み立てだけで、JS の eval・new Function は
    // 止めたまま。MDN HTTP Observatory は `'unsafe-eval'` だけを減点し、この語は数えない(採点の原文 csp.js)。
    [
      'script-src',
      ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'", "'wasm-unsafe-eval'", ...(opts.isDev ? ["'unsafe-eval'"] : [])],
    ],
    ['style-src', CSP_SOURCES['style-src']],
    ['img-src', CSP_SOURCES['img-src']],
    ['font-src', CSP_SOURCES['font-src']],
    ['connect-src', [...CSP_SOURCES['connect-src'], ...(emulator ? [emulator] : [])]],
    // Maps Embed の iframe(固定)と、受け口の iframe(`https://<authDomain>/__/auth/iframe`)。popup の窓そのものは CSP の対象でない。
    ['frame-src', [...CSP_SOURCES['frame-src'], ...authFrame, ...(emulator ? [emulator] : [])]],
    ['worker-src', CSP_SOURCES['worker-src']],
    ['manifest-src', CSP_SOURCES['manifest-src']],
    ['base-uri', CSP_SOURCES['base-uri']],
    ['form-action', CSP_SOURCES['form-action']],
    ['frame-ancestors', CSP_SOURCES['frame-ancestors']],
    ['object-src', CSP_SOURCES['object-src']],
  ]
  return directives.map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ')
}
