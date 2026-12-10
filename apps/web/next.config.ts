import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// build 時に env を検証する(判断2・WP-05)。client.ts は module scope で
// clientEnvSchema.safeParse を eager 実行し、必須の NEXT_PUBLIC_* が欠けていれば
// 実 env 変数名を添えて throw する。ここで副作用 import することで、その throw を
// `next build` に伝播させ、env 不備をデプロイ前に止める。
// server.ts は 'server-only' 境界のため config からは import しない(NEXT_PUBLIC_* のみ検証)。
import "./src/env/client";
// 上書きの env(FIREBASE_AUTH_ORIGIN_OVERRIDE・FIREBASE_X509_URL_OVERRIDE)が VERCEL のある環境に
// 入っていたら、build と起動(next start)を失敗させる。env-guard.ts は相対 import を持たず、
// server-only でもないので config から読める(env/server.ts も同じ関数で起動時に確かめる)。
import { assertNoOverridesOnVercel } from "./src/lib/auth/env-guard";
// LP を先に出す間だけ、LP の外を Coming soon へ送る(env HAREMA_LP_ONLY=1 の build だけ)。
import { lpOnlyRedirects } from "./src/lib/lp-only";
// 応答のセキュリティヘッダーの値(proxy.ts と単体テストも同じ物を読む)。
import { FIXED_CSP, FIXED_CSP_SOURCES, FIXED_SECURITY_HEADERS } from "./src/lib/security/headers";

assertNoOverridesOnVercel(process.env);

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // 応答の `x-powered-by: Next.js` を消す(使っている枠組みを知らせない)。
  poweredByHeader: false,
  async headers() {
    return [
      // 全ての応答に固定のヘッダー(HSTS を含む 5 つ)。
      { source: "/:path*", headers: [...FIXED_SECURITY_HEADERS] },
      // proxy の matcher が外す道(proxy.ts の matcher の除外と同じ範囲のうち HTML を返しうる所)には、nonce つきの CSP が
      // 付かないので固定の CSP を付ける。proxy を通る道とは重ならない(応答の CSP は 1 つ)。
      ...FIXED_CSP_SOURCES.map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: FIXED_CSP }],
      })),
    ];
  },
  async redirects() {
    return lpOnlyRedirects(process.env);
  },
};

export default withNextIntl(nextConfig);
