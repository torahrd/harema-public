'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react'
import { sortMemoLists, type MemoList } from '@harema/shared/memo'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { lineColorStyle } from './memo-line'

export type MemoTabsHandle = {
  /** 左右の払いに上の縦棒を付ける。0 = 「すべて」、1 = 1 つ目のリスト(途中は小数)。 */
  setProgress: (progress: number) => void
}

type MemoTabsProps = {
  lists: readonly MemoList[]
  /** null = 「すべて」 */
  listId: string | null
  /** 選んでいるタブをもう一度押した時も呼ぶ(一番上へ戻すのは呼ばれた側)。 */
  onSelect: (listId: string | null) => void
  /** 送った時・地図の時の形(上へ寄り、上の縦棒が消え、選んだタブの線が太くなる)。 */
  tight: boolean
  /** 下へ消えていくぼかし(一覧)。地図では付けない。 */
  fade?: boolean
  ref?: Ref<MemoTabsHandle>
}

/** 上のタブ(すべて + リスト)。一覧と地図が同じ物を使う。 */
export function MemoTabs({ lists, listId, onSelect, tight, fade = false, ref }: MemoTabsProps) {
  const t = useTranslations('memo.common')
  const rowRef = useRef<HTMLDivElement>(null)
  const markRef = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  const tabs = useMemo(
    () => [{ id: null, name: t('all'), color: null }, ...sortMemoLists(lists)],
    [lists, t],
  )
  const index = Math.max(0, tabs.findIndex((tab) => tab.id === listId))

  const setProgress = useCallback((progress: number) => {
    const row = rowRef.current
    const mark = markRef.current
    if (row === null || mark === null) return
    const buttons = [...row.querySelectorAll<HTMLElement>('[role="tab"]')]
    const at = Math.max(0, Math.min(buttons.length - 1, progress))
    const from = buttons[Math.floor(at)]
    if (from === undefined) return
    const to = buttons[Math.floor(at) + 1]
    const x = from.offsetLeft + (to === undefined ? 0 : (to.offsetLeft - from.offsetLeft) * (at - Math.floor(at)))
    mark.style.transform = `translateX(${x}px)`
  }, [])
  useImperativeHandle(ref, () => ({ setProgress }), [setProgress])

  // 選んだタブを真ん中へ寄せる。動かして寄せるのは選びが替わった時だけ(初めて置く時は動かさず、読み直しで並びが新しくなっただけなら、
  // 手で横に送った所を残す)。
  const placedRef = useRef<string | null | undefined>(undefined)
  useLayoutEffect(() => {
    const row = rowRef.current
    const selected = row?.querySelectorAll<HTMLElement>('[role="tab"]')[index]
    const id = tabs[index]?.id ?? null
    if (!row || selected === undefined || placedRef.current === id) return
    const first = placedRef.current === undefined
    placedRef.current = id
    row.scrollTo({
      left: selected.offsetLeft - (row.clientWidth - selected.offsetWidth) / 2,
      behavior: first || reducedMotion ? 'instant' : 'smooth',
    })
  }, [index, tabs, reducedMotion])

  // 縦棒を合わせる。字体が後から届くと字の幅が変わるので、その時にも合わせ直す。
  useEffect(() => {
    setProgress(index)
    let live = true
    void document.fonts.ready.then(() => {
      if (live) setProgress(index)
    })
    return () => {
      live = false
    }
  }, [index, tabs, setProgress])

  return (
    <div className="memo-tabs" data-tight={tight ? '' : undefined} data-fade={fade ? '' : undefined}>
      <div ref={rowRef} className="memo-tabs-row" role="tablist" aria-label={t('tabs')}>
        <i ref={markRef} className="memo-tabs-mark" aria-hidden="true" />
        {tabs.map((tab, i) => (
          <button
            key={tab.id ?? 'all'}
            type="button"
            role="tab"
            aria-selected={i === index}
            className="memo-tab"
            style={lineColorStyle(tab.color ?? (tab.id === null ? null : 'var(--memo-sub)'))}
            onClick={() => onSelect(tab.id)}
          >
            {tab.name}
          </button>
        ))}
      </div>
    </div>
  )
}
