'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react'
import { matchLocale } from '@harema/shared/i18n'
import { formatTempDate } from '@harema/shared/memo'
import { jpLines } from '../../_ui/jp-lines'
import { useMemoWide } from '../use-memo-wide'
import '../shop/memo-shop.css'
import './temp.css'

/**
 * 一時リストの、作る人の画面と受け取った人の画面(`/s/<token>`)が共に使う部品(丸・シート・確かめの窓・日時と票の字)。
 * 受け取った人の画面は Google の地図と店の API を呼ばないので、ここから地図の SDK と店名を引く部品を import しない。
 */

/** 印の丸。押せる物は、包む側(行)に付ける。 */
export function TempCheck({ on, square = false }: { on: boolean; square?: boolean }) {
  return (
    <span className="mt-check" data-on={on ? '' : undefined} data-square={square ? '' : undefined} aria-hidden="true">
      {on && (
        <svg width="12" height="9" viewBox="0 0 12 9">
          <path d="M1 4.5 4.4 7.8 11 1" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )}
    </span>
  )
}

const PARTICLE = new Set('とにをはがでのへもたる')
const WORD_START = /[\p{Script=Han}\p{Script=Katakana}「A-Za-z]/u

/** 句を、助詞などの平仮名の後に漢字・片仮名・「・英字が続く所で切る。つなぐと元の句。 */
export function jpPieces(phrase: string): string[] {
  const pieces: string[] = []
  let current = ''
  let last = ''
  for (const ch of phrase) {
    if (PARTICLE.has(last) && WORD_START.test(ch)) {
      pieces.push(current)
      current = ''
    }
    current += ch
    last = ch
  }
  return current === '' ? pieces : [...pieces, current]
}

/** 文ごとに改行する。1 文が長い時は句読点の後で、句も長い時は助詞などの後で折れる。 */
export function TempLines({ text }: { text: string | readonly string[] }) {
  // 英語の文に入る日本語の店名は切らない。
  const ja = matchLocale([useLocale()]) === 'ja'
  return (typeof text === 'string' ? [text] : text).flatMap(jpLines).map((phrases, at) => (
    <span key={at} className="mt-line">
      {phrases.map((phrase, part) => (
        <span key={part}>{ja ? jpPieces(phrase).map((piece, i) => <span key={i}>{piece}</span>) : phrase}</span>
      ))}
    </span>
  ))
}

/** 出ているシートと窓(後ろの物ほど上)。Escape と「押せなくする」は、一番上の物だけが決める。 */
const shown: symbol[] = []

/**
 * シートと窓に共通の働き。出たら焦点を受け、閉じたら開いた物へ返す。Escape で閉じる(外枠より先に受けて、下の画面まで閉じない)。
 * 広い画面では、出ている間、横の一覧と地図も押せなくする。
 */
function useOver(onEscape: () => void, takeFocus: () => void): void {
  const { onConfirming } = useMemoWide()
  const escapeRef = useRef(onEscape)
  useEffect(() => {
    escapeRef.current = onEscape
  }, [onEscape])
  const focusRef = useRef(takeFocus)
  useEffect(() => {
    const me = Symbol('over')
    shown.push(me)
    onConfirming(true)
    const opener = document.activeElement
    focusRef.current()
    // 指やマウスで閉じた時は、返した焦点に枠を出さない(Safari は、窓で字を書いた後だと出す)。
    let pointed = false
    const onPointer = () => {
      pointed = true
    }
    const onKey = (event: KeyboardEvent) => {
      pointed = false
      // Safari は変換を取り消す Escape を keyCode 229 で送る。
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || shown.at(-1) !== me) return
      event.preventDefault()
      event.stopImmediatePropagation()
      escapeRef.current()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    window.addEventListener('pointerdown', onPointer, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true })
      window.removeEventListener('pointerdown', onPointer, { capture: true })
      const how: FocusOptions & { focusVisible?: boolean } = { preventScroll: true, ...(pointed ? { focusVisible: false } : {}) }
      shown.splice(shown.indexOf(me), 1)
      onConfirming(shown.length > 0)
      // 後ろの画面の `inert` が外れてから返す。
      window.setTimeout(() => {
        const active = document.activeElement
        if (opener instanceof HTMLElement && opener.isConnected && (active === null || active === document.body)) {
          opener.focus(how)
        }
      }, 0)
    }
  }, [onConfirming])
}

/**
 * シートの置き方。`keyboard` は下でキーボードに隠れる高さ、`hidden` は上へずれて見えない高さ、`lift` はキーボードが出ている間だけ足す余白。
 * iOS 26 の Safari は、キーボードが出ると `innerHeight` も縮むので、`innerHeight` と `offsetTop` を使わず、シートの親の矩形と見えている範囲を比べる。
 * また、見えている範囲の下の端の近くの押しは、キーボードを閉じるだけでページへ渡さないので、余白でボタンを上へ出す。
 */
