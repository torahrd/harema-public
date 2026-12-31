'use client'

import { useTranslations } from 'next-intl'
import { memo, useLayoutEffect, useRef } from 'react'
import { googleNamed, MEMO_MAP, type MemoList, type MemoPosition, type MemoRow } from '@harema/shared/memo'
import { MEMO_MAP_ROW_TOP, type MapView } from '@harema/shared/memo-map'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { ListRow } from '../list/list-row'
import { useSeenRows } from '../list/use-seen-rows'
import type { TempPick } from '../temp/temp-pick'
import { MemoGoogleMark } from '../ui/memo-google'

/** 箱の上の端のうち、行「徒歩圏内だけ」に隠れる分。 */
const TOP_INSET = MEMO_MAP.filterRow - MEMO_MAP.listGap
/** 箱の下の端のうち、下の帯に隠れる分(memo-map.css の `.mm-list`)。 */
const BOTTOM_INSET = 40

type MapRowsProps = {
  pageKey: string
  /** 読み上げの名前(タブの名前)。 */
  label: string
  /** この頁に出す店と並び(`mapShops` の答え)。null = まだ描かない。 */
  shops: readonly MemoRow[] | null
  lists: readonly MemoList[]
  /** 徒歩の字の元。 */
  from: MemoPosition | null
  selectedId: string | null
  /** 今の頁か。違う頁は押せず、Tab キーも入らない(焦点が入ると、頁が勝手に動く)。 */
  current: boolean
  /** 見えた行の店名を Google から取ってよいか。 */
  counting: boolean
  /** 控えから始める時の、縦の位置。 */
  startTop: number
  tops: MapView['tops']
  scroll: MapView['scroll']
  /** ジャンルか「徒歩圏内だけ」で絞っているか(空の文が替わる)。 */
  filtered: boolean
  onRow: (row: MemoRow) => void
  onGenre: (genre: string) => void
  onShowAll: () => void
  onLongPress: ((row: MemoRow) => void) | undefined
  /** 「店を選択」の間だけ。 */
  pick: TempPick | null
}

/** 地図の下の一覧の、1 頁。 */
export const MapRows = memo(function MapRows({
  pageKey,
  label,
  shops,
  lists,
  from,
  selectedId,
  current,
  counting,
  startTop,
  tops,
  scroll,
  filtered,
  onRow,
  onGenre,
  onShowAll,
  onLongPress,
  pick,
}: MapRowsProps) {
  const t = useTranslations('memo')
  const reduced = useReducedMotion()
  const bodyRef = useRef<HTMLDivElement>(null)
  const { rootRef, rowRef, seen } = useSeenRows({
    enabled: counting,
    topInset: TOP_INSET,
    bottomInset: BOTTOM_INSET,
  })

  // 命令は、描いた後の行の位置へ送る。初めて置いた時に在る命令は、もう済んだ物。
  const doneRef = useRef({ tops, scroll: scroll?.seq ?? 0, startTop: 0 })
  useLayoutEffect(() => {
    const page = bodyRef.current?.parentElement
    if (!page) return
    const done = doneRef.current
    if (shops !== null && done.startTop !== startTop) {
      done.startTop = startTop
      if (tops === done.tops) page.scrollTop = startTop
    }
    if (tops !== done.tops) {
      done.tops = tops
      page.scrollTo({ top: 0, behavior: 'instant' })
    }
    if (!current || scroll === null || scroll.seq === done.scroll) return
    let top = 0
    if (scroll.to === 'row') {
      const row = page.querySelector<HTMLElement>(`[data-row="${CSS.escape(scroll.id)}"]`)
      // 絞りを外した知らせが、まだ戻ってきていない。
      if (row === null) return
      top = row.offsetTop - MEMO_MAP_ROW_TOP
    }
    done.scroll = scroll.seq
    page.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
  }, [startTop, tops, scroll, current, shops, reduced])

  return (
    <section ref={rootRef} className="ml-page" data-page={pageKey} aria-label={label} inert={!current}>
      <div ref={bodyRef}>
        {shops?.map((row) => (
          <ListRow
            key={row.id}
            ref={row.shopName === null && row.googlePlaceId !== null ? rowRef(row.id) : undefined}
            row={row}
            lists={lists}
            visible={seen.has(row.id)}
            here={from}
            marked={row.id === selectedId}
            above={false}
            onOpen={onRow}
            onGenre={onGenre}
            onLongPress={onLongPress}
            picked={pick?.stateOf(row)}
            onPick={pick?.onToggle}
          />
        ))}
        {shops !== null && googleNamed(shops) && <MemoGoogleMark className="ml-google" />}
        {shops?.length === 0 && (
          <div className="ml-none">
            {filtered ? t('list.noMatch') : t('map.empty')}
            {filtered && (
              <>
                <br />
                <button type="button" className="ml-all memo-press" onClick={onShowAll}>
                  {t('list.showAll')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
})
