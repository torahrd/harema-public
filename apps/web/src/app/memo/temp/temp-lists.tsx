'use client'

import { useTranslations } from 'next-intl'
import { useMemoApp } from '../memo-context'
import { useTabBack, useTemp } from './use-temp-draft'
import { TempHead } from './temp-parts'
import { useTempDate, useTempVotes } from './temp-ui'

/** 「設定」の「一時リスト」。名前・期限・票の数と、作る入口。 */
export function TempLists({
  onBack,
  onOpen,
  onCreate,
}: {
  onBack: () => void
  onOpen: (id: string) => void
  onCreate: () => void
}) {
  const t = useTranslations('web.sharedList')
  const { refresh } = useMemoApp()
  const { state } = useTemp()
  const { until } = useTempDate()
  const votesText = useTempVotes()
  useTabBack(refresh)
  return (
    <div className="memo-over mt-screen">
      <TempHead title={t('title')} onBack={onBack} />
      <div className="mt-lists">
        {state.summaries.lists.map((list) => (
          <button
            key={list.id}
            type="button"
            className="memo-row mt-row memo-press"
            data-temp={list.id}
            onClick={() => onOpen(list.id)}
          >
            <span className="memo-row-side" />
            <span className="memo-row-main">
              <bdi className="memo-name">{list.name}</bdi>
              <span className="memo-place">
                <span className="memo-place-text">{until(list.expiresAt)}</span>
                {list.votes > 0 && <span className="mt-votes">{votesText(list.votes, [])}</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
      <button type="button" className="mt-side mt-create memo-press" data-temp="" onClick={onCreate}>
        {t('create.button')}
      </button>
    </div>
  )
}
