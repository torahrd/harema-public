'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { isImeKey, liftTarget, needsLift, writeTop } from './write-core'

/** 出た後に合わせ直す時(iPhone の Safari は、キーボードが上がりきるまで見える範囲が動く)。 */
const LIFT_AGAIN_MS = [60, 180, 350, 600, 900]
/** 上へ動く動き。 */
const LIFT_MOTION: KeyframeAnimationOptions = { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' }

/** 書く所の「中」に付ける印(入力の行・札のボタン・候補の並び)。 */
export const INSIDE = { 'data-memo-w-in': '' }

function isInside(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-memo-w-in]') !== null
}

/** 一番近い、縦に送れる親。 */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === 'auto' || overflowY === 'scroll') return at
  }
  return null
}

/** 送れる親の中での上端。動きの途中でも変わらない値が要るので、画面上の位置からは出さない。 */
function topWithin(element: HTMLElement, scroller: HTMLElement): number {
  let top = 0
  let at: Element | null = element
  while (at instanceof HTMLElement && at !== scroller) {
    // 送れる親が位置の基準でない時は、同じ基準からの差にする。
    if (at.contains(scroller)) return top - scroller.offsetTop
    top += at.offsetTop
    at = at.offsetParent
  }
  return top
}

/**
 * 書く行を上へ動かして入力に入り、外れる時に送った所を戻す。ほかの所を押した時と Esc も受ける。
 * `active` が偽の間(上に別の画面が在る時)は何もしない。
 */
export function useWritePlace({
  rootRef,
  inputRef,
  active,
  isSaved,
  onOutside,
  onEscape,
}: {
  rootRef: RefObject<HTMLElement | null>
  inputRef: RefObject<HTMLInputElement | null>
  active: boolean
  /** 保存できたか(新しい行へ送るのは一覧の側なので、送った所を戻さない)。毎回同じ関数を渡す(替わると、開いた時の動きをやり直す)。 */
  isSaved: () => boolean
  onOutside: () => void
  onEscape: () => void
}): void {
  const activeRef = useRef(active)
  const scrollerRef = useRef<HTMLElement | null>(null)
  /** 開く前に送っていた所。 */
  const beforeRef = useRef<number | null>(null)
  const restoreRef = useRef(0)
  /** 指で送った後は、位置を直さない。 */
  const touchedRef = useRef(false)

  const lift = useCallback(() => {
    const root = rootRef.current
    const scroller = scrollerRef.current
    if (root === null || scroller === null || touchedRef.current || !activeRef.current) return
    if (window.scrollY !== 0) window.scrollTo(0, 0)
    const top = writeTop({
      marginTop: parseFloat(getComputedStyle(root).scrollMarginTop) || 0,
      scrollerTop: scroller.getBoundingClientRect().top,
      viewportTop: window.visualViewport?.offsetTop ?? 0,
    })
    const target = liftTarget(topWithin(root, scroller), top)
    if (needsLift(scroller.scrollTop, target)) scroller.scrollTop = target
  }, [rootRef])

  useLayoutEffect(() => {
    const root = rootRef.current
    const scroller = root === null ? null : scrollerOf(root)
    if (scroller === null) return
    window.cancelAnimationFrame(restoreRef.current)
    scrollerRef.current = scroller
    beforeRef.current ??= scroller.scrollTop
    const before = beforeRef.current

    const from = scroller.scrollTop
    lift()
    if (activeRef.current) inputRef.current?.focus({ preventScroll: true })
    lift()
    const moved = scroller.scrollTop - from
    if (moved !== 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const child of scroller.children) {
        child.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], LIFT_MOTION)
      }
    }

    const timers = LIFT_AGAIN_MS.map((ms) => window.setTimeout(lift, ms))
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', lift)
    viewport?.addEventListener('scroll', lift)
    const onTouched = () => {
      touchedRef.current = true
    }
    scroller.addEventListener('touchmove', onTouched, { passive: true })
    scroller.addEventListener('wheel', onTouched, { passive: true })
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
      viewport?.removeEventListener('resize', lift)
      viewport?.removeEventListener('scroll', lift)
      scroller.removeEventListener('touchmove', onTouched)
      scroller.removeEventListener('wheel', onTouched)
      const restores = !isSaved() && activeRef.current
      restoreRef.current = window.requestAnimationFrame(() => {
        if (restores) scroller.scrollTop = before
      })
    }
  }, [rootRef, inputRef, isSaved, lift])

  useLayoutEffect(() => {
    if (activeRef.current === active) return
    activeRef.current = active
    if (active) lift()
  }, [active, lift])

  // 送れる親の捕捉で受ける(document で受けると、上に重なった画面を押した時まで拾う)。
  const startedInsideRef = useRef(false)
  useEffect(() => {
    const scroller = scrollerRef.current
    if (scroller === null || !active) return
    const onPointerDown = (event: PointerEvent) => {
      startedInsideRef.current = isInside(event.target)
    }
    const onClick = (event: MouseEvent) => {
      // 入力の字を選んで外で離すと、click は外で起きる。
      const startedInside = startedInsideRef.current
      startedInsideRef.current = false
      if (isInside(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      if (!startedInside) onOutside()
    }
    scroller.addEventListener('pointerdown', onPointerDown, true)
    scroller.addEventListener('click', onClick, true)
    return () => {
      scroller.removeEventListener('pointerdown', onPointerDown, true)
      scroller.removeEventListener('click', onClick, true)
    }
  }, [active, onOutside])

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isImeKey(event)) return
      // 改定のお知らせが上に出ている間は、その下の書く行を閉じない。
      if (document.querySelector('[aria-modal="true"]') !== null) return
      const at = document.activeElement
      if (at !== null && at !== document.body && !rootRef.current?.contains(at)) return
      onEscape()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active, onEscape, rootRef])
}
