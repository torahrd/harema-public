'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { sharedListPath } from '@harema/shared/constants'
import { putPendingSharedListReturn } from '@/lib/shared-lists/pending-return'
import { importSharedList } from './actions'
import type { SharedToastVariant } from './shared-toast'

/**
 * 「まとめて保存する →」(見る画面の主のボタン・今の `.btn-hairline`)。ログインしていれば、店をまとめて自分の「行きたい」に保存する
 * (Google を呼ばない・専用のメモは写らない。Server Action `importSharedList`)。
 * ログインの有無で画面の中身を変えない(見る画面は `harema_session` を読まない)ので、押した時の結果で分ける:
 * 未ログイン(`unauthenticated`)→ 戻り先(この画面の道)を同じタブの `sessionStorage` に置いて `/login` へ(ログインの後、地図が戻り先へ送る)。
 * 結果の知らせ: 保存した件数(既にあった件数を 2 行目に)・すべて保存済み・見られなくなった・ほかの失敗。
 */
export function ImportButton({
  token,
  onToast,
  disabled = false,
}: {
  token: string
  onToast: (variant: SharedToastVariant) => void
  /** 投票の店を選んでいる間は押せない(薄くする。V-6-3 の 4)。 */
  disabled?: boolean
}) {
  const t = useTranslations('web.sharedList.view')
  const router = useRouter()
  const [pending, setPending] = useState(false)

  const press = async () => {
    if (pending || disabled) return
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
      if (result.reason === 'unauthenticated') {
        putPendingSharedListReturn(sharedListPath(token))
        router.push('/login')
        return
      }
      onToast(result.reason === 'unavailable' ? 'shared-gone' : 'shared-error')
    } catch {
      onToast('shared-error')
    } finally {
      setPending(false)
    }
  }

  return (
    <button
      type="button"
      className="btn-hairline"
      data-testid="import-button"
      disabled={pending || disabled}
      aria-busy={pending}
      onClick={() => void press()}
      style={pending || disabled ? { opacity: 0.5, cursor: 'default' } : undefined}
    >
      {t('saveAll')} {pending ? <span className="spinner" aria-hidden="true" /> : <span className="arrow">→</span>}
    </button>
  )
}
