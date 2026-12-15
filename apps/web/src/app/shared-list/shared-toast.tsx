'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { asLines } from '@/i18n/lines'
import { JpText } from '../_ui/jp-text'
import { META } from '../text-styles'

/**
 * 一時リストの知らせ(承認済みの画像 G-1・G-1c・G-3・G-4+5 の知らせ)。器は今の知らせ(`map/map-toast.tsx`)と同じ値
 * (地 `--surface`・枠 1px `--border`・角 `--radius-card`・余白 11px 18px・影 `--shadow-2`・字 META・成功は金のチェック・
 * 失敗は茜の円と「!」・2 行目は薄い字・押すと消える・4 秒で消える)。文は辞書の `web.sharedList` と今の鍵だけ(新しい文は作らない)。
 * `map-toast.tsx` の写し: そちらは配線のテストが文字を読むので、器の中身を抜き出して共有せず、同じ値でここに置く。
 * 置き場所(位置決め)は呼ぶ画面が持つ(一覧は札の段の下端 + 9px・見る画面・詳細は画面の上端)。
 */

export type SharedToastVariant =
  // 成功
  | 'shared-copied'
  | 'shared-added'
  | 'shared-removed'
  | 'shared-expiry-changed'
  | 'shared-updated'
  | 'shared-import-all-saved'
  | 'shared-voted'
  | 'shared-vote-changed'
  | 'shared-vote-cancelled'
  | { kind: 'shared-imported'; added: number; already: number }
  // 失敗
  | 'shared-copy-failed'
  | 'shared-count-limit'
  | 'shared-places-limit'
  | 'shared-change-gone'
  | 'shared-vote-limit'
  | 'shared-gone'
  | 'shared-vote-failed'
  | 'shared-error'

/** 知らせの変種か(一覧の画面は今の知らせの変種と混ぜて持つ)。 */
export function isSharedToastVariant(value: unknown): value is SharedToastVariant {
  return (typeof value === 'string' && value.startsWith('shared-')) || (typeof value === 'object' && value !== null && 'kind' in value)
}

/** 表示の時間。`map-toast` の出す側(map-screen・一覧)と同じ。 */
const TOAST_EXIT_MS = 240
const TOAST_VISIBLE_MS = 4000

/** 知らせの出し入れ(一覧・地図の画面が持つ物と同じ動き。入場は 1 フレーム後・4 秒で退場・押しても退場)。 */
export function useSharedToast() {
  const [toast, setToast] = useState<{ nonce: number; variant: SharedToastVariant } | null>(null)
  const [visible, setVisible] = useState(false)
  const exitTimerRef = useRef<number | null>(null)
  const show = useCallback((variant: SharedToastVariant) => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
    setToast((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, variant }))
  }, [])
  const dismiss = useCallback(() => {
    setVisible(false)
    if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current)
    exitTimerRef.current = window.setTimeout(() => {
      setToast(null)
      exitTimerRef.current = null
    }, TOAST_EXIT_MS)
  }, [])
  useEffect(() => {
    if (!toast) return
    const enterId = window.requestAnimationFrame(() => setVisible(true))
    const dismissId = window.setTimeout(dismiss, TOAST_VISIBLE_MS)
    return () => {
      window.cancelAnimationFrame(enterId)
      window.clearTimeout(dismissId)
    }
  }, [toast, dismiss])
  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current)
    },
    [],
  )
  return { toast, visible, show, dismiss }
}

/** 画面の上に置く知らせの枠(位置は上端 + 12px・押せるのは知らせだけ)。見る画面と詳細が使う。 */
export function SharedToastSlot({
  toast,
  visible,
  onDismiss,
}: {
  toast: { nonce: number; variant: SharedToastVariant } | null
  visible: boolean
  onDismiss: () => void
}) {
  if (!toast) return null
  return (
    <div
      style={{
        position: 'fixed',
        top: 'calc(12px + env(safe-area-inset-top))',
        left: 0,
        right: 0,
        zIndex: 60,
        display: 'flex',
        justifyContent: 'center',
        padding: '0 16px',
        pointerEvents: 'none',
      }}
    >
      <div style={{ pointerEvents: 'auto', maxWidth: '100%' }}>
        <SharedToast variant={toast.variant} visible={visible} onDismiss={onDismiss} />
      </div>
    </div>
  )
}

