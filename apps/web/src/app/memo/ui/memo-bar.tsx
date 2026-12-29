'use client'

import { useTranslations } from 'next-intl'
import { MEMO_BAR } from '@harema/shared/memo'
import { MemoIcon } from './memo-icon'

export type MemoView = 'list' | 'map'

/** 下の帯(一覧・地図・設定・ペン)。`hidden` は書いている間(消える)、`covered` は上に別の画面が重なっている間。 */
export function MemoBar({
  view,
  onView,
  onSettings,
  onWrite,
  hidden,
  covered,
}: {
  view: MemoView
  onView: (view: MemoView) => void
  onSettings: () => void
  onWrite: () => void
  hidden: boolean
  covered: boolean
}) {
  const t = useTranslations('memo.common')
  return (
    <nav className="memo-bar" data-off={hidden ? '' : undefined} inert={hidden || covered}>
      <button
        type="button"
        className="memo-bar-item memo-press"
        data-view="list"
        aria-current={view === 'list' ? 'page' : undefined}
        onClick={() => onView('list')}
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
      <button type="button" className="memo-bar-item memo-press" onClick={onSettings}>
        {t('barSettings')}
      </button>
      <button type="button" className="memo-bar-pen memo-press" aria-label={t('write')} onClick={onWrite}>
        <MemoIcon name="pencil" size={MEMO_BAR.pencil} />
      </button>
    </nav>
  )
}
