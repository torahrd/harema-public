import 'server-only'
import { cookies } from 'next/headers'
import { SESSION_COOKIE_NAME } from './core'

/**
 * 要求に session の cookie があるかだけを見る(値は読まず、検証もしない)。公開ページの計測で、ログインしている人を外すため。
 * 認可に使わない(認可は `getVerifiedUser()`)。
 */
export async function hasSessionCookie(): Promise<boolean> {
  return (await cookies()).has(SESSION_COOKIE_NAME)
}
