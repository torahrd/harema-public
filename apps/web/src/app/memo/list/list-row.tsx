'use client'

import { useTranslations } from 'next-intl'
import { memo, type Ref } from 'react'
import { distanceMeters, walkLabel, type MemoList, type MemoPosition, type MemoRow } from '@harema/shared/memo'
import { MemoRowText } from '../ui/memo-row-text'
import { useShopName } from '../ui/shop-names'

type ListRowProps = {
  row: MemoRow
  lists: readonly MemoList[]
  /** 店名を Google から取ってよいか(見えた行だけ)。 */
  visible: boolean
  /** 徒歩の字を出す時の、今いる所。 */
  here: MemoPosition | null
  /** 書いたばかりの店の、字の左の縦棒。 */
  marked: boolean
  /** 横に開いている店の縦棒(広い画面だけ。消えない)。 */
  opened?: boolean
  /** 書く行より上に在るか。 */
  above: boolean
  onOpen: (row: MemoRow) => void
  onGenre: (genre: string) => void
  ref?: Ref<HTMLElement>
}

/** 一覧の 1 行。押して店を開くのは店名と場所の字の所だけ(残りは余白 = 書く)。 */
export const ListRow = memo(function ListRow({
  row,
  lists,
  visible,
  here,
  marked,
  opened = false,
  above,
  onOpen,
  onGenre,
  ref,
}: ListRowProps) {
  const t = useTranslations('memo')
  const failed = useTranslations('web.savedList')
  const { name, state } = useShopName(row, visible)
  const { genre } = row
  const walk = here === null || row.position === null ? null : walkLabel(distanceMeters(here, row.position))
  return (
    <div
      ref={ref as Ref<HTMLDivElement>}
      className="memo-row ml-row"
      data-row={row.id}
      data-status={row.status}
      data-mark={opened ? 'open' : marked ? '' : undefined}
      data-above={above ? '' : undefined}
    >
      {genre === null || genre === '' ? (
        <span className="memo-row-side" />
      ) : (
        <button
          type="button"
          className="memo-row-side ml-genre memo-press"
          aria-label={t('list.genreOnly', { genre })}
          onClick={() => onGenre(genre)}
        >
          <span className="memo-name">{genre}</span>
        </button>
      )}
      <button type="button" className="memo-row-main ml-shop memo-press" onClick={() => onOpen(row)}>
        <MemoRowText
          name={
            state === 'loading' ? (
              <span className="saved-skeleton-bar ml-wait" />
            ) : (
              (name ?? failed('detailsUnavailable'))
            )
          }
          row={row}
          lists={lists}
          walk={
            walk === null
              ? null
              : walk.kind === 'walk'
                ? t('common.walk', { minutes: walk.minutes })
                : t('common.km', { km: walk.km })
          }
        />
      </button>
    </div>
  )
})
