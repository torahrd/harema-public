import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/auth/proxy-session'
import { clientEnv, isDevBuild } from '@/env/client'
import { buildContentSecurityPolicy, loopbackHttpOrigin } from '@/lib/security/headers'

export async function proxy(request: NextRequest) {
  // 要求ごとの CSP の nonce(Next.js の文書「Content Security Policy」の形)。要求のヘッダーに載せると、描画が
  // nonce を自分の script に付け、RootShell・SiteAnalytics が `x-nonce` から読む。外から来た同名のヘッダーは毎回上書きする。
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: isDevBuild,
    firebaseAuthDomain: clientEnv.firebaseAuthDomain,
    firebaseAuthEmulatorOrigin: loopbackHttpOrigin(clientEnv.firebaseAuthEmulatorHost),
  })
  request.headers.set('x-nonce', nonce)
  request.headers.set('Content-Security-Policy', csp)
  const response = await updateSession(request)
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  matcher: [
    /*
     * 静的アセット以外のすべてのリクエストでセッション(ID トークン)を更新する。除外するもの:
     * - _next/static(静的ファイル)
     * - _next/image(画像最適化)
     * - favicon.ico
     * - auth/session(ログインの受付。自前で cookie を張るため proxy の更新と競合させない)
     * - api/mobile/(mobile の受け口。Bearer だけで認証し、cookie を読まない・書かない。spec §11.1-10)
     * - 画像ファイルの拡張子
     */
    '/((?!_next/static|_next/image|favicon.ico|auth/session|api/mobile/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
