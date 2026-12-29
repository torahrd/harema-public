'use client'

import { useState } from 'react'
import type { Locale } from '@harema/shared/i18n'
import { setLocale } from '@/i18n/actions'
import { runAction } from '@/lib/action-hold'

/**
 * 表示の言語を端末に覚えさせる往復(Server Action の `setLocale`)。サーバが、ログイン済みで今の改定に同意した人にだけ書く。
 * 失敗(投げた時・{ ok: false })は何も変えない。
 */
export function useSetLocale({
  reload = false,
  onPendingChange,
}: {
  /** 成功の後に頁全体を読み直す(地図の SDK は読み込み済みの言語を替えられない)。 */
  reload?: boolean
  /** 往復の始まりと終わりを親に知らせる。 */
  onPendingChange?: (pending: boolean) => void
}): { pending: boolean; change: (next: Locale) => Promise<void> } {
  const [pending, setPending] = useState(false)
  const change = async (next: Locale) => {
    if (pending) return
    setPending(true)
    onPendingChange?.(true)
    // 読み直しを始めたら、新しい頁が届くまで押せないままにする(ログアウトも同じ)。
    let reloading = false
    try {
      const result = await runAction(() => setLocale(next))
      if (result.ok && reload) {
        reloading = true
        window.location.reload()
      }
    } catch {
      // 通信の失敗・古い頁の Server Action の不一致。表示は今の言語のまま(押し直せる)。
    } finally {
      if (!reloading) {
        setPending(false)
        onPendingChange?.(false)
      }
    }
  }
  return { pending, change }
}
