'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { sharedListPath } from '@harema/shared/constants'
import { HOME_PATH } from '@/lib/home-path'
import { putPendingSharedListReturn } from '@/lib/shared-lists/pending-return'
import { TempConfirm } from '../memo/temp/temp-ui'
import { importSharedList } from './actions'
import type { SharedToastVariant } from './shared-toast'

/** 「まとめて保存する」。押すと、確かめの窓(`ImportConfirm`)が出る。 */
export function ImportButton({ onPress }: { onPress: () => void }) {
  const t = useTranslations('web.sharedList.view')
  return (
    <button
      type="button"
      className="mt-link memo-press"
      data-testid="import-button"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true })
        onPress()
      }}
    >
      {t('saveAll')}
    </button>
  )
}

/**
 * 「まとめて保存する」の確かめの窓。ログインしていれば、店をまとめて自分の「行きたい」に保存する
 * (Google を呼ばない・専用のメモは写らない。Server Action `importSharedList`)。
 * ログインの有無で画面の中身を変えない(見る画面は `harema_session` を読まない)ので、押した時の結果で分ける:
 * - 未ログイン → 戻り先(この画面の道)を同じタブの `sessionStorage` に置いて `/login` へ(ログインの後、メモのアプリが戻り先へ送る)。
 * - 今の改定に同意していない → 同じように戻り先を置いて `/memo` へ(改定のお知らせに同意した後、戻り先へ送る)。
 * 結果の知らせ: 保存した件数(既にあった件数を 2 行目に)・すべて保存済み・見られなくなった・ほかの失敗。
 */
export function ImportConfirm({
  token,
  count,
  onClose,
  onToast,
}: {
  token: string
  /** 店の数。 */
  count: number
  onClose: () => void
  onToast: (variant: SharedToastVariant) => void
}) {
  const t = useTranslations('web.sharedList.view')
  const save = useTranslations('web.saveSheet')
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)

  const confirm = async () => {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    try {
      const result = await importSharedList({ token })
      if (result.ok) {
        onToast(
          result.added === 0 && result.already > 0
            ? 'shared-import-all-saved'
            : { kind: 'shared-imported', added: result.added, already: result.already },
        )
        return
      }
      if (result.reason === 'unauthenticated' || result.reason === 'consent_required') {
        putPendingSharedListReturn(sharedListPath(token))
        if (result.reason === 'unauthenticated') router.push('/login')
        else router.push(HOME_PATH)
        return
      }
      onToast(result.reason === 'unavailable' ? 'shared-gone' : 'shared-error')
    } catch {
      onToast('shared-error')
    } finally {
      pendingRef.current = false
      setPending(false)
      onClose()
    }
  }

  return (
    <TempConfirm
      title={t('saveAll')}
      body={[t('saveAllCount', { n: count }), t('saveAllLogin')]}
      confirmLabel={save('ctaCreate')}
      pending={pending}
      onCancel={onClose}
      onConfirm={() => void confirm()}
    />
  )
}
