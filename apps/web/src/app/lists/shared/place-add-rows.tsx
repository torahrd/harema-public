'use client'

import { useTranslations } from 'next-intl'
import { ROW_STYLE } from '../list-sheet'

/**
 * 作成するシートと一時リストの詳細の、店の段(と Google のロゴ)の後に置く 2 行「+ 保存した店から選ぶ」「+ 店を検索して入れる」(A2)。
 * 値は「リスト」の画面の「+ 新しいリスト」の行と同じ(`ROW_STYLE`・左に幅 28 の「+」・右に「→」)。出すのは入口の門(`searchOpen`)が真の時だけ(呼ぶ側が決める)。
 */
const ARROW = '→'

export function PlaceAddRows({
  onPickSaved,
  onSearch,
  disabled = false,
}: {
  onPickSaved: () => void
  onSearch: () => void
  disabled?: boolean
}) {
  const t = useTranslations('web.sharedList.create')
  const rows = [
    { testId: 'shared-add-pick-saved', label: t('pickSaved'), onPress: onPickSaved },
    { testId: 'shared-add-search', label: t('searchAdd'), onPress: onSearch },
  ]
  return (
    <div data-testid="shared-add-rows" style={{ marginTop: 14 }}>
      {rows.map((row) => (
        <button
          key={row.testId}
          type="button"
          data-testid={row.testId}
          disabled={disabled}
          onClick={row.onPress}
          style={{ ...ROW_STYLE, justifyContent: 'space-between' }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span aria-hidden style={{ flex: 'none', width: 28, textAlign: 'center' }}>
              +
            </span>
            <span>{row.label}</span>
          </span>
          <span aria-hidden>{ARROW}</span>
        </button>
      ))}
    </div>
  )
}
