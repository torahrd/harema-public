'use client'

import { useTranslations } from 'next-intl'
import { MEMO_PLUS, MEMO_SORTS, MEMO_STROKE_WIDTH, type MemoSort } from '@harema/shared/memo'
import { MemoStroke } from '../ui/memo-stroke'
import { GenreChip, PickerPanel } from './genre-filter'

export type ListMenu = 'genre' | 'sort'

type ListControlsProps = {
  /** 「＋」を開いているか。 */
  open: boolean
  onToggle: () => void
  menu: ListMenu | null
  /** 押した見出しの選ぶ一覧を開く(同じ物なら閉じる)。 */
  onMenu: (menu: ListMenu) => void
  genres: readonly string[]
  onClearGenres: () => void
  sort: MemoSort
  /** 下へ送って閉じている間は、見えず押せない(店名の上に重なるため)。 */
  hidden: boolean
}

/** 上のタブの下の「＋」と、「ジャンル」「新しい順」の見出し。 */
export function ListControls({
  open,
  onToggle,
  menu,
  onMenu,
  genres,
  onClearGenres,
  sort,
  hidden,
}: ListControlsProps) {
  const t = useTranslations('memo.list')
  const { size } = MEMO_PLUS
  return (
    <div className="ml-ct memo-enter-controls" data-solid={open || genres.length > 0 ? '' : undefined} data-hidden={hidden ? '' : undefined} inert={hidden}>
      <div className="ml-ct-side">
        {genres.length > 0 ? (
          <GenreChip genres={genres} open={menu === 'genre'} onToggle={() => onMenu('genre')} onClear={onClearGenres} />
        ) : (
          open && (
            <button
              type="button"
              className="ml-ct-item ml-ct-menu memo-press"
              aria-expanded={menu === 'genre'}
              onClick={() => onMenu('genre')}
            >
              {t('genre')}
              <MemoStroke name="down" />
            </button>
          )
        )}
      </div>
      <div className="ml-ct-main">
        {open && (
          <button
            type="button"
            className="ml-ct-item ml-ct-menu memo-press"
            aria-expanded={menu === 'sort'}
            onClick={() => onMenu('sort')}
          >
            {t(`sort.${sort}`)}
            <MemoStroke name="down" />
          </button>
        )}
      </div>
      <button
        type="button"
        className="ml-plus memo-press"
        aria-expanded={open}
        aria-label={open ? t('controlsHide') : t('controlsShow')}
        onClick={onToggle}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <path
            d={open ? 'M.5 6.5h12' : 'M.5 6.5h12M6.5.5v12'}
            fill="none"
            stroke="currentColor"
            strokeWidth={MEMO_STROKE_WIDTH}
          />
        </svg>
      </button>
    </div>
  )
}

type SortPickerProps = {
  sort: MemoSort
  /** 選ぶと閉じる(閉じるのは呼ばれた側)。 */
  onPick: (sort: MemoSort) => void
  onClose: () => void
}

/** 並べ替えを選ぶ一覧。 */
export function SortPicker({ sort, onPick, onClose }: SortPickerProps) {
  const t = useTranslations('memo.list')
  return (
    <PickerPanel label={t(`sort.${sort}`)} onClose={onClose}>
      {MEMO_SORTS.map((key) => (
        <button
          key={key}
          type="button"
          className="ml-dd-item ml-dd-main memo-press"
          aria-pressed={key === sort}
          onClick={() => onPick(key)}
        >
          <span>{t(`sort.${key}`)}</span>
        </button>
      ))}
    </PickerPanel>
  )
}
