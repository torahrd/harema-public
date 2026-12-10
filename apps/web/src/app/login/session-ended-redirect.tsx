'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { markSessionNotice, sessionNoticeHeld } from '@/lib/session-notice'

/**
 * ログインが要る 5 画面のガード(`(app)/{map,saved,lists,places/[id],onboarding}/page.tsx`)が、有効なログインが無い時に
 * `redirect('/login')` の代わりに返す部品(単位 web-session-notice の 1.3)。サーバの `redirect()` は sessionStorage を書けないので、
 * 画面の側で 1 回の合図(`harema:session-notice`)を置いてから `/login` へ移す。行き先は固定の文字列だけ(入力から作らない)。
 * `sessionNoticeHeld()` が真の間(登録の中止の操作の間)は、印も移動も出さない(中止の client が `router.replace('/')` で移る。
 * cookie を消した応答の描き直しで、この部品が `/login` へ移ってしまう道を作らない・framework-traps.md の cookie を消す Server Action)。
 * 描く物は目印の `<div hidden data-session-ended>` だけ(サーバと client で同じ。device-check が `/login` へ着くのを待つ目印)。
 */
export function SessionEndedRedirect() {
  const router = useRouter()
  useEffect(() => {
    if (sessionNoticeHeld()) return
    markSessionNotice()
    router.replace('/login')
  }, [router])
  return <div hidden data-session-ended="" />
}
