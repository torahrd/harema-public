'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Ref, type RefObject } from 'react'
import { useReducedMotion } from '../../map/use-reduced-motion'
import type { MemoTabsHandle } from '../ui/memo-tabs'

/** 最後の横の送りからこの間動かなければ、止まったとみなす(`scrollend` の無い Safari でも同じにする)。 */
const SETTLE_MS = 120
/** タブを押しても横の送りが始まらない時に、目当ての頁へ直に合わせるまで。 */
const START_MS = 1000

type PagerOptions = {
  /** 頁の数 */
  count: number
  /** 今の頁(選んだタブの番号) */
  index: number
  /** 今、前に出ているか。戻った時に位置を合わせ直す。 */
  active: boolean
  /** 払って半分を越えた時と、`goTo` の時。 */
  onIndexChange: (index: number) => void
  /** 上の印を、払いに付けて動かす相手。 */
  tabsRef: RefObject<MemoTabsHandle | null>
}

type Pager = {
  /** 横の箱(scroll-snap)に付ける。子は頁だけで、幅はどれも箱と同じ。 */
  pagerRef: Ref<HTMLDivElement>
  /** 店名を取る・`inert` を付けない・書く行を置く頁。`goTo` は先に知らせてから動かすので、動く間も目当ての頁を指す。 */
  current: number
  /** 横の動きが止まっているか。 */
  settled: boolean
  /** タブを押した時。先に知らせ、着くまで途中の頁を知らせない。 */
  goTo: (index: number) => void
}

/** 横に並べた頁の払い。一覧と地図の下の一覧が使う。 */
export function usePager({ count, index, active, onIndexChange, tabsRef }: PagerOptions): Pager {
  const reducedMotion = useReducedMotion()
  const pagerRef = useRef<HTMLDivElement>(null)
  const [settled, setSettled] = useState(true)
  const timerRef = useRef<number | undefined>(undefined)
  const movingRef = useRef(false)
  /** タブを押して向かっている頁。指かホイールが触れたら捨てる。 */
  const targetRef = useRef<number | null>(null)
  /** 最後に知らせた(か、外から受け取った)頁。 */
  const reportedRef = useRef(index)
  const latestRef = useRef({ count, index, onIndexChange })
  useLayoutEffect(() => {
    latestRef.current = { count, index, onIndexChange }
  })

  /** 送りの位置を頁の番号で読む(途中は小数)。箱に大きさが無い間は null。 */
  const position = useCallback((): number | null => {
    const pager = pagerRef.current
    if (pager === null || pager.clientWidth === 0) return null
    return Math.max(0, Math.min(latestRef.current.count - 1, pager.scrollLeft / pager.clientWidth))
  }, [])
  const jump = useCallback((to: number) => {
    const pager = pagerRef.current
    if (pager === null || pager.clientWidth === 0) return
    const left = to * pager.clientWidth
    if (Math.abs(pager.scrollLeft - left) >= 1) pager.scrollTo({ left, behavior: 'instant' })
  }, [])
  /** 動かさずに、今の頁へ合わせる。 */
  const align = useCallback(() => {
    targetRef.current = null
    reportedRef.current = latestRef.current.index
    jump(latestRef.current.index)
    const at = position()
    if (at !== null) tabsRef.current?.setProgress(at)
  }, [jump, position, tabsRef])

  const arm = useCallback(
    (ms: number) => {
      const settle = () => {
        const at = position()
        const target = targetRef.current
        if (at !== null && target !== null && Math.round(at) !== target) {
          // 描画が詰まって途中で止まって見えた時。途中の頁を知らせずに、目当てへ直に合わせる。
          jump(target)
          timerRef.current = window.setTimeout(settle, SETTLE_MS)
          return
        }
        targetRef.current = null
        // 動いている間に、外から別の頁が選ばれた時。
        if (at !== null && Math.round(at) !== latestRef.current.index) align()
        movingRef.current = false
        setSettled(true)
      }
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(settle, ms)
      if (movingRef.current) return
      movingRef.current = true
      setSettled(false)
    },
    [align, jump, position],
  )

  useEffect(() => {
    const pager = pagerRef.current
    if (pager === null) return
    const onScroll = () => {
      const at = position()
      if (at === null) return
      tabsRef.current?.setProgress(at)
      arm(SETTLE_MS)
      if (targetRef.current !== null) return
      const next = Math.round(at)
      if (next === reportedRef.current) return
      reportedRef.current = next
      latestRef.current.onIndexChange(next)
    }
    const release = () => {
      targetRef.current = null
    }
    // 縦のホイールは横の動きを止めないので、目当てを残す。
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) release()
    }
    pager.addEventListener('scroll', onScroll, { passive: true })
    pager.addEventListener('pointerdown', release, { passive: true })
    pager.addEventListener('touchstart', release, { passive: true })
    pager.addEventListener('wheel', onWheel, { passive: true })
    // 幅が変わった時(回転・窓の大きさ)。初めの 1 回は、付けた時に呼ばれる。
    const observer = new ResizeObserver(align)
    observer.observe(pager)
    return () => {
      pager.removeEventListener('scroll', onScroll)
      pager.removeEventListener('pointerdown', release)
      pager.removeEventListener('touchstart', release)
      pager.removeEventListener('wheel', onWheel)
      observer.disconnect()
      window.clearTimeout(timerRef.current)
      movingRef.current = false
    }
  }, [align, arm, position, tabsRef])

  // 外(地図・戻る)から頁が替わった時は、動かさずに合わせる。払っている間の古い値は、止まった時に照らす。
  useLayoutEffect(() => {
    if (index === reportedRef.current || (movingRef.current && targetRef.current === null)) return
    align()
  }, [index, align])
  useLayoutEffect(() => {
    if (active) align()
  }, [active, count, align])

  // 上のタブは、選びが替わった時と字体が届いた時に、印を選んだタブの頭へ飛ばす。親の effect は子の後に走るので、
  // 同じ回で今の送りの位置へ戻す(払いの途中で印が跳ねない)。
  useEffect(() => {
    let live = true
    const sync = () => {
      const at = position()
      if (live && at !== null) tabsRef.current?.setProgress(at)
    }
    sync()
    void document.fonts.ready.then(sync)
    return () => {
      live = false
    }
  }, [index, count, reducedMotion, position, tabsRef])

  const goTo = useCallback(
    (to: number) => {
      const pager = pagerRef.current
      if (to !== reportedRef.current) {
        reportedRef.current = to
        latestRef.current.onIndexChange(to)
      }
      const at = position()
      if (pager === null || at === null || Math.abs(at - to) * pager.clientWidth < 1) return
      targetRef.current = to
      pager.scrollTo({ left: to * pager.clientWidth, behavior: reducedMotion ? 'instant' : 'smooth' })
      arm(START_MS)
    },
    [arm, position, reducedMotion],
  )

  return { pagerRef, current: index, settled, goTo }
}
