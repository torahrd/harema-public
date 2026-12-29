'use client'

import { useTranslations } from 'next-intl'
import type { MapToastVariant, SearchErrorVariant } from './types'
import { META } from '../text-styles'
import { JpText } from '../_ui/jp-text'
import { LIST_BULK_MAX } from '@harema/shared/constants'
import { asLines } from '@/i18n/lines'

/**
 * 上部トースト(design ④ 逐語)。2b 造形を踏襲しつつ、失敗は成功と記号で分ける ——
 * 成功が「素のチェック ✓ + 金(--accent)」なのに対し、失敗は「円で受けた記号(alert-circle)
 * + 茜(--akane-text)」。茜はアイコンの線のみで本文は fg-1 のまま(リンクトースト・M2 中止と
 * 同じ「茜は最小の記号」の原則)。器・定位置・タイマーは 3 種で共通。
 *
 * 文言は失敗 2 種で分ける。直前の操作が違うため —— 入力中(A: 候補の取得失敗)と選択後
 * (B: 詳細の取得失敗)で、尾が名指す次の一手が「検索」と「選び直し」に分かれる。骨格
 * 「〜ませんでした。」は共通。「失敗しました」は使わない(主語を道具に移し、道具が
 * できなかったと引き取る)。「いま、」は付けない(所有者 2026-10-23・11-04)。
 *
 * 位置決めは持たない。MapChrome の toastSlot が検索欄の下端 +9px にアンカーする(検索を
 * 開いていない間に位置情報バナーが出ていれば、バナー下端 +9px。所有者 2026-11-02 D13 案 C)
 * (design「定位置は 9px = チュームの縦リズムと同値」)。表示/タイマーは map-screen が持つ。
 */
// 文言は辞書(web.map.toast・web.saveSheet)。
// A · AUTOCOMPLETE(suggestions)= 候補の取得失敗 / B · FETCHFIELDS(details)= 詳細の取得失敗。
// 保存成功の 1 行(裁定文言)は失敗と違い、次の一手が無いので尾を持たない。

function isSearchError(variant: MapToastVariant): variant is SearchErrorVariant {
  return variant === 'suggestions' || variant === 'details'
}

/**
 * リストの失敗は検索の失敗と同じ器(茜の記号・alert)で、文だけ `web.lists` から読む。
 * 一括の状態の変更・削除の失敗(`bulk-error`)も同じ器で、文は `web.common.errorTryLater`(2 句)。
 */
function isListError(variant: MapToastVariant): boolean {
  return variant === 'list-error'
}

export function MapToast({
  variant,
  visible,
  onDismiss,
}: {
  variant: MapToastVariant
  visible: boolean
  onDismiss: () => void
}) {
  const t = useTranslations('web.map.toast')
  const sheet = useTranslations('web.saveSheet')
  const lists = useTranslations('web.lists')
  const common = useTranslations('web.common')
  const login = useTranslations('web.login')
  const [bulkBody = '', bulkTail = ''] = asLines(common.raw('errorTryLater'))
  const error = isSearchError(variant)
    ? { body: t(`${variant}Body`), tail: t(`${variant}Tail`) }
    : isListError(variant)
      ? { body: lists('toastErrorBody'), tail: lists('toastErrorTail') }
      : variant === 'bulk-error'
        ? { body: bulkBody, tail: bulkTail }
        : variant === 'bulk-limit'
          ? { body: lists('bulkLimit', { count: LIST_BULK_MAX }), tail: '' }
          : variant === 'session-ended'
            ? { body: login('sessionExpired'), tail: '' }
            : null
  const successMessage = error
    ? null
    : variant === 'list-added'
      ? lists('toastAdded')
      : variant === 'list-removed'
        ? lists('toastRemoved')
        : sheet(variant === 'save-created' ? 'toastCreated' : 'toastUpdated')

  return error ? (
    <ToastFrame tone="error" body={error.body} tail={error.tail} visible={visible} onDismiss={onDismiss} />
  ) : (
    <ToastFrame tone="done" body={successMessage ?? ''} visible={visible} onDismiss={onDismiss} />
  )
}

/** 知らせの器(成功 = 素のチェック・失敗 = 円で受けた記号)。文は呼ぶ側が辞書から渡す。 */
function ToastFrame({
  tone,
  body,
  tail = '',
  visible,
  onDismiss,
}: {
  tone: 'done' | 'error'
  body: string
  /** 失敗の次の一手(薄い字)。 */
  tail?: string
  visible: boolean
  onDismiss: () => void
}) {
  const error = tone === 'error'
  return (
    <div
      // 成功は割り込みではないので status。失敗は直前の操作の結果なので alert のまま。
      role={error ? 'alert' : 'status'}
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
        transition:
          'opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease)',
      }}
    >
      {/* 失敗 = alert-circle(円+!)。✕ は「誤り・拒絶」、雲は比喩過多 —— 円+! が「状態の報せ」
          として最小。成功 = 素のチェック ✓ を金で(spec §7)。線幅は 1.6 で揃える。 */}
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={error ? 'var(--akane-text)' : 'var(--accent)'}
        strokeWidth="1.6"
        strokeLinecap="round"
        style={{ flex: 'none', marginTop: 2 }}
      >
        {error ? (
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 8v4" />
            <path d="M12 16h.01" />
          </>
        ) : (
          <path d="M4 12.5l5 5L20 6.5" />
        )}
      </svg>
      <p
        style={{
          ...META,
          color: 'var(--fg-1)',
          margin: 0,
          textWrap: 'pretty',
        }}
      >
        {error ? (
          <>
            <JpText text={body} />
            {tail !== '' && (
              <>
                {' '}
                <span style={{ color: 'var(--fg-whisper)' }}><JpText text={tail} /></span>
              </>
            )}
          </>
        ) : (
          body
        )}
      </p>
    </div>
  )
}
