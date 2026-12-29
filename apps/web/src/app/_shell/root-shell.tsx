import type { Metadata, Viewport } from "next";
import {
  Cormorant_Garamond,
  Space_Grotesk,
  Noto_Serif_JP,
  Noto_Sans_JP,
  Noto_Sans,
  Source_Code_Pro,
} from "next/font/google";
import "../globals.css";
import { THEME_COLOR } from "../theme-color";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install-capture";
import { LOOK_HEAD_SCRIPT } from "@/lib/look";
import { ja } from "@harema/shared/i18n";
import { OG_IMAGE, SITE_ORIGIN } from "@/lib/site";
import { requestNonce } from "@/lib/security/nonce";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  style: ["normal", "italic"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const notoSerifJp = Noto_Serif_JP({
  variable: "--font-noto-serif-jp",
  display: "swap",
  preload: false,
});

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  display: "swap",
  preload: false,
});

// Cormorant・Noto Serif JP・Space Grotesk はアプリ本体では使わない。前の LP のために残した読み込みで、今の LP(_public/lp/home.css)は使わない(harema#459)。
// login-replace(作業 WUI の追補)の 5 面が使うデザインシステム Quiet Signal の字体
// (tokens.json type.families = Noto Sans / Noto Sans JP / Source Code Pro)。アプリ本体と 5 面と LP が使うので preload する。
const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  variable: "--font-source-code-pro",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "hareMa",
  // 所有者の決定 2026-11-14(harema#150・Q3 の A)で「日本語」を外した。(app) の layout は表示言語の文に替える。
  description: ja.web.site.description,
  // リンクを貼ったときのカード。ページごとの title・description は各ページの metadata が上書きする。
  openGraph: { type: "website", siteName: "hareMa", locale: "ja_JP", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", images: [OG_IMAGE] },
};

// ブラウザのツールバーの色。iOS 26 系はこれを読まないので、そちらは .edge-tint が受け持つ
// (globals.css)。Chrome / Android / iOS 18 以前にはこの 2 枚が効き続ける。
// width / initial-scale は Next.js 既定のままにする(ピンチズームを奪わない)。
export const rootViewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

/**
 * 2 つの root layout((site)・(app))が共有する殻。`lang` だけが違う。
 * `metadata` と `viewport` は layout ファイルからの export でしか効かないので、
 * 各 layout が `rootMetadata` / `rootViewport` を export し直す。
 */
export async function RootShell({
  lang,
  lookScript,
  children,
}: Readonly<{
  lang: string;
  /** 外観の選びを当てる script(lib/look.ts)。アプリの画面の layout だけが渡す(LP と規約の頁は端末の色のまま)。 */
  lookScript?: string;
  children: React.ReactNode;
}>) {
  // CSP の nonce(proxy.ts が要求のヘッダーに載せる)。読むので、この殻を使う全ての頁が要求ごとの描画になる。
  const nonce = await requestNonce();
  // 6 つの変数は全部残す。cormorant / notoSerifJp / spaceGrotesk は前の LP のために残した読み込みで、今の LP(_public/lp/home.css)は使わない(harema#459)。名前を書いた宣言は globals.css の .wordmark に残る。
  return (
    <html
      lang={lang}
      // 外観の script が、React の起動より前に <html> の style(color-scheme と、描き始めの地の色)を書く。渡さない頁では今のまま照らす。
      suppressHydrationWarning={lookScript !== undefined}
      className={`${cormorant.variable} ${spaceGrotesk.variable} ${notoSerifJp.variable} ${notoSansJp.variable} ${notoSans.variable} ${sourceCodePro.variable} h-full antialiased`}
    >
      {/* 描き始めの地の色だけを先に決める(lib/look.ts)。下の lookScript が外す。 */}
      {lookScript !== undefined && (
        <head>
          <script nonce={nonce} dangerouslySetInnerHTML={{ __html: LOOK_HEAD_SCRIPT }} />
        </head>
      )}
      <body className="min-h-full flex flex-col">
        {/* ホーム画面に追加する案内の事件の捕まえ(lib/install-capture.ts)。素の inline script で、Server Component が HTML にそのまま出すので、パーサが body の先頭で同期に実行する(Next の Script の beforeInteractive は Next の起動の直前まで遅れる)。CSP の nonce を付ける(付けないと strict CSP が止める)。 */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
        {/* 外観の選び。描く前に色を決めるので、同じく body の先頭で同期に走らせる。 */}
        {lookScript !== undefined && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: lookScript }} />}
        <div className="edge-tint edge-tint-top" />
        <div className="edge-tint edge-tint-bottom" />
        {children}
      </body>
    </html>
  );
}
