'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { MapToast } from '../map/map-toast'

/**
 * ログイン画面の「ログアウトされました。」の知らせ(単位 web-session-notice の 1.2・1.5。iPhone の `LoginScreen` の知らせと同じ形)。
 * 出すかどうかは呼び出し側が決めて `show` で渡す(この部品は判定を持たない)。`show` が真になった時に 1 回だけ出す。
 * 初めの描画は null(サーバの HTML と同じ)。mount の後に出し、4 秒で畳み始め、押すとその場で畳み始める。
 * 値は地図の知らせと同じ: 位置は地図の頭の行の枠(`map-chrome.tsx`)・畳み始め 4000ms(`map-screen.tsx`)・畳む尺 240ms(`--dur-slow`)・重なり 16。
 * 外枠は `position: fixed`(ログイン画面の本文を押し下げない・動かしても留まる)。`<main>` の外に置いて使う
 * ため、`?lang=` で選んだ言語の属性をここで `lang` に付ける(文は `NextIntlClientProvider` から届く)。
 * ログインを始めたら(`harema:login-started`・`LoginForm` の `onSso` が出す)、畳む尺を置かずに外す(iPhone の `login_started` と同じ)。
 */
export function LoginSessionNotice({ show }: { show: boolean }) {
  const locale = useLocale()
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)
  const exitTimerRef = useRef<number | null>(null)

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
  }, [])

  const beginDismiss = useCallback(() => {
    setVisible(false)
    clearExitTimer()
    exitTimerRef.current = window.setTimeout(() => {
      setMounted(false)
      exitTimerRef.current = null
    }, 240)
  }, [clearExitTimer])

  useEffect(() => {
    if (!show) return
    let enterInner = 0
    const enterOuter = window.requestAnimationFrame(() => {
      setMounted(true)
      // 描いてから次の枠で visible にして、入場の動きを出す。
      enterInner = window.requestAnimationFrame(() => setVisible(true))
    })
    const dismissId = window.setTimeout(beginDismiss, 4000)
    const onLoginStarted = () => {
      window.cancelAnimationFrame(enterOuter)
      window.cancelAnimationFrame(enterInner)
      window.clearTimeout(dismissId)
      clearExitTimer()
      setVisible(false)
      setMounted(false)
    }
    window.addEventListener('harema:login-started', onLoginStarted)
    return () => {
      window.cancelAnimationFrame(enterOuter)
      window.cancelAnimationFrame(enterInner)
      window.clearTimeout(dismissId)
      window.removeEventListener('harema:login-started', onLoginStarted)
    }
  }, [show, beginDismiss, clearExitTimer])

  useEffect(() => clearExitTimer, [clearExitTimer])

  if (!mounted) return null
  return (
    <div
      lang={locale}
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top) + 8px)',
        left: 0,
        right: 0,
        padding: '0 12px',
        zIndex: 16,
      }}
    >
      <MapToast variant="session-ended" visible={visible} onDismiss={beginDismiss} />
    </div>
  )
}
