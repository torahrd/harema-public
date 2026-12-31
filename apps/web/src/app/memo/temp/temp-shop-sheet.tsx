'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { MEMO_MAX_LENGTH } from '@harema/shared/constants'
import { sanitizeSharedListMemo } from '@harema/shared/validations'
import { TempLines, TempSheet } from './temp-ui'

const cut = (text: string) => Array.from(text).slice(0, MEMO_MAX_LENGTH).join('')

/** 店を押した時の窓。この一時リストだけのメモを書く・一時リストから外す。送る前と送った後で同じ物を使う。 */
export function TempShopSheet({
  name,
  memo: start,
  savedMemo,
  busy,
  covered = false,
  onClose,
  onRemove,
  onDone,
}: {
  name: string
  memo: string
  /** 保存した店の普段のメモ。無い店・保存していない店・まだ読んでいない間は null。 */
  savedMemo: string | null
  busy: boolean
  /** 上に確かめの窓が出ているか。 */
  covered?: boolean
  onClose: () => void
  /** 最後の 1 店の時は渡さない(外せない)。 */
  onRemove: (() => void) | undefined
  onDone: (memo: string) => void
}) {
  const t = useTranslations('web.sharedList')
  const common = useTranslations('memo.common')
  const [memo, setMemo] = useState(start)
  return (
    <TempSheet label={name} busy={busy} covered={covered} onClose={onClose}>
      <bdi className="mt-sheet-name">{name}</bdi>
      <div className="mt-sheet-label">{t('detail.memoSheetLabel')}</div>
      <textarea
        className="mt-memo-field"
        aria-label={t('detail.memoSheetLabel')}
        rows={2}
        value={memo}
        readOnly={busy}
        onChange={(event) => setMemo(cut(event.target.value))}
      />
      <div className="mt-help">
        <TempLines text={t('detail.memoSheetHelp')} />
      </div>
      {savedMemo !== null && (
        <>
          <p className="mt-note mt-saved-memo">
            <bdi>{t('create.savedMemo', { memo: savedMemo })}</bdi>
          </p>
          <button
            type="button"
            className="mt-link mt-use-memo memo-press"
            disabled={busy}
            onClick={() => setMemo(cut(sanitizeSharedListMemo(savedMemo).trim()))}
          >
            {t('create.useSavedMemo')}
          </button>
        </>
      )}
      <div className="mt-actions" data-end={onRemove === undefined ? '' : undefined}>
        {onRemove !== undefined && (
          <button type="button" className="mt-sub memo-press" disabled={busy} onClick={onRemove}>
            {t('remove.button')}
          </button>
        )}
        <button
          type="button"
          className="memo-press"
          disabled={busy}
          aria-busy={busy}
          onClick={() => onDone(memo.trim() === '' ? '' : memo)}
        >
          {common('done')}
        </button>
      </div>
    </TempSheet>
  )
}
