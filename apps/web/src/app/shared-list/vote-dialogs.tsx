'use client'

import { useTranslations } from 'next-intl'
import { SharedConfirmDialog } from '../lists/shared/confirm-dialog'

/**
 * 投票の確認のモーダル(V-6-5・V-6-6)。器と 2 つのボタンは一時リストの確かめの窓(`SharedConfirmDialog`。リストの削除の確認と同じ値)。
 * - 投票先の変更(V-6-5 の 4): 右のボタンの字は赤にしない。本文は案 B(番号を入れない)。
 * - 投票の取り消し(V-6-6 の 1): 右のボタンの字は削除と同じ茜。
 * 「キャンセル」(`web.common.cancel`)は何も変えずに終わる(呼ぶ側が、モーダルとシートまたは選ぶ形を閉じる)。送っている間は 2 つのボタンとも押せない。
 * 名前はニックネームの保存する形(NFKC の後)。重なりは `zBase`(スクリム = zBase・本体 = zBase + 1)。
 */
export function VoteChangeDialog({
  zBase,
  name,
  pending,
  onCancel,
  onConfirm,
}: {
  zBase: number
  name: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useTranslations('web.sharedList.vote')
  // 承認済みの折り方(V-6-5 の案 B): 「〈名前〉」の投票先を / 選択した店に変更します。 — 「を」の後で折り、名前の途中・「」の後では折らない。
  const raw = t.raw('changeConfirmBody')
  const text = t('changeConfirmBody', { name })
  const cut = typeof raw === 'string' ? raw.indexOf('を', raw.indexOf('」')) : -1
  const tail = cut < 0 || typeof raw !== 'string' ? '' : raw.slice(cut + 1)
  const body = tail === '' ? text : [text.slice(0, text.length - tail.length), tail]
  return (
    <SharedConfirmDialog
      zBase={zBase}
      title={t('changeConfirmTitle')}
      body={body}
      confirmLabel={t('changeConfirm')}
      danger={false}
      pending={pending}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

export function VoteCancelDialog({
  zBase,
  name,
  pending,
  onCancel,
  onConfirm,
}: {
  zBase: number
  name: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useTranslations('web.sharedList.vote')
  return (
    <SharedConfirmDialog
      zBase={zBase}
      title={t('cancelConfirmTitle')}
      body={t('cancelConfirmBody', { name })}
      confirmLabel={t('cancelConfirm')}
      pending={pending}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}
