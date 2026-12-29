'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, type RefObject } from 'react'
import { useMemoWide } from '../use-memo-wide'
import './memo-shop.css'

/** 削除を確かめる窓。外を押しても閉じない。閉じると、焦点を `returnFocus` へ戻す。Esc は呼ぶ側が扱う。 */
export function ShopDelete({
  shopName,
  pending,
  onCancel,
  onConfirm,
  returnFocus,
}: {
  /** 空なら、名前の無い文を出す。 */
  shopName: string
  /** 送っている間。2 つとも押せない。 */
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const t = useTranslations('web.saveSheet')
  const common = useTranslations('web.common')
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const opener = returnFocus.current
    cancelRef.current?.focus()
    return () => opener?.focus({ preventScroll: true })
  }, [returnFocus])
  // 広い画面では、窓が出ている間、横の一覧と地図も押せなくする。
  const { onConfirming } = useMemoWide()
  useEffect(() => {
    onConfirming(true)
    return () => onConfirming(false)
  }, [onConfirming])

  return (
    <div className="memo-shop-confirm">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="memo-shop-confirm-title"
        aria-describedby="memo-shop-confirm-body"
        className="memo-shop-confirm-box"
      >
        <div id="memo-shop-confirm-title">{t('deleteConfirmTitle')}</div>
        <p id="memo-shop-confirm-body" className="memo-shop-confirm-body">
          {shopName === '' ? t('deleteConfirmBodyNoName') : t('deleteConfirmBody', { name: shopName })}
        </p>
        <div className="memo-shop-confirm-actions">
          <button
            ref={cancelRef}
            type="button"
            className="memo-shop-confirm-action memo-press"
            data-cancel=""
            disabled={pending}
            onClick={onCancel}
          >
            {common('cancel')}
          </button>
          <button
            type="button"
            className="memo-shop-confirm-action memo-press"
            disabled={pending}
            aria-busy={pending}
            onClick={onConfirm}
          >
            {t('deleteLabel')}
          </button>
        </div>
      </div>
    </div>
  )
}
