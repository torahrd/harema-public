'use client'

import { useTranslations } from 'next-intl'
import { useRef, type CSSProperties } from 'react'
import { asLines } from '@/i18n/lines'
import { readErrorText, stopTexts, type ImportReadError } from '@/lib/place-import/messages'
import type { PlaceImportState } from '@/lib/place-import/read-state'
import { JpText } from '../_ui/jp-text'
import { META, heading } from '../text-styles'
import { FootNotes, ImportFoot, ImportFrame, MapPicture, Note, NumberMark, useImportTexts } from './import-parts'

/** Google データ エクスポート(公式)。 */
const TAKEOUT_URL = 'https://takeout.google.com/'

const GUIDE = ['open', 'choose', 'create', 'download', 'choice'] as const

const CAPTION: CSSProperties = { ...META, color: 'var(--fg-2)', margin: '6px 0 0', textAlign: 'center' }

function Arrow() {
  return (
    <span
      aria-hidden="true"
      style={{ flex: 'none', width: 16, textAlign: 'center', fontSize: 16, lineHeight: '84px', color: 'var(--fg-1)' }}
    >
      →
    </span>
  )
}

/** 何をする画面かの絵: Google マップのリスト → ファイル → hareMa の地図。 */
function Intro() {
  const t = useTranslations('web.placeImport.start')
  const steps = useTranslations('web.placeImport.steps')
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, margin: '0 0 4px', maxWidth: 362 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            height: 84,
            boxSizing: 'border-box',
            // 幅 402 で 9。狭い幅では、例の名前が枠に収まるまで詰める
            padding: '0 0 0 clamp(3px, calc(50% - 53.5px), 9px)',
            overflow: 'hidden',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          {asLines(t.raw('exampleLists')).map((name) => (
            <span key={name} style={{ ...META, color: 'var(--fg-1)', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
              <svg
                width="12"
                height="14"
                viewBox="0 0 12 14"
                fill="none"
                stroke="var(--fg-2)"
                strokeWidth="1.4"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ flex: 'none' }}
              >
                <path d="M1.5 1.5h9v11L6 9.2l-4.5 3.3z" />
              </svg>
              {name}
            </span>
          ))}
        </div>
        <p style={CAPTION}>{t('from')}</p>
      </div>
      <Arrow />
      <div style={{ flex: 'none', width: 56 }}>
        <svg width="56" height="84" viewBox="0 0 56 84" aria-hidden="true" style={{ display: 'block' }}>
          <path
            d="M7 9a4 4 0 0 1 4-4h23l15 15v55a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4z"
            fill="var(--bg)"
            stroke="var(--fg-1)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M34 5v15h15" fill="none" stroke="var(--fg-1)" strokeWidth="1.6" strokeLinejoin="round" />
          <text x="28" y="53" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--fg-1)" style={{ fontFamily: 'var(--ff-sans)' }}>
            .zip
          </text>
        </svg>
        <p style={CAPTION}>{steps('file')}</p>
      </div>
      <Arrow />
      <div style={{ flex: 1, minWidth: 0 }}>
        <MapPicture />
        <p style={CAPTION}>
          hareMa
          <br />
          {t('to')}
        </p>
      </div>
    </div>
  )
}

/** 01 ファイルを選ぶ。ファイルは端末の中で読み、サーバへ送らない(読むのは呼ぶ側)。 */
export function ImportStart({
  hasTarget,
  reading,
  state,
  readError,
  onFiles,
}: {
  hasTarget: boolean
  reading: boolean
  state: PlaceImportState
  /** 前に選んだファイルを読めなかった理由。 */
  readError: ImportReadError | null
  onFiles: (files: readonly File[]) => void
}) {
  const t = useTranslations('web.placeImport.start')
  const texts = useImportTexts()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseFiles = () => {
    const input = inputRef.current
    if (!input) return
    // 同じファイルをもう一度選べるように、空に戻す。選んだ後は、読み終わるまで入力に触らない
    input.value = ''
    input.click()
  }
  // 今日か合計の残りが 0 なら、ファイルを選ぶ前に止める
  const stops = stopTexts(state)
  return (
    <ImportFrame
      now={1}
      hasTarget={hasTarget}
      title={t('heading')}
      titleMargin="8px 0 16px"
      foot={
        <ImportFoot label={t('choose')} disabled={stops.length > 0} busy={reading} onPress={chooseFiles}>
          <FootNotes notes={texts(stops)} error={readError === null ? [] : texts([readErrorText(readError)])} />
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.csv"
            multiple
            hidden
            data-testid="import-file"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              if (files.length > 0) onFiles(files)
            }}
          />
        </ImportFoot>
      }
    >
      <Intro />
      <h2 style={{ ...heading(18), color: 'var(--fg-1)', margin: '12px 0 0' }}>{t('noFile')}</h2>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {GUIDE.map((step, index) => (
          <li
            key={step}
            style={{ display: 'flex', gap: 12, padding: '8px 0', borderTop: index > 0 ? '1px solid var(--border-subtle)' : 0 }}
          >
            <NumberMark n={index + 1} style={index > 0 ? undefined : { marginTop: 10 }} />
            <span style={{ minWidth: 0 }}>
              <span style={{ ...META, color: 'var(--fg-1)', display: 'block', fontSize: 16, lineHeight: '24px' }}>
                {step === 'open' ? (
                  <a
                    href={TAKEOUT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      // 狭い幅で 2 行に折れた時だけ、枠が伸びる
                      minHeight: 44,
                      boxSizing: 'border-box',
                      padding: '4px 14px',
                      margin: '0 0 6px',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-control)',
                      color: 'var(--fg-1)',
                      textDecoration: 'none',
                      fontWeight: 500,
                    }}
                  >
                    {t(`guide.${step}.title`)}
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <JpText text={t(`guide.${step}.title`)} />
                )}
              </span>
              {asLines(t.raw(`guide.${step}.notes`)).map((note) => (
                <span key={note} style={{ ...META, color: 'var(--fg-2)', display: 'block' }}>
                  <JpText text={note} />
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
      <Note text={t('starred')} style={{ padding: '8px 0 0', borderTop: '1px solid var(--border-subtle)' }} />
    </ImportFrame>
  )
}
