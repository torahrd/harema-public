'use client'

import { unstable_rethrow } from 'next/navigation'
import { useState } from 'react'
import { holdActions } from '@/lib/action-hold'
import { clearLpNotice, markLpNotice } from '@/lib/lp-notice'
import { leaveToTop } from '@/lib/session-ended'
import { discardCreateDraft } from '@/lib/shared-lists/create-draft'
import { signOut } from './actions'

export type Logout = {
  /** 往復の間。 */
  pending: boolean
  /** 前に押した時に失敗したか(押し直すと消える)。 */
  failed: boolean
  logout: () => Promise<void>
}

/** ログアウト。地図のメニューとメモの「設定」が使う。 */
export function useLogout(): Logout {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const logout = async () => {
    if (pending) return
    setPending(true)
    setFailed(false)
    // 成功はサーバが cookie を消して LP へ移す(actions.ts の redirect)。移った後では置けないので、印は呼ぶ前に置く。
    markLpNotice('logout')
    // 作る途中の一時リストの下書き(同じタブの sessionStorage)は、ログアウトで捨てる(同じタブで別の人がログインしても前の人の下書きを出さない)。
    discardCreateDraft()
    // 成功は頁ごと移る。移る前に履歴の動きを Next.js に渡すと、その移動が捨てられるので、失敗の時だけ終える。
    const release = holdActions()
    try {
      await signOut()
    } catch (error) {
      // 成功の移動は redirect の throw として届く。握りつぶさずに Next.js へ返す(framework-traps)。
      try {
        unstable_rethrow(error)
      } catch (redirected) {
        leaveToTop()
        throw redirected
      }
      // 到達不能などの本当の失敗はここを通って下へ。
    }
    // 失敗(cookie はサーバが保っている)。印を消し、呼んだ画面が失敗の 2 文を出す。
    clearLpNotice()
    setFailed(true)
    release()
    setPending(false)
  }
  return { pending, failed, logout }
}
