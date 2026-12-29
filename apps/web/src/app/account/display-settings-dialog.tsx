'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { DEFAULT_BASE, storedBase, type PinStatus } from '@harema/shared/pin-colors'
import type { ListMode } from '@harema/shared/validations'
import { SwatchPicker } from '../_ui/swatch-picker'
import { Pin } from '../map/pin'
import { LABEL_JA, META, heading } from '../text-styles'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import { usePinSettings } from '@/lib/pin-settings/context'
import { savePinSettings } from './pin-settings-actions'

const MODES: readonly ListMode[] = ['icon', 'color']
const TARGETS: readonly PinStatus[] = ['want_to_go', 'visit_again']

/**
 * 切り替え(2 つの項目から 1 つを選ぶ)。「リストの分け方」と「ピンの色」の 2 か所で使う(値は保存のシートの状態の切り替えと同じ)。
 * 外の枠は角 8・枠 1・内側の余白 3・項目の間 3。選んだ項目は角 4(8 − 1 − 3 で外の枠と同心)・太字・影。
 */
function Segmented<T extends string>({
  label,
  items,
  selected,
  onSelect,
  disabled,
}: {
  label: string
  items: readonly { value: T; content: ReactNode }[]
  selected: T
  onSelect: (value: T) => void
  disabled: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'flex',
        background: 'var(--segment-track)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-control)',
        padding: 3,
        gap: 3,
      }}
    >
      {items.map(({ value, content }) => {
        const isSelected = selected === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => onSelect(value)}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: '9px 0',
              border: 0,
              ...META,
              cursor: disabled ? 'default' : 'pointer',
              ...(isSelected
                ? {
                    fontWeight: 700,
                    color: 'var(--fg-1)',
                    background: 'var(--segment-selected)',
                    borderRadius: 4,
                    boxShadow: 'var(--segment-selected-shadow)',
                  }
                : { color: 'var(--fg-2)', background: 'transparent' }),
            }}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}

/** 切り替えの項目の頭に置く、今の色のピン(0.8 倍。24×30 を 19.2×24 の枠に縮めて置く)。 */
function SegmentPin({ status, base }: { status: PinStatus; base: string | null }) {
  return (
    <span aria-hidden style={{ display: 'block', flex: 'none', width: 19.2, height: 24, margin: '-2px 6px -2px 0' }}>
      <span style={{ display: 'block', transform: 'scale(0.8)', transformOrigin: '0 0' }}>
        <Pin status={status} mark={{ kind: 'basic' }} base={base} />
      </span>
    </span>
  )
}

/**
 * 表示の設定のダイアログ(ピンの色・リストの分け方)。ユーザー名変更のダイアログ(`username-dialog.tsx`)と同じ形
 * (角 12・余白 24/22・題 20px・ボタン 2 つ「キャンセル」「更新する」)。「開いているときだけ mount される」前提。
 * 段「ピンの色」は「行きたい / また行きたい」の切り替え(`Segmented`・項目の頭に今の色のピン 0.8 倍)と丸の色見本の格子 1 つ(`SwatchPicker`)、
 * 文字のボタン「既定の色に戻す」(切り替えで見ている側の色だけを既定に戻す。見ている側が既定の時は押せない。書くのは「更新する」の時)。どちらの色を選ぶかの切り替え(`target`)は画面の中の state で、保存しない。
 * 段「リストの分け方」は「アイコン」「色」の切り替え(同じ `Segmented`)。「更新する」で 3 つ(2 色と分け方)を 1 回で書く。
 * 色の null = 既定(今の藍・金)。見本を押した値は `storedBase` で持つ(既定の見本は null)。選んだ印は null の時、既定の見本(藍・金)に付く。
 */
