'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { CSSProperties, ReactNode, Ref } from 'react'
import { FullViewportShell } from '@/app/full-viewport-shell'
import { asLines } from '@/i18n/lines'
import { HOME_PATH } from '@/lib/home-path'
import type { ImportText } from '@/lib/place-import/messages'
import type { TargetFace } from '@/lib/place-import/target'
import { JpText } from '../_ui/jp-text'
import { PIN_OUTLINE_PATH } from '../map/pin'
import { useMemoBack } from '../memo/memo-keep'
import { META, NUM, heading } from '../text-styles'

/**
 * 取り込みの画面の部品(harema#119)。見た目は、採られた 5 画面(2026-12-27 02:24 JST)の値。
 * 頭(高さ 52)・本体(縦に流れる)・下の帯(主のボタン)の 3 段は、どの段でも同じ。色は CSS の変数だけ。
 */

const ELLIPSE_24: CSSProperties = { flex: 'none', width: 24, height: 24, borderRadius: 'var(--radius-chip)' }

/** 済みの印の中のチェック(12)。丸 24 の真ん中に置く。 */
function CheckGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', margin: 6 }}
    >
      <path d="M2.2 6.4l2.6 2.6 5-5.6" />
    </svg>
  )
}

/** 済みの印(進みの済んだ段と、取り込んだ後の行)。 */
export function DoneMark() {
  return (
    <span aria-hidden="true" style={{ ...ELLIPSE_24, background: 'var(--fg-1)', color: 'var(--bg)' }}>
      <CheckGlyph />
    </span>
  )
}

/** 番号の丸(一時リストの店の番号の丸と同じ形)。 */
export function NumberMark({ n, on = false, style }: { n: number; on?: boolean; style?: CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      style={{
        ...NUM,
        ...ELLIPSE_24,
        background: on ? 'var(--fg-1)' : 'var(--bg-sunken)',
        color: on ? 'var(--bg)' : 'var(--fg-1)',
        fontSize: 12,
        lineHeight: '24px',
        textAlign: 'center',
        ...style,
      }}
    >
      {n}
    </span>
  )
}

/** 進み。追加先を選ばない人(リストと一時リストの門が両方閉じている)は 2 段。 */
function Steps({ now, hasTarget }: { now: 1 | 2 | 3; hasTarget: boolean }) {
  const t = useTranslations('web.placeImport.steps')
  const names = [t('file'), t('places'), ...(hasTarget ? [t('target')] : [])]
  return (
    <ol
      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, margin: 0, padding: 0, listStyle: 'none' }}
    >
      {names.map((name, index) => {
        const step = index + 1
        const current = step === now
        return [
          index > 0 && (
            <li
              key={`${name}-line`}
              aria-hidden="true"
              style={{ flex: 1, height: 1, background: step <= now ? 'var(--fg-1)' : 'var(--border)' }}
            />
          ),
          <li key={name} aria-current={current ? 'step' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {step < now ? (
              <DoneMark />
            ) : (
              <NumberMark n={step} on={current} style={{ fontWeight: 700, ...(current ? null : { color: 'var(--fg-muted)' }) }} />
            )}
            <span style={{ ...META, fontWeight: current ? 700 : 400, color: current ? 'var(--fg-1)' : 'var(--fg-muted)' }}>
              {name}
            </span>
          </li>,
        ]
      })}
    </ol>
  )
}

const BACK_BOX: CSSProperties = {
  flex: 'none',
  width: 36,
  height: 36,
  boxSizing: 'border-box',
  padding: 0,
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-control)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--surface)',
  cursor: 'pointer',
}

function BackGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--fg-1)"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  )
}

/** 1 つ前の段へ戻る。`label` は読み上げだけに使う、戻る先の画面の題。 */
export type ImportBack = { label: string; onBack: () => void }

/**
 * 画面の枠。`now` = 進みの今の段(無ければ、進みの代わりに画面の名前)・`back` が無ければ、戻る先は最初の画面。
 * `foot` = 下の帯・`overlay` = 上に重ねる窓。
 */
