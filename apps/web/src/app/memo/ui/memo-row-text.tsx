import type { ReactNode } from 'react'
import { lineColors, type MemoList, type MemoRow } from '@harema/shared/memo'
import { MemoLine } from './memo-line'

/** 行の右の列の中身(店名・線・場所)。一覧・地図・候補が同じ組みで出す。`walk` は場所の右の徒歩の字。 */
export function MemoRowText({
  name,
  row,
  lists,
  walk,
}: {
  name: ReactNode
  row: Pick<MemoRow, 'listIds' | 'area'>
  lists: readonly MemoList[]
  walk?: string | null
}) {
  return (
    <>
      <span className="memo-name">{name}</span>
      <span className="memo-place">
        <MemoLine colors={lineColors(row.listIds, lists)} />
        <span className="memo-place-text">{row.area ?? ''}</span>
        {walk !== undefined && walk !== null && <span className="memo-place-walk">{walk}</span>}
      </span>
    </>
  )
}
