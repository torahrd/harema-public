'use client'

import { useEffect, useRef, useState } from 'react'
import { takeSessionNotice } from '@/lib/session-notice'
import { LoginSessionNotice } from './login-session-notice'

/**
 * ログイン画面の「ログアウトされました。」を出すかどうかを決める(単位 web-session-notice の 1.5)。
 * `eligible` は `/login` のサーバ側が決めた真偽 1 つ(確定した無効か cookie 無し = 真・確かめられない = 偽)。
 * 合図(`harema:session-notice`)は、`eligible` が偽でも mount の後に 1 回だけ読んで必ず消す(次に開いた時に古い合図で出さない)。
 * 合図があり、`eligible` が真の時だけ知らせを出す。初めの描画は `show` が偽(サーバの HTML と同じ)。
 * StrictMode の 2 回目の effect で値を失わないよう、読んだ結果は ref に持つ(`lp-notice.tsx` の `taken` と同じ)。
 */
export function LoginSessionGate({ eligible }: { eligible: boolean }) {
  const [signaled, setSignaled] = useState(false)
  const taken = useRef<{ value: boolean } | null>(null)

  useEffect(() => {
    taken.current ??= { value: takeSessionNotice() }
    const found = taken.current.value
    let cancelled = false
    if (found) {
      queueMicrotask(() => {
        if (!cancelled) setSignaled(true)
      })
    }
    return () => {
      cancelled = true
    }
  }, [])

  return <LoginSessionNotice show={eligible && signaled} />
}