export function ImportFrame({
  now,
  hasTarget = true,
  back,
  title,
  titleMargin,
  bodyRef,
  foot,
  overlay,
  covered = false,
  children,
}: {
  now?: 1 | 2 | 3
  hasTarget?: boolean
  back?: ImportBack
  title: string
  titleMargin: string
  bodyRef?: Ref<HTMLDivElement>
  foot?: ReactNode
  overlay?: ReactNode
  /** 窓が開いている間、後ろの画面を操作できなくする(キーボードでも)。 */
  covered?: boolean
  children: ReactNode
}) {
  const t = useTranslations('web.placeImport')
  const detail = useTranslations('web.placeDetail')
  const memoBack = useMemoBack(useRouter())
  return (
    <FullViewportShell>
      <div inert={covered} style={{ display: 'contents' }}>
        <header style={{ flex: 'none', height: 52, display: 'flex', alignItems: 'center', gap: 16, padding: '0 20px 0 16px' }}>
          {back === undefined ? (
            <Link
              href={HOME_PATH}
              aria-label={memoBack.label ?? detail('backLabel')}
              onClick={memoBack.onClick}
              style={BACK_BOX}
            >
              <BackGlyph />
            </Link>
          ) : (
            <button type="button" aria-label={back.label} onClick={back.onBack} style={BACK_BOX}>
              <BackGlyph />
            </button>
          )}
          {now === undefined ? (
            <span style={{ ...META, color: 'var(--fg-2)' }}>{t('title')}</span>
          ) : (
            <Steps now={now} hasTarget={hasTarget} />
          )}
        </header>
        <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 20px 20px' }}>
          <h1 aria-live={now === undefined ? 'polite' : undefined} style={{ ...heading(24), color: 'var(--fg-1)', margin: titleMargin }}>
            <JpText text={title} />
          </h1>
          {children}
        </div>
        {foot}
      </div>
      {overlay}
    </FullViewportShell>
  )
}

/** 下の帯と、主のボタン(いつも同じ場所に 1 つ)。 */
export function ImportFoot({
  label,
  onPress,
  disabled = false,
  busy = false,
  children,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  children?: ReactNode
}) {
  return (
    <div
      className="qs"
      style={{
        flex: 'none',
        boxSizing: 'border-box',
        padding: '12px 20px 14px',
        borderTop: '1px solid var(--border)',
        background: 'var(--bg)',
      }}
    >
      {children}
      <button
        type="button"
        className="qs-btn qs-btn-p"
        data-testid="import-main"
        disabled={disabled || busy}
        aria-busy={busy}
        onClick={onPress}
      >
        {label}
      </button>
    </div>
  )
}

/** 小さい字の 1 文(1 行目から左に揃える)。 */
export function Note({ text, style }: { text: string; style?: CSSProperties }) {
  return (
    <p style={{ ...META, color: 'var(--fg-2)', margin: 0, overflowWrap: 'anywhere', ...style }}>
      <JpText text={text} />
    </p>
  )
}

/** 題の下の 1 文(取り込み中・取り込んだ後・応答だけが切れた時)。 */
export function Lead({ text }: { text: string }) {
  return <Note text={text} style={{ color: 'var(--fg-1)', fontSize: 16, lineHeight: '26px' }} />
}

/** 下の帯の、ボタンの上の文。`error` は赤い字で、出た時に読み上げる。 */
export function FootNotes({ notes = [], error = [] }: { notes?: readonly string[]; error?: readonly string[] }) {
  if (notes.length === 0 && error.length === 0) return null
  return (
    <div style={{ margin: '0 0 10px' }}>
      {notes.map((note) => (
        <Note key={note} text={note} />
      ))}
      {error.length > 0 && (
        <div role="alert" data-testid="import-error">
          {error.map((line) => (
            <Note key={line} text={line} style={{ color: 'var(--akane-text)' }} />
          ))}
        </div>
      )}
    </div>
  )
}

/** `lib/place-import/messages.ts` が選んだ文を、辞書から引く。1 つの鍵が 2 文の並びの物も在るので、並びで返す。 */
export function useImportTexts(): (texts: readonly ImportText[]) => string[] {
  const t = useTranslations('web')
  return (texts) =>
    texts.flatMap(({ key, values }) => {
      const raw: unknown = t.raw(key)
      return Array.isArray(raw) ? asLines(raw) : [t(key, values)]
    })
}

// ---- 絵(地図・リスト・リンク。Google の地図の絵は使わない) ----

