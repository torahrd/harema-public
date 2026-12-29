'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  HOURS_PARAM,
  hasHoursMark,
  isHoursKept,
  keepHoursEntry,
  leaveHours,
  outerState,
  pushHours,
  subscribePop,
  writeHistory,
} from '../memo-history'

function hoursInUrl(): boolean {
  return new URLSearchParams(window.location.search).has(HOURS_PARAM)
}

/**
 * 営業時間の開け閉めと、ブラウザの履歴(`&hours=1`)の対応。閉じるのは「戻る」だけ。
 * `openable` は開ける店か(Google の番号が分かっているか)。
 */
export function useHoursHistory(openable: boolean): {
  hoursOpen: boolean
  /** 一度でも開いたか(押した時だけでなく、ブラウザの「進む」で開いた時も)。 */
  hoursSeen: boolean
  openHours: () => void
  closeHours: () => void
} {
  const [hoursOpen, setHoursOpen] = useState(false)
  const [hoursSeen, setHoursSeen] = useState(false)
  const openableRef = useRef(openable)
  useLayoutEffect(() => {
    openableRef.current = openable
  }, [openable])

  const openHours = useCallback(() => {
    if (isHoursKept()) return
    const url = new URL(window.location.href)
    url.searchParams.set(HOURS_PARAM, '1')
    pushHours(url.href)
    setHoursSeen(true)
    setHoursOpen(true)
  }, [])
  const closeHours = useCallback(() => {
    // 続けて押しても、戻るのは 1 つだけ。
    if (!isHoursKept()) return
    keepHoursEntry(false)
    leaveHours()
  }, [])

  useEffect(() => {
    /** 開かない営業時間の項目から離れる。自分で足した項目なら 1 つ戻り(消すだけだと、同じ中身の項目が 2 つ並ぶ)、違えば `hours` だけを消す。 */
    const leave = () => {
      if (!hoursInUrl()) return
      if (hasHoursMark()) {
        leaveHours()
        return
      }
      const url = new URL(window.location.href)
      url.searchParams.delete(HOURS_PARAM)
      writeHistory('replace', outerState(), url.href)
    }
    // 0ms 遅らせるのは、Next.js が replaceState を包むのを待つため(memo-app.tsx と同じ)。
    let timer = 0
    // 待ちは 1 つだけ(2 つ重なると、2 つ戻る)。
    const leaveSoon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(leave, 0)
    }
    // 開いたまま読み直した頁は、閉じた所から始める(押していないのに Google から取らない)。
    leaveSoon()
    const onPop = () => {
      const open = hoursInUrl()
      if (open && !openableRef.current) {
        leaveSoon()
        return
      }
      keepHoursEntry(open)
      if (open) setHoursSeen(true)
      setHoursOpen(open)
    }
    const off = subscribePop(onPop)
    return () => {
      off()
      window.clearTimeout(timer)
      // 開いたまま外れた時に、外枠が無い画面の項目を書き直さないようにする(読み直しの後の書き直しは外枠の effect)。
      keepHoursEntry(false)
    }
  }, [])

  return { hoursOpen, hoursSeen, openHours, closeHours }
}