export function DisplaySettingsDialog({
  onClose,
  refresh,
}: {
  onClose: () => void
  /** 通った後の読み直し。渡さなければ `router.refresh()`(`/memo` は、履歴の動きと重ならない自分の読み直しを渡す)。 */
  refresh?: () => void
}) {
  const router = useRouter()
  const t = useTranslations('web.displaySettings')
  const status = useTranslations('savedPlaceStatus')
  const drawer = useTranslations('web.drawer')
  const common = useTranslations('web.common')
  const current = usePinSettings()
  const [wantColor, setWantColor] = useState<string | null>(current.wantToGoColor)
  const [againColor, setAgainColor] = useState<string | null>(current.visitAgainColor)
  const [mode, setMode] = useState<ListMode>(current.listMode)
  const [target, setTarget] = useState<PinStatus>('want_to_go')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const result = await runAction(() =>
        savePinSettings({ wantToGoColor: wantColor, visitAgainColor: againColor, listMode: mode }),
      )
      if (result.ok) {
        if (refresh === undefined) router.refresh()
        else refresh()
        onClose()
        return
      }
      if (result.reason === 'unauthenticated') {
        leaveToLogin()
        return
      }
      setError(common('actionError'))
    } catch {
      setError(common('actionError'))
    } finally {
      setPending(false)
    }
  }

  const colors = { want_to_go: wantColor, visit_again: againColor } as const
  const setColor = { want_to_go: setWantColor, visit_again: setAgainColor } as const
  const resetDisabled = pending || colors[target] === null

  return (
    <>
      <div
        aria-hidden="true"
        onClick={() => {
          if (!pending) onClose()
        }}
        style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'var(--dlg-scrim)' }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="display-settings-heading"
        style={{
          position: 'absolute',
          left: 24,
          right: 24,
          maxWidth: 354,
          marginInline: 'auto',
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 51,
          background: 'var(--surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-card)',
          padding: '24px 22px',
          boxShadow: 'var(--dlg-shadow)',
        }}
      >
        <h3 id="display-settings-heading" style={{ ...heading(20), color: 'var(--fg-1)', margin: '0 0 14px' }}>
          {t('title')}
        </h3>

        <div style={{ ...LABEL_JA, marginBottom: 8 }}>{t('pinColorSection')}</div>
        <Segmented
          label={t('pinColorSection')}
          items={TARGETS.map((value) => ({
            value,
            content: (
              <>
                <SegmentPin status={value} base={colors[value] ?? DEFAULT_BASE[value]} />
                {status(value)}
              </>
            ),
          }))}
          selected={target}
          onSelect={setTarget}
          disabled={pending}
        />
        <div style={{ marginTop: 12 }}>
          <SwatchPicker
            value={colors[target] ?? DEFAULT_BASE[target]}
            label={status(target)}
            disabled={pending}
            onChange={(picked) => setColor[target](storedBase(target, picked))}
          />
        </div>
        <button
          type="button"
          disabled={resetDisabled}
          onClick={() => setColor[target](null)}
          style={{
            // 位置の許可の知らせの「再試行」と同じ文字のボタン(`map/location-permission-banner.tsx`)。
            display: 'flex',
            width: 'fit-content',
            alignItems: 'center',
            marginTop: 12,
            background: 'transparent',
            border: 0,
            padding: 0,
            ...META,
            color: 'var(--accent)',
            textDecoration: 'underline',
            textUnderlineOffset: 3,
            cursor: resetDisabled ? 'default' : 'pointer',
            opacity: resetDisabled ? 0.5 : 1,
          }}
        >
          {t('resetColors')}
        </button>

        <div style={{ ...LABEL_JA, margin: '16px 0 8px' }}>{t('listModeSection')}</div>
        <Segmented
          label={t('listModeSection')}
          items={MODES.map((value) => ({ value, content: value === 'icon' ? t('modeIcon') : t('modeColor') }))}
          selected={mode}
          onSelect={setMode}
          disabled={pending}
        />

        {error && (
          <p role="alert" style={{ margin: '12px 0 0', ...META, color: 'var(--akane-text)' }}>
            {error}
          </p>
        )}
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={onClose}
            style={{ flex: 1, justifyContent: 'center', cursor: pending ? 'default' : 'pointer' }}
          >
            {common('cancel')}
          </button>
          <button
            type="button"
            className="btn-solid"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void submit()}
            style={{ flex: 1, cursor: pending ? 'default' : 'pointer' }}
          >
            {drawer('usernameSubmit')}
          </button>
        </div>
      </div>
    </>
  )
}