/** 「行きたい」のピン。x・y はとがった先の位置。 */
function WantPin({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x - 12 * scale} ${y - 28.6 * scale}) scale(${scale})`}>
      <path d={PIN_OUTLINE_PATH} fill="var(--pin-want-fill)" stroke="var(--pin-want-stroke)" strokeWidth="1.7" />
      <circle cx="12" cy="11" r="3.6" fill="none" stroke="var(--pin-want-stroke)" strokeWidth="1.7" />
    </g>
  )
}

function Streets({ w, h }: { w: number; h: number }) {
  return (
    <>
      <rect width={w} height={h} fill="var(--bg-sunken)" />
      <g stroke="var(--bg)" fill="none">
        <path
          strokeWidth="5"
          d={`M-4 ${h * 0.72} L${w + 4} ${h * 0.5} M${w * 0.3} -4 L${w * 0.42} ${h + 4} M${w * 0.78} -4 L${w * 0.7} ${h + 4}`}
        />
        <path
          strokeWidth="2.5"
          d={`M-4 ${h * 0.3} L${w + 4} ${h * 0.18} M${w * 0.55} -4 L${w * 0.58} ${h + 4} M${w * 0.1} -4 L${w * 0.14} ${h + 4}`}
        />
      </g>
    </>
  )
}

/** 初めの画面の、地図の絵。 */
export function MapPicture() {
  return (
    <svg
      width="100%"
      height="84"
      viewBox="0 0 122 84"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      style={{ display: 'block', borderRadius: 'var(--radius-control)' }}
    >
      <Streets w={122} h={84} />
      <WantPin x={24} y={46} scale={0.8} />
      <WantPin x={56} y={70} scale={0.8} />
      <WantPin x={72} y={34} scale={0.8} />
      <WantPin x={100} y={60} scale={0.8} />
    </svg>
  )
}

/** リストの紙。行の頭は、「行きたい」に入る時だけピン(一時リストは灰色の丸)。 */
function Sheet({ x, y, pins }: { x: number; y: number; pins: boolean }) {
  return (
    <>
      <rect width="56" height="56" fill="var(--bg-sunken)" />
      <rect x={x} y={y} width="34" height="42" rx="3" fill="var(--bg)" stroke="var(--fg-2)" strokeWidth="1.2" />
      {[0, 1, 2].map((row) => {
        const top = y + 9 + row * 12
        return (
          <g key={row}>
            {pins ? <WantPin x={x + 9} y={top + 5} scale={0.32} /> : <circle cx={x + 9} cy={top} r="3" fill="var(--fg-muted)" />}
            <path d={`M${x + 18} ${top} H${x + 29 - (row % 2) * 6}`} stroke="var(--fg-2)" strokeWidth="2" strokeLinecap="round" />
          </g>
        )
      })}
    </>
  )
}

/** 追加先の絵(56 × 56)。追加先を選ぶ面と、取り込み中・取り込んだ後の行に使う。 */
export function TargetPicture({ face }: { face: TargetFace }) {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 56 56"
      aria-hidden="true"
      style={{ flex: 'none', display: 'block', borderRadius: 'var(--radius-control)', overflow: 'hidden' }}
    >
      {face === 'none' && (
        <>
          <Streets w={56} h={56} />
          <WantPin x={28} y={43} />
        </>
      )}
      {face === 'list' && <Sheet x={11} y={8} pins />}
      {face === 'shared' && (
        <>
          <Sheet x={8} y={5} pins={false} />
          <circle cx="42" cy="42" r="11" fill="var(--fg-1)" />
          <g transform="translate(33.6 33.6) scale(.7)">
            <path
              d="M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.7-5.7L11.6 7.4M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3"
              fill="none"
              stroke="var(--bg)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </>
      )}
    </svg>
  )
}

/** 店が「行きたい」に入るか。入る = 地図のピン・入らない = 線を引いたピン。 */
export function SavesGlyph({ saves }: { saves: boolean }) {
  return (
    <svg width="13" height="16" viewBox="0 0 24 30" aria-hidden="true" style={{ flex: 'none', overflow: 'visible' }}>
      {saves ? (
        <WantPin x={12} y={28.6} />
      ) : (
        <>
          <path d={PIN_OUTLINE_PATH} fill="none" stroke="var(--fg-2)" strokeWidth="2.2" />
          <path d="M1 27L23 3" stroke="var(--bg)" strokeWidth="6" />
          <path d="M1 27L23 3" stroke="var(--fg-1)" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}
