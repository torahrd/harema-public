'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { JpText } from '../../_ui/jp-text'
import { BODY, heading } from '../../text-styles'

/**
 * 一時リストの確かめの窓(「一時リストを削除しますか？」「一時リストから外しますか？」)。器は一覧の削除の確かめ(`lists/list-delete-dialog.tsx`)と
 * 同じ値(スクリム `--dlg-scrim`・角 `--radius-card`・影 `--dlg-shadow`・余白 24px 22px・ボタンは `.btn` 2 つ・実行する側は茜の字。投票先の変更だけ `danger={false}`)。
 * 外側を押すとキャンセル。`pending` の間は操作を受け付けない。重なりは `zBase`(スクリム = zBase・本体 = zBase + 1)。
 */
export function SharedConfirmDialog({
  zBase,
  title,
  body,
  confirmLabel,
  danger = true,
  pending,
  onCancel,
  onConfirm,
}: {
  zBase: number
  title: string
  /** 本文。配列なら、その並びを 1 文の句として描く(折れ目を文言の側が決める。`JpText` と同じ)。 */
  body: string | readonly string[]
  confirmLabel: string
  /** 実行する側の字を茜にする(既定)。削除・取り消しではない確かめ(投票先の変更)は false。 */
  danger?: boolean
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const common = useTranslations('web.common')
  const headingId = useId()
  const bodyId = useId()
  return (
    <>
      <div
        aria-hidden="true"
        onClick={() => {
          if (!pending) onCancel()
        }}
        style={{ position: 'absolute', inset: 0, zIndex: zBase, background: 'var(--dlg-scrim)' }}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={bodyId}
        data-testid="shared-confirm"
        style={{
          position: 'absolute',
          left: 24,
          right: 24,
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: zBase + 1,
          background: 'var(--surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-card)',
          padding: '24px 22px',
          boxShadow: 'var(--dlg-shadow)',
        }}
      >
        <h3 id={headingId} style={{ ...heading(20), color: 'var(--fg-1)', margin: '0 0 10px' }}>
          {title}
        </h3>
        <p id={bodyId} style={{ ...BODY, color: 'var(--fg-2)', margin: 0 }}>
          <JpText text={body} />
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={onCancel}
            style={{ flex: 1, justifyContent: 'center', cursor: pending ? 'default' : 'pointer' }}
          >
            {common('cancel')}
          </button>
          <button
            type="button"
            className="btn"
            data-testid="shared-confirm-ok"
            disabled={pending}
            aria-busy={pending}
            onClick={onConfirm}
            style={{ flex: 1, justifyContent: 'center', ...(danger ? { color: 'var(--akane-text)' } : null), cursor: pending ? 'default' : 'pointer' }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </>
  )
}
