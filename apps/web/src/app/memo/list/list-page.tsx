'use client'

import { useTranslations } from 'next-intl'
import { memo, type MouseEvent, type ReactNode } from 'react'
import {
  MEMO_BAR,
  MEMO_ROW,
  MEMO_TABS,
  googleNamed,
  shownRows,
  type MemoGroups,
  type MemoList,
  type MemoPosition,
  type MemoRow,
  type MemoWriteAt,
} from '@harema/shared/memo'
import type { TempPick } from '../temp/temp-pick'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoIcon } from '../ui/memo-icon'
import { MemoStroke } from '../ui/memo-stroke'
import { slotAfter, writeAtFromPen, writeAtFromPoint, type RowBox } from './list-model'
import { ListRow } from './list-row'
import { useSeenRows } from './use-seen-rows'

/** 寄った時の、上のタブの帯の下端(安全域から。14 はタブの下の余白)。 */
const TABS_BOTTOM = MEMO_TABS.topTight + MEMO_TABS.height + 14

type ListPageProps = {
  pageKey: string
  /** 読み上げの名前(タブの名前)。 */
  label: string
  groups: MemoGroups
  lists: readonly MemoList[]
  /** 今の頁か。違う頁は押せず、Tab キーも入らない(焦点が入ると、頁が勝手に動く)。 */
  current: boolean
  /** 見えた行を数えてよいか(選ぶ一覧が開いている間は、行が全部その下に隠れる)。 */
  watching: boolean
  /** ジャンルか「徒歩圏内だけ」で絞っているか。 */
  filtered: boolean
  noThanksOpen: boolean
  here: MemoPosition | null
  markId: string | null
  /** 横に開いている店(広い画面だけ)。 */
  openedId: string | null
  /** 書いている所(今の頁だけ。ほかの頁は null)。 */
  write: MemoWriteAt | null
  writeSlot: ReactNode
  onScroll: (pageKey: string, page: HTMLElement) => void
  onOpenShop: (row: MemoRow) => void
  onGenre: (genre: string) => void
  onShowAll: () => void
  onToggleNoThanks: (pageKey: string, page: HTMLElement | null) => void
  onWrite: (at: MemoWriteAt) => void
  onLongPress?: (row: MemoRow) => void
  /** 「店を選択」の間だけ。行の全体が印の付け外しになり、書き始める余白とペンが無くなる。 */
  pick: TempPick | null
}

/** 横に並べた 1 頁(1 つのタブの一覧)。縦に送れる箱は、この 1 つだけ。 */
export const ListPage = memo(function ListPage({
  pageKey,
  label,
  groups,
  lists,
  current,
  watching,
  filtered,
  noThanksOpen,
  here,
  markId,
  openedId,
  write,
  writeSlot,
  onScroll,
  onOpenShop,
  onGenre,
  onShowAll,
  onToggleNoThanks,
  onWrite,
  onLongPress,
  pick,
}: ListPageProps) {
  const t = useTranslations('memo')
  const status = useTranslations('savedPlaceStatus')
  const { rootRef, rowRef, seen } = useSeenRows({
    enabled: watching,
    topInset: TABS_BOTTOM,
    bottomInset: MEMO_BAR.height,
  })
  const { want, again, noThanks } = groups
  const shown = shownRows(groups, noThanksOpen)
  // 書いている間は、別の所から書き始めない(書いた字が消える)。
  const start = (at: MemoWriteAt) => {
    if (write === null) onWrite(at)
  }
  const slotId = write === null ? null : slotAfter(shown, write)

  // 1 つの並びに平らに入れる。書く行は鍵で同じ物と分かるので、上の行が増えても作り直されない(字と焦点が残る)。
  const items: ReactNode[] = []
  let above = write !== null
  const addSlot = () => {
    items.push(<div key="write">{writeSlot}</div>)
    above = false
  }
  const addRows = (rows: readonly MemoRow[]) => {
    for (const row of rows) {
      items.push(
        <ListRow
          key={`row-${row.id}`}
          ref={row.shopName === null && row.googlePlaceId !== null ? rowRef(row.id) : undefined}
          row={row}
          lists={lists}
          visible={seen.has(row.id)}
          here={here}
          marked={row.id === markId}
          opened={row.id === openedId}
          above={above}
          onOpen={onOpenShop}
          onGenre={onGenre}
          // 書いている間に「店を選択」を重ねると、書いた字がその中に残る。
          onLongPress={write === null ? onLongPress : undefined}
          picked={pick?.stateOf(row)}
          onPick={pick?.onToggle}
        />,
      )
      if (write !== null && row.id === slotId) addSlot()
    }
  }
  if (write !== null && slotId === null) addSlot()
  if (filtered && write === null && want.length + again.length + noThanks.length === 0) {
    items.push(
      <div key="none" className="ml-none">
        {t('list.noMatch')}
        <br />
        <button type="button" className="ml-all memo-press" onClick={onShowAll}>
          {t('list.showAll')}
        </button>
      </div>,
    )
  }
  addRows(want)
  if (!filtered && pick === null) {
    items.push(
      <button
        key="pen"
        type="button"
        className="memo-row ml-pen memo-press"
        aria-label={t('common.write')}
        onClick={() => start(writeAtFromPen(want))}
      >
        <span className="memo-row-side" />
        <span className="memo-row-main">
          <MemoIcon name="pencil" size={MEMO_ROW.pencil} />
        </span>
      </button>,
    )
  }
  if (again.length > 0) {
    items.push(
      <div key="again" className="ml-heading" data-above={above ? '' : undefined}>
        {status('visit_again')}
      </div>,
    )
    addRows(again)
  }
  if (noThanks.length > 0) {
    items.push(
      <button
        key="noThanks"
        type="button"
        className="ml-heading ml-fold memo-press"
        data-above={above ? '' : undefined}
        aria-expanded={noThanksOpen}
        onClick={(event) => onToggleNoThanks(pageKey, event.currentTarget.closest<HTMLElement>('[data-page]'))}
      >
        {status('no_thanks')}
        <MemoStroke name="down" />
      </button>,
    )
    if (noThanksOpen) addRows(noThanks)
  }
  if (googleNamed(shown)) items.push(<MemoGoogleMark key="google" className="ml-google" />)

  /** 字でない所(余白)を押すと、その高さの行の下に書き始める。末尾の印の絵(`img`)は、押しても何も起きない。 */
  const onBlank = (event: MouseEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest('button, img') !== null) return
    const boxes: RowBox[] = []
    const byId = new Map(shown.map((row) => [row.id, row]))
    for (const element of event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')) {
      const row = byId.get(element.dataset.row ?? '')
      if (row === undefined) continue
      const { top, height } = element.getBoundingClientRect()
      boxes.push({ id: row.id, status: row.status, top, height })
    }
    start(writeAtFromPoint(boxes, event.clientY))
  }

  return (
    <section
      ref={rootRef}
      className="ml-page"
      data-page={pageKey}
      aria-label={label}
      inert={!current}
      onScroll={(event) => onScroll(pageKey, event.currentTarget)}
      onClick={pick === null ? onBlank : undefined}
    >
      {items}
    </section>
  )
})
