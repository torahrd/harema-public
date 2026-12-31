'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { MEMO_BAR } from '@harema/shared/memo'
import { MemoIcon } from './memo-icon'

export type MemoView = 'list' | 'map'

/** 「店を選択」の間の、帯の右のボタン。 */
export type MemoBarPick = {
  readonly label: string
  readonly enabled: boolean
  /** 足す往復の間。 */
  readonly busy: boolean
  readonly onPress: () => void
}

/**
 * 下の帯(一覧・地図・設定・ペン)。`hidden` は書いている間(消える)、`covered` は上に別の画面が重なっている間。
 * `pick` が在る間は「店を選択」の帯(一覧・地図・右のボタン)になる。
 */
export function MemoBar({
  view,
  onView,
  onSettings,
  onWrite,
  onTemp,
  pick,
  hidden,
  covered,
}: {
  view: MemoView
  onView: (view: MemoView) => void
  onSettings: () => void
  onWrite: () => void
  /** 選んでいる「一覧」をもう一度押すと出る「一時リストを作成する」。入口が閉じている人には渡さない。 */
  onTemp: (() => void) | undefined
  pick: MemoBarPick | null
  hidden: boolean
  covered: boolean
}) {
  const t = useTranslations('memo.common')
  const shared = useTranslations('web.sharedList')
  const [entryOpen, setEntryOpen] = useState(false)
  const entryRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLButtonElement>(null)
  if (entryOpen && (hidden || covered || pick !== null || view !== 'list' || onTemp === undefined)) setEntryOpen(false)

  // 外を押すと閉じるだけ(押した所の働きは起こさない)。「一覧」をもう一度押した時は、そのボタンが閉じる。
  useEffect(() => {
    if (!entryOpen) return
    const onPress = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return
      if (entryRef.current?.contains(event.target) || listRef.current?.contains(event.target)) return
      event.stopPropagation()
      event.preventDefault()
      setEntryOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      setEntryOpen(false)
      listRef.current?.focus({ preventScroll: true })
    }
    window.addEventListener('click', onPress, { capture: true })
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      window.removeEventListener('click', onPress, { capture: true })
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [entryOpen])

  const picking = pick !== null
  return (
    <>
      {entryOpen && (
        <div className="memo-bar-entry">
          <button ref={entryRef} type="button" className="memo-press" onClick={onTemp}>
            {shared('create.button')}
          </button>
        </div>
      )}
      <nav
        className="memo-bar"
        data-off={hidden ? '' : undefined}
        data-pick={picking ? '' : undefined}
        inert={hidden || covered}
      >
        <button
          ref={listRef}
          type="button"
          className="memo-bar-item memo-press"
          data-view="list"
          aria-current={view === 'list' ? 'page' : undefined}
          aria-expanded={!picking && view === 'list' && onTemp !== undefined ? entryOpen : undefined}
          onClick={() => {
            if (view !== 'list' || picking || onTemp === undefined) onView('list')
            else setEntryOpen(!entryOpen)
          }}
        >
          {t('barList')}
        </button>
        <button
          type="button"
          className="memo-bar-item memo-press"
          data-view="map"
          aria-current={view === 'map' ? 'page' : undefined}
          onClick={() => onView('map')}
        >
          {t('barMap')}
        </button>
        {pick === null ? (
          <>
            <button type="button" className="memo-bar-item memo-press" onClick={onSettings}>
              {t('barSettings')}
            </button>
            <button type="button" className="memo-bar-pen memo-press" aria-label={t('write')} onClick={onWrite}>
              <MemoIcon name="pencil" size={MEMO_BAR.pencil} />
            </button>
          </>
        ) : (
          <button
            type="button"
            className="memo-bar-send memo-press"
            disabled={!pick.enabled || pick.busy}
            aria-busy={pick.busy}
            onClick={pick.onPress}
          >
            {pick.label}
          </button>
        )}
      </nav>
    </>
  )
}
