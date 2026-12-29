import { NextResponse } from 'next/server'
import { clientEnv } from '@/env/client'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { readBoundedText } from '@/lib/mobile-api/request-core'
import { runShopSearchPost, SHOP_SEARCH_BODY_MAX_BYTES } from '@/lib/shops/search-core'
import { createShopSearchDeps } from '@/lib/shops/search-deps'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * 店のデータから候補を探す web の口(cookie のログイン。本文は `{ query }` だけ)。
 * 順は純粋な `runShopSearchPost` が持つ: Origin → JSON → `getVerifiedUser()` → 本文 → 同意 → 検索。
 * Server Action にしない理由: Action は 1 つずつ順に流れ、字を打つたびの要求を止められない。
 * 全ての応答に `Cache-Control: no-store`。書いた字を URL・ログ・DB に残さない。
 */
export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  const result = await runShopSearchPost(
    {
      origin: request.headers.get('origin'),
      contentType: request.headers.get('content-type'),
      readBody: () => readBoundedText(request.body, SHOP_SEARCH_BODY_MAX_BYTES),
    },
    {
      appUrl: clientEnv.appUrl,
      isSignedIn: async () => (await getVerifiedUser()) !== null,
      makeDeps: async () => createShopSearchDeps(await createUserSupabase()),
    },
  )
  return NextResponse.json(result.body, { status: result.status, headers: NO_STORE })
}
