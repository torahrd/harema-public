'use client'

import { useTranslations } from 'next-intl'
import {
  PIN_SWATCHES,
  PIN_SWATCH_COLUMNS,
  PIN_SWATCH_ROWS_PER_BAND,
  isSwatch,
  swatchCheckInk,
} from '@harema/shared/pin-colors'
import { ColorDot } from '../lists/list-mark'

/** 1 マス(押す所)= 44×44(Apple の HIG の最小)。丸 32 はマスの真ん中(余白 6)。外の輪はマスの中に収め 42×42(2px)。 */
const CELL = 44
const DOT = 32
const RING = 42
const BAND_GAP = 8

/**
 * 丸の色見本の格子(所有者 2026-12-21 20:32 JST の指摘・21:37 JST 決定カード「案 Y(推す)」。OS・ブラウザの色の画面は使わない)。
 * 並べるのは shared の `PIN_SWATCHES` だけ(web と iPhone が同じ見本・同じ並び・同じ働き)。押すと `onChange(見本の値)`。
 * 列 = 色相(`PIN_SWATCH_COLUMNS` 列)、段 = 濃さ(上が明るい)。12 色相を 2 帯に分け、帯の間は 8。丸は `ColorDot`(size 32)。
 * 選んだ丸は外の輪(2px・`--fg-1`)と丸の中のチェック(明るい丸は墨・暗い丸は白。`swatchCheckInk`)。
 * 名前は画面に出さず、読み上げ(`aria-label`)だけ。`value` が見本の外か null の時は、輪もチェックもどの丸にも付けない(`isSwatch`)。
 */
export function SwatchPicker({
  value,
  onChange,
  label,
  disabled = false,
}: {
  /** 今の色(`#RRGGBB`)か null。見本の外の値の時はどの丸も選ばれない。 */
  value: string | null
  onChange: (color: string) => void
  /** 読み上げの名前(段の左の字と同じ文)。 */
  label: string
  disabled?: boolean
}) {
  const t = useTranslations('web.displaySettings.swatchNames')
  const known = isSwatch(value)
  const bands = [0, 1].map((band) =>
    Array.from({ length: PIN_SWATCH_ROWS_PER_BAND }, (_, row) => {
      const start = (band * PIN_SWATCH_ROWS_PER_BAND + row) * PIN_SWATCH_COLUMNS
      return PIN_SWATCHES.slice(start, start + PIN_SWATCH_COLUMNS)
    }),
  )
  return (
    <div role="radiogroup" aria-label={label} style={{ width: PIN_SWATCH_COLUMNS * CELL }}>
      {bands.map((rows, band) => (
        <div key={band} style={{ marginTop: band === 0 ? 0 : BAND_GAP }}>
          {rows.map((colors) => (
            <div key={colors[0]} style={{ display: 'flex' }}>
              {colors.map((color) => {
                const selected = known && value === color
                // 名前のキーは `PIN_SWATCHES` の値の `#` を除いた物(テスト S-7 が見本の全部に名前があることを照らす)。
                const name = t(color.slice(1) as Parameters<typeof t>[0])
                return (
                  <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={name}
                    disabled={disabled}
                    onClick={() => onChange(color)}
                    style={{
                      position: 'relative',
                      flex: 'none',
                      width: CELL,
                      height: CELL,
                      padding: 0,
                      border: 0,
                      background: 'transparent',
                      cursor: disabled ? 'default' : 'pointer',
                    }}
                  >
                    {selected && (
                      <span
                        aria-hidden
                        style={{
                          position: 'absolute',
                          left: (CELL - RING) / 2,
                          top: (CELL - RING) / 2,
                          width: RING,
                          height: RING,
                          boxSizing: 'border-box',
                          borderRadius: '50%',
                          border: '2px solid var(--fg-1)',
                        }}
                      />
                    )}
                    <span style={{ position: 'absolute', left: (CELL - DOT) / 2, top: (CELL - DOT) / 2, display: 'flex' }}>
                      <ColorDot color={color} size={32} />
                    </span>
                    {selected && (
                      <svg
                        aria-hidden
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        style={{ position: 'absolute', left: (CELL - 16) / 2, top: (CELL - 16) / 2 }}
                      >
                        <path
                          d="M3.2 8.4 L6.6 11.6 L12.8 4.8"
                          fill="none"
                          stroke={swatchCheckInk(color) ? '#171918' : '#FFFFFF'}
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