export function sheetRoom(
  box: { top: number; bottom: number },
  scrollY: number,
  clientHeight: number,
  { height, pageTop, scale }: Pick<VisualViewport, 'height' | 'pageTop' | 'scale'>,
): { keyboard: number; lift: number; hidden: number } {
  const top = pageTop - scrollY
  // 拡大しただけの時は 0 のまま(1 は端数)。
  const shrunk = clientHeight - height * scale
  const open = shrunk > 100
  return {
    keyboard: shrunk > 1 ? Math.max(0, Math.round(box.bottom - top - height)) : 0,
    lift: open ? 44 : 0,
    hidden: open ? Math.max(0, Math.round(top - box.top)) : 0,
  }
}

/** 下から出るシート。外か Escape で閉じる。キーボードが出ている間は、中身をその上に置く。 */
export function TempSheet({
  label,
  busy = false,
  covered = false,
  onClose,
  children,
}: {
  label: string
  /** 送っている間は閉じない。 */
  busy?: boolean
  /** 上に確かめの窓が出ているか。 */
  covered?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => {
    if (!busy) onClose()
  }, [busy, onClose])
  useOver(close, () => ref.current?.focus({ preventScroll: true }))
  useEffect(() => {
    const viewport = window.visualViewport
    if (viewport === null) return
    const place = () => {
      const sheet = ref.current
      const box = sheet?.parentElement?.getBoundingClientRect()
      if (!sheet || box === undefined) return
      const room = sheetRoom(box, window.scrollY, document.documentElement.clientHeight, viewport)
      sheet.style.setProperty('--mt-keyboard', `${room.keyboard}px`)
      sheet.style.setProperty('--mt-lift', `${room.lift}px`)
      sheet.style.setProperty('--mt-hidden', `${room.hidden}px`)
    }
    place()
    viewport.addEventListener('resize', place)
    viewport.addEventListener('scroll', place)
    window.addEventListener('scroll', place)
    return () => {
      viewport.removeEventListener('resize', place)
      viewport.removeEventListener('scroll', place)
      window.removeEventListener('scroll', place)
    }
  }, [])
  return (
    <div className="mt-top" inert={covered}>
      <div className="mt-veil" aria-hidden="true" onClick={close} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className="mt-sheet">
        {children}
      </div>
    </div>
  )
}

/** 確かめの窓。形はメモの店を消す窓(`shop-delete.tsx`)と同じ。 */
export function TempConfirm({
  title,
  body,
  confirmLabel,
  pending,
  onCancel,
  onConfirm,
}: {
  /** 句の配列は、幅が足りない時に句の間で折れる。 */
  title: string | readonly string[]
  /** 文の配列は、行ごとに出す。 */
  body: string | readonly string[]
  confirmLabel: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const common = useTranslations('web.common')
  const titleId = useId()
  const bodyId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  useOver(
    () => {
      if (!pending) onCancel()
    },
    () => cancelRef.current?.focus(),
  )
  return (
    <div className="mt-top">
      <div className="memo-shop-confirm">
        <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId} className="memo-shop-confirm-box">
          <div id={titleId}>
            {typeof title === 'string'
              ? title
              : title.map((phrase) => (
                  <span key={phrase} className="mt-phrase">
                    {phrase}
                  </span>
                ))}
          </div>
          <p id={bodyId} className="memo-shop-confirm-body">
            <TempLines text={body} />
          </p>
          <div className="memo-shop-confirm-actions">
            <button
              ref={cancelRef}
              type="button"
              className="memo-shop-confirm-action memo-press"
              data-cancel=""
              disabled={pending}
              onClick={onCancel}
            >
              {common('cancel')}
            </button>
            <button
              type="button"
              className="memo-shop-confirm-action memo-press"
              disabled={pending}
              aria-busy={pending}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** 期限の字。`date` は「1月28日 20:00」、`until` は「1月28日 20:00 まで」。 */
export function useTempDate(): { date: (value: string | number) => string; until: (value: string | number) => string } {
  const t = useTranslations('web.sharedList.temp')
  const locale = matchLocale([useLocale()])
  const date = (value: string | number) => formatTempDate(value, locale, (parts) => t('date', { ...parts }))
  return { date, until: (value) => t('until', { date: date(value) }) }
}

/** 票の字(「3票 aki・まみ」)。 */
export function useTempVotes(): (votes: number, voters: readonly string[]) => string {
  const t = useTranslations('web.sharedList.temp')
  return (votes, voters) =>
    voters.length === 0 ? t('votes', { n: votes }) : t('votesNamed', { n: votes, names: voters.join(t('nameSeparator')) })
}

