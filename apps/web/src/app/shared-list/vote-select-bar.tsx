'use client'

import { useTranslations } from 'next-intl'
import { JpText } from '../_ui/jp-text'
import { META } from '../text-styles'

/**
 * 店を 1 つ選ぶ間、画面の一番下に出る帯(V-6-3 の 2・3・V-6-5 の 2・3)。値は一覧の「選ぶ」の帯(`lists/bulk-bar.tsx`)と同じ:
 * 縦に並べて間 10・余白 12px 20px 14px・上の罫 1px `--border`・地 `--bg`・ボタンは `.btn` を横に(間 10・`flex: 1`・中央)。
 * 上に案内の 1 行(`--fg-2`・META)。右のボタンは、選ぶまでと送っている間は不透明度 0.5 で押せない(一覧の帯と同じ薄さ)。
 * 「キャンセル」で投票せずに普段の画面へ戻る(送っている間は押せない)。画面の幅いっぱいに固定する。
 */
export function VoteSelectBar({
  hint,
  confirmLabel,
  canConfirm,
  busy,
  onCancel,
  onConfirm,
}: {
  hint: string
  confirmLabel: string
  canConfirm: boolean
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const common = useTranslations('web.common')
  const enabled = canConfirm && !busy
  return (
    <div
      data-testid="vote-select-bar"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '12px 20px 14px',
        borderTop: '1px solid var(--border)',
        background: 'var(--bg)',
      }}
    >
      <p style={{ ...META, color: 'var(--fg-2)', margin: 0 }}>
        <JpText text={hint} />
      </p>
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          type="button"
          className="btn"
          data-testid="vote-select-cancel"
          disabled={busy}
          onClick={onCancel}
          style={{ flex: 1, justifyContent: 'center', ...(busy ? { opacity: 0.5, cursor: 'default' } : null) }}
        >
          {common('cancel')}
        </button>
        <button
          type="button"
          className="btn"
          data-testid="vote-select-confirm"
          disabled={!enabled}
          aria-busy={busy}
          onClick={onConfirm}
          style={{ flex: 1, justifyContent: 'center', ...(enabled ? null : { opacity: 0.5, cursor: 'default' }) }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  )
}
