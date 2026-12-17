'use client'

import { useTranslations } from 'next-intl'
import { bulkActionsEnabled, type BulkBarButton } from '@/lib/lists/list-selection'
import { pickBarButton, type PickMode } from '@/lib/shared-lists/draft-flow'

/** 帯の器の値(縦 2 段の帯と、選ぶ形の 1 つのボタンの帯が同じ値を使う)。 */
const BAR_STYLE = {
  flex: 'none',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: '12px 20px 14px',
  borderTop: '1px solid var(--border)',
  background: 'var(--bg)',
} as const

/**
 * 一覧で「選ぶ」の間、画面の一番下に出る帯。縦に 2 段(段の間 10)。見ている所で出すボタンが変わる
 * (`bulkBarRows`: 「すべて」の上段は「リストに入れる」だけ・リストで絞っている時は「リストに入れる」「リストから外す」・
 * 下段は「状態を変える」「削除する」)。
 * 余白 12px 20px 14px・上の罫 1px `--border`・ボタンは `.btn` を段の中に横に(間 10・`flex: 1`・中央)。「削除する」だけ字が `--akane-text`。
 * 0 件の間と送信中(`busy`)は不透明度 0.5 で押せない。所有者の決定(2026-11-25 12:12 JST・harema#152)。
 */
export function BulkBar({
  rows,
  selectedCount,
  busy,
  onAdd,
  onRemove,
  onStatus,
  onDelete,
  onShare,
}: {
  rows: readonly (readonly BulkBarButton[])[]
  selectedCount: number
  busy: boolean
  onAdd: () => void
  onRemove: () => void
  onStatus: () => void
  onDelete: () => void
  /**
   * 一番上の 1 行「一時リストを作成する」(`shared_lists_open()` が真の人にだけ渡す。無い間は行ごと出さない)。ボタンの値は下の段と同じ。
   * 一時リストが既に 2 個ある時・21 件以上を選んでいる時の知らせは、押した後に呼ぶ側が出す(シートを開かない)。
   */
  onShare?: () => void
}) {
  const t = useTranslations('web.lists')
  const shared = useTranslations('web.sharedList')
  const common = useTranslations('web.saveSheet')
  const enabled = bulkActionsEnabled(selectedCount) && !busy
  const handlers: Record<BulkBarButton, () => void> = {
    add: onAdd,
    remove: onRemove,
    status: onStatus,
    delete: onDelete,
  }
  const labels: Record<BulkBarButton, string> = {
    add: t('bulkAdd'),
    remove: t('bulkRemove'),
    status: t('bulkStatus'),
    delete: common('deleteLabel'),
  }
  return (
    <div style={BAR_STYLE}>
      {onShare !== undefined && (
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn"
            data-testid="bulk-share"
            disabled={!enabled}
            onClick={onShare}
            style={{ flex: 1, justifyContent: 'center', ...(enabled ? null : { opacity: 0.5, cursor: 'default' }) }}
          >
            {shared('create.button')}
          </button>
        </div>
      )}
      {rows.map((row) => (
        <div key={row.join('-')} style={{ display: 'flex', gap: 10 }}>
          {row.map((button) => (
            <button
              key={button}
              type="button"
              className="btn"
              data-testid={`bulk-${button}`}
              disabled={!enabled}
              onClick={handlers[button]}
              style={{
                flex: 1,
                justifyContent: 'center',
                ...(button === 'delete' ? { color: 'var(--akane-text)' } : null),
                ...(enabled ? null : { opacity: 0.5, cursor: 'default' }),
              }}
            >
              {labels[button]}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * 保存した店の一覧の選ぶ形で、一時リストの下書きがある時の帯(単位 temp-list-unsaved・A3)。器は上の帯と同じ値で、ボタンを 1 つだけ置く
 * (値は下の段のボタンと同じ・押せない時は不透明度 0.5)。文は作る途中で 0 件「追加せずに一時リストを作成する」・n 件「{n} 件を追加して一時リストを作成する」、
 * 足す途中「一時リストに入れる」(0 件の間は押せない)。作る途中は 0 件でも押せる(店の無いシートを開き、「+ 店を検索して入れる」から入れる)。
 */
export function PickBar({
  mode,
  checkedCount,
  busy,
  onPress,
}: {
  mode: PickMode
  checkedCount: number
  busy: boolean
  onPress: () => void
}) {
  const shared = useTranslations('web.sharedList.pick')
  const button = pickBarButton(mode, checkedCount)
  const enabled = button.enabled && !busy
  return (
    <div style={BAR_STYLE}>
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          type="button"
          className="btn"
          data-testid="pick-bar-button"
          disabled={!enabled}
          onClick={onPress}
          style={{ flex: 1, justifyContent: 'center', ...(enabled ? null : { opacity: 0.5, cursor: 'default' }) }}
        >
          {shared(button.key, { n: button.n ?? 0 })}
        </button>
      </div>
    </div>
  )
}
