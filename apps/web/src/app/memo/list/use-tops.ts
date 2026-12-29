'use client'

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { MEMO_TABS } from '@harema/shared/memo'

type Tops = {
  /** 今の頁が、寄せる所より下へ送られているか。 */
  tight: boolean
  /** 頁の縦の送りのたびに呼ぶ。 */
  onPageScroll: (pageKey: string, page: HTMLElement) => void
  /** 全部の頁を、すぐに一番上へ(絞り込み・並べ替えが替わった時)。 */
  resetAll: () => void
  /** 頁ごとの、今の縦の位置。 */
  readTops: () => ReadonlyMap<string, number>
}

const NO_TOPS: ReadonlyMap<string, number> = new Map()

/** 頁ごとの縦の位置。頁は `data-page` に鍵を持つ、`boxRef` の箱の子。`initial` は、控えから開く時の始めの位置。 */
export function useTops(
  boxRef: RefObject<HTMLElement | null>,
  pageKey: string,
  active: boolean,
  initial: ReadonlyMap<string, number> = NO_TOPS,
): Tops {
  const topsRef = useRef(new Map(initial))
  const firstRef = useRef(initial.size > 0)
  const [below, setBelow] = useState<ReadonlySet<string>>(
    () => new Set([...initial].filter(([, top]) => top > MEMO_TABS.tightAfter).map(([key]) => key)),
  )
  const pages = useCallback(
    () => [...(boxRef.current?.querySelectorAll<HTMLElement>('[data-page]') ?? [])],
    [boxRef],
  )

  const onPageScroll = useCallback((key: string, page: HTMLElement) => {
    // 箱が消えている間は 0 と読めるので、覚えた位置を上書きしない。
    if (page.clientHeight === 0) return
    topsRef.current.set(key, page.scrollTop)
    const isBelow = page.scrollTop > MEMO_TABS.tightAfter
    setBelow((before) => {
      if (before.has(key) === isBelow) return before
      const next = new Set(before)
      if (isBelow) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  const resetAll = useCallback(() => {
    topsRef.current.clear()
    // まだ当てていない位置(`initial`)は、一番上に居るので送りの知らせが来ない。
    setBelow((before) => (before.size === 0 ? before : new Set()))
    for (const page of pages()) page.scrollTop = 0
  }, [pages])

  // 店や地図から戻った時に、縦の位置が失われていたら戻す。
  useLayoutEffect(() => {
    // 控えから開いた時は、上に設定が現れる間も後ろに見えるので、押せない間でも今の頁だけ当てる。
    const first = firstRef.current
    firstRef.current = false
    if (!active && !first) return
    const short: HTMLElement[] = []
    for (const page of pages()) {
      if (!active && page.inert) continue
      const top = topsRef.current.get(page.dataset.page ?? '')
      if (top === undefined || page.scrollTop !== 0) continue
      page.scrollTop = top
      if (page.scrollTop === 0 && top > 0) short.push(page)
    }
    if (short.length === 0) return
    // 行が減って一番上のままの頁は、送りの知らせが来ないので、ここで測り直す。
    const frame = window.requestAnimationFrame(() => {
      for (const page of short) onPageScroll(page.dataset.page ?? '', page)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [active, pages, onPageScroll])

  const readTops = useCallback(() => new Map(topsRef.current), [])

  return { tight: below.has(pageKey), onPageScroll, resetAll, readTops }
}
