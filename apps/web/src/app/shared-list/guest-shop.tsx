'use client'

import { useTranslations } from 'next-intl'
import { EMBED_REFERRER_POLICY } from '@/lib/shared-lists/embed-url'
import { MemoStroke } from '../memo/ui/memo-stroke'
import type { GuestPlace } from './guest-list'

/**
 * 1 店の画面(地図・メモ・出典・「Google マップで開く」・「投票する」)。電話の幅では上に重なり、広い画面では右に出る。
 * 地図の枠(Maps Embed)は、開いているこの 1 店だけに置く。`referrerPolicy` は、鍵の制限(参照元のドメイン)を効かせるため。
 */
export function GuestShop({
  place,
  voted,
  onBack,
  onVote,
}: {
  place: GuestPlace
  /** この店に投票しているか(もう一度は投票できない)。 */
  voted: boolean
  onBack: () => void
  onVote: () => void
}) {
  const t = useTranslations('web.sharedList')
  const memoText = useTranslations('memo')
  const detail = useTranslations('web.placeDetail')
  const { name, source } = place
  const title = name ?? t('temp.viewOnMap')
  return (
    <>
      <div className="memo-head mt-head guest-shop-head">
        <button type="button" className="memo-head-back memo-press" data-guest-back="" onClick={onBack}>
          <MemoStroke name="back" />
          {memoText('common.back')}
        </button>
        {name !== null && (
          <h2 className="mt-title">
            <bdi>{name}</bdi>
          </h2>
        )}
      </div>
      <div className="guest-shop-meta">
        <bdi className="guest-shop-genre">{place.genre}</bdi>
        <bdi className="guest-shop-area">{place.area}</bdi>
      </div>
      {place.embedSrc !== null && (
        <iframe key={place.rowId} src={place.embedSrc} title={title} referrerPolicy={EMBED_REFERRER_POLICY} className="guest-map" />
      )}
      {place.memo !== null && (
        <p className="guest-memo" data-testid="shared-memo">
          <bdi>{place.memo}</bdi>
        </p>
      )}
      <div className="guest-links">
        {source !== null && (
          <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-link memo-press">
            <bdi>{memoText('shop.sourceLink', { name: source.name })}</bdi>
          </a>
        )}
        {place.mapsHref !== null && (
          <a href={place.mapsHref} target="_blank" rel="noopener noreferrer" className="mt-link memo-press">
            {detail('mapsLabel')}
          </a>
        )}
      </div>
      <div className="mt-actions guest-shop-vote" data-end="">
        <button
          type="button"
          className="memo-press"
          disabled={voted}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            onVote()
          }}
        >
          {t('view.vote')}
        </button>
      </div>
    </>
  )
}
