'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import type { MemoList } from '@harema/shared/memo'
import type { ShopCandidate } from '@harema/shared/shop-search'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoRowText } from '../ui/memo-row-text'
import type { ShownCandidates } from './use-shop-candidates'
import { INSIDE } from './use-write-place'

/** 押した候補。`raw` は書いた字のまま。 */
export type WritePick =
  | { kind: 'shop'; shop: ShopCandidate }
  | { kind: 'google'; googlePlaceId: string }
  | { kind: 'raw' }

export function pickKey(pick: WritePick): string {
  switch (pick.kind) {
    case 'shop':
      return `shop:${pick.shop.shopDataId}`
    case 'google':
      return `google:${pick.googlePlaceId}`
    case 'raw':
      return 'raw'
  }
}

type CandidateActions = {
  /** 今、受けている候補(`pickKey`)。 */
  held: string | null
  onSave: (pick: WritePick) => void
  /** `button` は押した「詳細」(戻った時に焦点を返す)。 */
  onDetail: (pick: WritePick, button: HTMLButtonElement) => void
}

/** 1 行。名前を押すとそのまま保存、「詳細」で保存の前の詳細。 */
function Candidate({
  pick,
  held,
  detailLabel,
  onSave,
  onDetail,
  children,
}: CandidateActions & { pick: WritePick; detailLabel: string; children: ReactNode }) {
  const t = useTranslations('memo.write')
  return (
    <div className="memo-w-candidate" data-held={held === pickKey(pick) ? '' : undefined}>
      <button
        type="button"
        className="memo-row memo-w-name memo-press"
        data-raw={pick.kind === 'raw' ? '' : undefined}
        onClick={() => onSave(pick)}
      >
        {children}
      </button>
      <button
        type="button"
        className="memo-w-detail memo-press"
        aria-label={detailLabel}
        onClick={(event) => onDetail(pick, event.currentTarget)}
      >
        {t('detail')}
      </button>
    </div>
  )
}

/** 候補の並び。店データか Google の候補と、いつも最後に「「◯◯」のまま書き足す」。 */
export function WriteCandidates({
  shown,
  rawName,
  lists,
  ...actions
}: CandidateActions & {
  shown: ShownCandidates | null
  /** 書いた字のまま残す時の店の名前。 */
  rawName: string
  lists: readonly MemoList[]
}) {
  const t = useTranslations('memo.write')
  return (
    <div {...INSIDE}>
      {shown?.kind === 'shops' &&
        shown.shops.map((shop) => (
          <Candidate
            key={shop.shopDataId}
            pick={{ kind: 'shop', shop }}
            detailLabel={t('detailLabel', { name: shop.shopName })}
            {...actions}
          >
            <span className="memo-row-side">{shop.genre}</span>
            <span className="memo-row-main">
              <MemoRowText name={shop.shopName} row={{ listIds: [], area: shop.area }} lists={lists} />
            </span>
          </Candidate>
        ))}
      {shown?.kind === 'google' && (
        <>
          {shown.items.map((item) => (
            <Candidate
              key={item.placeId}
              pick={{ kind: 'google', googlePlaceId: item.placeId }}
              detailLabel={t('detailLabel', { name: item.mainText })}
              {...actions}
            >
              <span className="memo-row-side" />
              <span className="memo-row-main">
                <MemoRowText name={item.mainText} row={{ listIds: [], area: item.secondaryText }} lists={lists} />
              </span>
            </Candidate>
          ))}
          <MemoGoogleMark className="memo-w-google" />
        </>
      )}
      <Candidate pick={{ kind: 'raw' }} detailLabel={t('rawDetailLabel')} {...actions}>
        <span className="memo-row-side" />
        <span className="memo-row-main memo-w-raw">
          <span>{t('rawQuote', { name: rawName })}</span>
          <span>{t('rawAdd')}</span>
        </span>
      </Candidate>
    </div>
  )
}
