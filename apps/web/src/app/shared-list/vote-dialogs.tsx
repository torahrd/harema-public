'use client'

import { useTranslations } from 'next-intl'
import { TempConfirm } from '../memo/temp/temp-ui'

type VoteDialogProps = {
  /** ニックネーム(保存する形)。 */
  name: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}

/** 投票先を変える確かめの窓。送っている間は 2 つのボタンとも押せない。 */
export function VoteChangeDialog({ name, pending, onCancel, onConfirm }: VoteDialogProps) {
  const t = useTranslations('web.sharedList.vote')
  return (
    <TempConfirm
      title={t('changeConfirmTitle')}
      body={t('changeConfirmBody', { name })}
      confirmLabel={t('changeConfirm')}
      pending={pending}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

/** 投票を取り消す確かめの窓。 */
export function VoteCancelDialog({ name, pending, onCancel, onConfirm }: VoteDialogProps) {
  const t = useTranslations('web.sharedList.vote')
  return (
    <TempConfirm
      title={t('cancelConfirmTitle')}
      body={t('cancelConfirmBody', { name })}
      confirmLabel={t('cancelConfirm')}
      pending={pending}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}
