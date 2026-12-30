import type { Viewport } from 'next'

/**
 * ブラウザのツールバー色(所見 ②)。`<meta content>` は `var()` を解決しないので、
 * ここだけは spec §9 の背景 hex(Light = paper / Dark = ink)を直に持つ。
 * 読むのは `_shell/root-shell.tsx` の `rootViewport`(下の `LP_VIEWPORT` を出すページと、`/login`・`/onboarding`・`/coming-soon` は、自分の値で上書きする)—— iOS 26 系はこの meta を見ないので、
 * そちらの追従は `.edge-tint`(globals.css)が `--bg` で受け持つ。
 */
export const THEME_COLOR = {
  light: '#FFFFFF',
  dark: '#171918',
} as const

/** LP(`/`・`/en`)と、読み物の 8 ページ(/news・/licenses・/terms・/privacy と英語)のツールバー色。地の色(`_public/lp/home.css` の `--h-bg`)に合わせる。 */
export const LP_VIEWPORT: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
}
