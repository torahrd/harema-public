'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import { elapsedDays, expiryMs, minExpiryDays, parseExpiryDays } from '@/lib/shared-lists/expiry-format'
import { TempLines, TempSheet, useTempDate } from './temp-ui'

/** 期限の窓。`createdAt` は、作った一時リストの作った日時(送る前は null = 今から数える)。 */
export function TempExpirySheet({
  days: start,
  createdAt,
  busy,
  onClose,
  onDone,
}: {
  days: number
  createdAt: string | null
  busy: boolean
  onClose: () => void
  onDone: (days: number) => void
}) {
  const t = useTranslations('web.sharedList')
  const memo = useTranslations('memo.common')
  const { date, until } = useTempDate()
  const errorId = useId()
  const [now] = useState(() => Date.now())
  const [text, setText] = useState(String(start))
  const [touched, setTouched] = useState(false)
  const elapsed = createdAt === null ? 0 : elapsedDays(createdAt, now)
  const min = createdAt === null ? 1 : minExpiryDays(createdAt, now)
  const days = parseExpiryDays(text, min)
  const from = createdAt === null ? now : Date.parse(createdAt)
  const wrong = touched && days === null
  const done = () => {
    setTouched(true)
    if (days !== null && !busy) onDone(days)
  }
  return (
    <TempSheet label={t('create.expiryLabel')} busy={busy} onClose={onClose}>
      <div className="mt-note">{t('create.expiryLabel')}</div>
      <div className="mt-days">
        <span className="mt-field" data-short="">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            aria-label={t('create.expiryLabel')}
            aria-invalid={wrong}
            aria-describedby={wrong ? errorId : undefined}
            value={text}
            readOnly={busy}
            onChange={(event) => setText(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            onBlur={() => setTouched(true)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
              event.preventDefault()
              done()
            }}
          />
        </span>
        <span className="mt-days-unit">{t('create.expiryUnit')}</span>
        {days !== null && <span className="mt-days-until">{until(expiryMs(from, days))}</span>}
      </div>
      {wrong && (
        <p id={errorId} role="alert" className="mt-help mt-error">
          {t('notice.expiryRange', { min })}
        </p>
      )}
      <div className="mt-help">
        <TempLines
          text={[
            elapsed >= 1 && createdAt !== null
              ? t('detail.expiryNote', { created: date(createdAt), days: elapsed, min })
              : t('temp.expiryHelp'),
            t('consent.expiry'),
          ]}
        />
      </div>
      <div className="mt-actions" data-end="">
        <button type="button" className="memo-press" disabled={busy} aria-busy={busy} onClick={done}>
          {memo('done')}
        </button>
      </div>
    </TempSheet>
  )
}