export function SharedToast({
  variant,
  visible,
  onDismiss,
}: {
  variant: SharedToastVariant
  visible: boolean
  onDismiss: () => void
}) {
  const t = useTranslations('web.sharedList')
  const lists = useTranslations('web.lists')
  const sheet = useTranslations('web.saveSheet')
  const common = useTranslations('web.common')
  const locale = useLocale()
  const tryLater = lists('toastErrorTail')
  const [errorBody = '', errorTail = ''] = asLines(common.raw('errorTryLater'))

  let message: { error: boolean; body: string; tail: string }
  if (typeof variant === 'object') {
    // まとめて保存の成功。既にある店が 1 件以上の時だけ、2 行目(薄い字)に「保存済みの {m} 件は変更していません。」。
    message = {
      error: false,
      body: t('notice.importSaved', { n: variant.added }),
      tail: variant.already > 0 ? t('notice.importAlready', { m: variant.already }) : '',
    }
  } else {
    switch (variant) {
      case 'shared-copied':
        message = { error: false, body: t('link.copied'), tail: '' }
        break
      case 'shared-added':
        message = { error: false, body: t('add.added'), tail: '' }
        break
      case 'shared-removed':
        message = { error: false, body: t('remove.removed'), tail: '' }
        break
      case 'shared-expiry-changed':
        message = { error: false, body: t('notice.expiryChanged'), tail: '' }
        break
      case 'shared-updated':
        message = { error: false, body: sheet('toastUpdated'), tail: '' }
        break
      case 'shared-import-all-saved':
        message = { error: false, body: t('notice.importAllSaved'), tail: '' }
        break
      case 'shared-voted':
        message = { error: false, body: t('vote.voted'), tail: '' }
        break
      case 'shared-vote-changed':
        message = { error: false, body: t('vote.changed'), tail: '' }
        break
      case 'shared-vote-cancelled':
        message = { error: false, body: t('vote.cancelled'), tail: '' }
        break
      case 'shared-copy-failed':
        message = { error: true, body: t('link.copyFailed'), tail: tryLater }
        break
      case 'shared-count-limit':
        // 2 行の文(「一時リストは 2 個まで作成できます。」「不要な一時リストを削除してください。」)。2 行目も同じ濃さの字。
        message = { error: true, body: asLines(t.raw('create.countLimit')).join(locale === 'ja' ? '' : ' '), tail: '' }
        break
      case 'shared-places-limit':
        message = { error: true, body: t('create.placesLimit'), tail: '' }
        break
      case 'shared-change-gone':
        message = { error: true, body: t('notice.changeFailed'), tail: t('notice.changeFailedGone') }
        break
      case 'shared-vote-limit':
        // 押した時に上限の 100 人だった(V-6-7 の 2)。
        message = { error: true, body: t('vote.fullToast'), tail: '' }
        break
      case 'shared-gone':
        message = { error: true, body: t('notice.gone'), tail: '' }
        break
      case 'shared-vote-failed':
        // 投票の画面の失敗は 1 文(V-6-w の 5)。ほかの画面の失敗(`shared-error`)は共通の 2 行のまま。
        message = { error: true, body: t('vote.failed'), tail: '' }
        break
      case 'shared-error':
        message = { error: true, body: errorBody, tail: errorTail }
        break
    }
  }

  return (
    <div
      // 成功は割り込みではないので status。失敗は直前の操作の結果なので alert(今の知らせと同じ)。
      role={message.error ? 'alert' : 'status'}
      onClick={onDismiss}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 9,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-card)',
        padding: '11px 18px',
        boxShadow: 'var(--shadow-2)',
        cursor: 'pointer',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(-8px)',
        transition: 'opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease)',
      }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={message.error ? 'var(--akane-text)' : 'var(--accent)'}
        strokeWidth="1.6"
        strokeLinecap="round"
        style={{ flex: 'none', marginTop: 2 }}
        aria-hidden="true"
      >
        {message.error ? (
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 8v4" />
            <path d="M12 16h.01" />
          </>
        ) : (
          <path d="M4 12.5l5 5L20 6.5" />
        )}
      </svg>
      <p style={{ ...META, color: 'var(--fg-1)', margin: 0, textWrap: 'pretty' }}>
        <JpText text={message.body} />
        {message.tail !== '' && (
          <>
            {' '}
            <span style={{ color: 'var(--fg-whisper)' }}>
              <JpText text={message.tail} />
            </span>
          </>
        )}
      </p>
    </div>
  )
}
