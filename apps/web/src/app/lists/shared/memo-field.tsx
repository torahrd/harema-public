'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { MEMO_MAX_LENGTH } from '@harema/shared/constants'
import { sanitizeSharedListMemo } from '@harema/shared/validations'
import { META } from '../../text-styles'
import { SMALL_BUTTON_STYLE, memoFieldStyle } from './field-style'

/**
 * 一時リスト専用のメモの欄(作るシートの店ごとの欄・詳細のメモのシート)。欄は保存のシートのメモの欄と同じ値(高さ 67・500 字まで)。
 * 欄が空で、保存した店のメモがある時だけ、その文を薄い灰色(13px)で出し、右に小さなボタン「このメモを使う」(一覧の頭の「選ぶ」と同じ値)。
 * 押すと欄に入る(文字を除き(`sanitizeSharedListMemo`)・前後の空白を除き・500 字まで)。欄に字がある間・保存した店のメモが無い店には出さない。
 * 普段のメモは書き換えない(専用のメモの欄に写すだけ)。
 */
export function MemoField({
  id,
  value,
  onChange,
  savedMemo,
  disabled = false,
  ariaLabel,
}: {
  id: string
  value: string
  onChange: (next: string) => void
  savedMemo: string | null
  disabled?: boolean
  ariaLabel: string
}) {
  const t = useTranslations('web.sharedList.create')
  const [focused, setFocused] = useState(false)
  const showSaved = savedMemo !== null && value === ''
  return (
    <div>
      <textarea
        id={id}
        className="sheet-field"
        aria-label={ariaLabel}
        data-testid="shared-memo-field"
        value={value}
        disabled={disabled}
        placeholder={t('memoPlaceholder')}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => onChange([...event.target.value].slice(0, MEMO_MAX_LENGTH).join(''))}
        style={memoFieldStyle(focused)}
      />
      {showSaved && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8 }}>
          <p
            data-testid="saved-memo"
            style={{ ...META, color: 'var(--fg-3)', margin: 0, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
          >
            {t('savedMemo', { memo: savedMemo })}
          </p>
          <button
            type="button"
            data-testid="use-saved-memo"
            disabled={disabled}
            onClick={() => onChange([...sanitizeSharedListMemo(savedMemo).trim()].slice(0, MEMO_MAX_LENGTH).join(''))}
            style={SMALL_BUTTON_STYLE}
          >
            {t('useSavedMemo')}
          </button>
        </div>
      )}
    </div>
  )
}
