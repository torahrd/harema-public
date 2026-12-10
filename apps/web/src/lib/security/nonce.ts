import 'server-only'
import { headers } from 'next/headers'

/**
 * proxy.ts が要求のヘッダー `x-nonce` に載せた CSP の nonce を読む(Server Component から)。
 * 読むと、その頁は要求ごとの描画になる(Next.js の文書「Content Security Policy」)。
 * proxy を通らない道・単体の描画では無い(undefined)。その時は nonce を付けない。
 */
export async function requestNonce(): Promise<string | undefined> {
  return (await headers()).get('x-nonce') ?? undefined
}
