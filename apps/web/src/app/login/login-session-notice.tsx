'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { memoFontClass } from '../memo/fonts'

/**
 * ログイン画面の「ログアウトされました。」の知らせ(単位 web-session-notice の 1.2・1.5。iPhone の `LoginScreen` の知らせと同じ文)。
 * 出すかどうかは呼び出し側が決めて `show` で渡す(この部品は判定を持たない)。`show` が真になった時に 1 回だけ出す。
 * 初めの描画は null(サーバの HTML と同じ)。mount の後に出し、4 秒で畳み始め、押すとその場で畳み始める。
 * 見た目の値は `_shell/entry.css` の `.entry-note`(頭の行を地の色で覆い、字だけを置く。所有者の決定 2026-12-30・harema#454)。畳み始め 4000ms・畳む尺 240ms。
 * 帯は `position: fixed`(ログイン画面の本文を押し下げない・動かしても留まる)。`<main>` の外に置いて使う
 * ため、`?lang=` で選んだ言語の属性と字体の変数をここで付ける(文は `NextIntlClientProvider` から届く)。
 * ログインを始めたら(`harema:login-started`・`LoginForm` の `onSso` が出す)、畳む尺を置かずに外す(iPhone の `login_started` と同じ)。
 */
export function LoginSessionNotice({ show }: { show: boolean }) {
  const locale = useLocale()
  const t = useTranslations('web.login')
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
    <div lang={locale} role="alert" className={`entry-note ${memoFontClass}`} data-off={visible ? undefined : ''} onClick={beginDismiss}>
      {t('sessionExpired')}
    </div>
  )
}
