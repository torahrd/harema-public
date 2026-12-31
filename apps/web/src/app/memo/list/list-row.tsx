'use client'

import { useTranslations } from 'next-intl'
import { memo, type Ref } from 'react'
import { distanceMeters, walkLabel, type MemoList, type MemoPosition, type MemoRow } from '@harema/shared/memo'
import { TempCheck } from '../temp/temp-ui'
import { startLongPress } from '../temp/use-long-press'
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
  /** 店の字を長押しした時(「店を選択」に入る)。入れない時は渡さない。 */
  onLongPress?: (row: MemoRow) => void
  /** 「店を選択」の間の印。`null` は、一時リストに入れられない店(丸を出さず、押せない)。渡さない時は、選んでいない。 */
  picked?: boolean | null
  /** 「店を選択」の間に、行を押した時。 */
  onPick?: (row: MemoRow) => void
  ref?: Ref<HTMLElement>
}

/** 一覧の 1 行。押して店を開くのは店名と場所の字の所だけ(残りは余白 = 書く)。「店を選択」の間は、行の全体が印の付け外しになる。 */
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
  onLongPress,
  picked,
  onPick,
  ref,
}: ListRowProps) {
  const t = useTranslations('memo')
  const failed = useTranslations('web.savedList')
  const { name, state } = useShopName(row, visible)
  const { genre } = row
  const walk = here === null || row.position === null ? null : walkLabel(distanceMeters(here, row.position))
  const text = (
    <MemoRowText
      name={
        state === 'loading' ? <span className="saved-skeleton-bar ml-wait" /> : (name ?? failed('detailsUnavailable'))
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
  )
  if (picked !== undefined) {
    const cells = (
      <>
        <span className="memo-row-side">
          <span className="memo-name">{genre}</span>
        </span>
        <span className="memo-row-main">{text}</span>
        {picked !== null && <TempCheck on={picked} />}
      </>
    )
    const className = 'memo-row ml-row mt-pick-row'
    return picked === null ? (
      <div ref={ref as Ref<HTMLDivElement>} className={className} data-row={row.id} data-status={row.status}>
        {cells}
      </div>
    ) : (
      <button
        ref={ref as Ref<HTMLButtonElement>}
        type="button"
        role="checkbox"
        aria-checked={picked}
        className={`${className} memo-press`}
        data-row={row.id}
        data-status={row.status}
        onClick={() => onPick?.(row)}
      >
        {cells}
      </button>
    )
  }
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
      <button
        type="button"
        className="memo-row-main ml-shop memo-press"
        onPointerDown={
          onLongPress === undefined ? undefined : (event) => startLongPress(event.nativeEvent, () => onLongPress(row))
        }
        onClick={() => onOpen(row)}
      >
        {text}
      </button>
    </div>
  )
})
