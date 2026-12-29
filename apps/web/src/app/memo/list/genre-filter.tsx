'use client'

import { useTranslations } from 'next-intl'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { MemoStroke } from '../ui/memo-stroke'
import { toggleGenre } from './list-model'
import './genre-filter.css'

/** 置き場所は使う側が決める(選ぶ一覧の上端と下端、印の横の位置)。 */
type Placed = { className?: string; style?: CSSProperties }

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ')

type GenreChipProps = Placed & {
  /** 1 つ以上。空の時は何も描かない。 */
  genres: readonly string[]
  /** 選ぶ一覧を開いているか。 */
  open: boolean
  onToggle: () => void
  onClear: () => void
}

/** 絞っている印。名前(2 つ以上は「ジャンル 2」)で選ぶ一覧を開閉し、× で全部外す。一覧と地図で共用。 */
export function GenreChip({ genres, open, onToggle, onClear, className, style }: GenreChipProps) {
  const t = useTranslations('memo.list')
  if (genres.length === 0) return null
  return (
    <div className={join('ml-chip', className)} style={style}>
      <button type="button" className="ml-ct-item memo-press" data-on="" aria-expanded={open} onClick={onToggle}>
        <span className="memo-name">{genres.length > 1 ? t('genreCount', { count: genres.length }) : genres[0]}</span>
      </button>
      <button type="button" className="ml-ct-clear memo-press" aria-label={t('genreClear')} onClick={onClear}>
        <MemoStroke name="close" />
      </button>
    </div>
  )
}

type GenrePickerProps = Placed & {
  /** 選べるジャンル(今のタブに出てくる物)。 */
  options: readonly string[]
  genres: readonly string[]
  /** 押すたびに、替わった後の全部を渡す(空 =「すべて」)。 */
  onChange: (genres: readonly string[]) => void
  /** 余白を押した時。 */
  onClose: () => void
  /** 「決定」を押した時。渡さなければ `onClose`。 */
  onDone?: () => void
}

/** ジャンルを選ぶ一覧。複数を選べて、「決定」で閉じる。一覧と地図で共用。 */
export function GenrePicker({ options, genres, onChange, onClose, onDone = onClose, className, style }: GenrePickerProps) {
  const t = useTranslations('memo')
  return (
    <PickerPanel label={t('list.genre')} onClose={onClose} className={className} style={style}>
      <button type="button" className="ml-dd-done memo-press" onClick={onDone}>
        {t('common.done')}
      </button>
      <button type="button" className="ml-dd-item memo-press" aria-pressed={genres.length === 0} onClick={() => onChange([])}>
        <span>{t('common.all')}</span>
      </button>
      {options.map((genre) => (
        <button
          key={genre}
          type="button"
          className="ml-dd-item memo-press"
          aria-pressed={genres.includes(genre)}
          onClick={() => onChange(toggleGenre(genres, genre))}
        >
          <span>{genre}</span>
        </button>
      ))}
    </PickerPanel>
  )
}

/** 選ぶ一覧の箱。並べ替えの一覧も使う。余白を押すと閉じる。 */
export function PickerPanel({
  label,
  onClose,
  className,
  style,
  children,
}: Placed & { label: string; onClose: () => void; children: ReactNode }) {
  const onBlank = (event: MouseEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest('button') !== null) return
    onClose()
  }
  return (
    <div className={join('ml-dd', className)} style={style} role="group" aria-label={label} onClick={onBlank}>
      {children}
    </div>
  )
}
