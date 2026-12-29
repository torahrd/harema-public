'use client'

import { useEffect, useState, type Ref, type RefCallback } from 'react'

/** この間見え続けた行だけを「見えた」とする。縦の速い送りで通り過ぎた行を数えない。 */
const SEEN_MS = 150
/** 端が接しているだけの行(面積 0)も `isIntersecting` が真で返るので、少しでも面積の在る行だけを数える。 */
const SEEN_RATIO = 0.01

type Watcher = {
  rowRef: (id: string) => RefCallback<HTMLElement>
  start: (root: HTMLElement, topInset: number, bottomInset: number) => () => void
}

function createWatcher(onSeen: (id: string) => void): Watcher {
  const elements = new Map<string, HTMLElement>()
  const ids = new WeakMap<Element, string>()
  const refs = new Map<string, RefCallback<HTMLElement>>()
  const timers = new Map<string, number>()
  const done = new Set<string>()
  let observer: IntersectionObserver | null = null

  const forget = (id: string) => {
    window.clearTimeout(timers.get(id))
    timers.delete(id)
  }
  const onEntries = (entries: IntersectionObserverEntry[]) => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      const id = ids.get(target)
      if (id === undefined || done.has(id)) continue
      if (!isIntersecting || intersectionRatio < SEEN_RATIO) {
        forget(id)
        continue
      }
      if (timers.has(id)) continue
      const timer = window.setTimeout(() => {
        timers.delete(id)
        done.add(id)
        observer?.unobserve(target)
        onSeen(id)
      }, SEEN_MS)
      timers.set(id, timer)
    }
  }

  return {
    // 同じ行にはいつも同じ関数を返す(描くたびに見張りを付け直さない)。
    rowRef: (id) => {
      const known = refs.get(id)
      if (known !== undefined) return known
      const ref: RefCallback<HTMLElement> = (element) => {
        if (element === null) return
        elements.set(id, element)
        ids.set(element, id)
        if (!done.has(id)) observer?.observe(element)
        return () => {
          elements.delete(id)
          observer?.unobserve(element)
          forget(id)
        }
      }
      refs.set(id, ref)
      return ref
    },
    start: (root, topInset, bottomInset) => {
      const safeTop = Number.parseFloat(getComputedStyle(root).getPropertyValue('--memo-sa')) || 0
      const started = new IntersectionObserver(onEntries, {
        root,
        rootMargin: `-${safeTop + topInset}px 0px -${bottomInset}px 0px`,
        threshold: SEEN_RATIO,
      })
      observer = started
      for (const [id, element] of elements) if (!done.has(id)) started.observe(element)
      return () => {
        started.disconnect()
        observer = null
        for (const id of [...timers.keys()]) forget(id)
      }
    },
  }
}

type SeenRowsOptions = {
  /**
   * 数えてよい時だけ真にする(前に出ている・今の頁・横の動きが止まっている)。偽になったら、数えかけた分も捨てる。
   * 見ていない行の店名まで Google から取ると、全員で共用の 1 日の上限を早く使い切る。
   */
  enabled: boolean
  /** 上のタブに隠れる分(px)。安全域(`--memo-sa`)を足す前。 */
  topInset: number
  /** 下の帯に隠れる分(px)。 */
  bottomInset: number
}

type SeenRows = {
  /** 縦に送れる箱に付ける。 */
  rootRef: Ref<HTMLElement>
  /** 見張る行に付ける(店名を Google から取る行だけでよい)。 */
  rowRef: (id: string) => Ref<HTMLElement>
  /** 一度でも見えた行。減らない。 */
  seen: ReadonlySet<string>
}

/** 縦に送れる箱の中で、見えた行を覚える。`useShopName` の `visible` に `seen.has(id)` を渡す。 */
export function useSeenRows({ enabled, topInset, bottomInset }: SeenRowsOptions): SeenRows {
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set())
  const [watcher] = useState(() => createWatcher((id) => setSeen((before) => new Set(before).add(id))))
  useEffect(() => {
    if (!enabled || root === null) return
    return watcher.start(root, topInset, bottomInset)
  }, [enabled, root, topInset, bottomInset, watcher])
  return { rootRef: setRoot, rowRef: watcher.rowRef, seen }
}
