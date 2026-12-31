'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId } from 'react'
import { legalPath, matchLocale } from '@harema/shared/i18n'
import { JpText } from '../../_ui/jp-text'

/**
 * 一時リストを作るたびの確かめの窓「共有の前に」(G-1b)。Google マップの取り込みの画面(`app/import`)が使う(メモのアプリは `memo/temp/temp-send.tsx` の中で聞く)。
 * 器と値は改定のお知らせ(`map/consent-notice-dialog.tsx`)と同じ。外を押しても閉じない。チェックの文と 2 つのリンクは今の文で、頁は新しいタブで開く。
 * チェックが付くまで「同意して作成する」は押せない(チェックの値は使う側が持ち、開くたびに外す)。
 * 重なりは `zBase`(スクリム = zBase・本体 = zBase + 1)。
 */
export function ShareConsentWindow({
  zBase,
  checked,
  busy,
  onCheckedChange,
  onSubmit,
  onCancel,
}: {
  zBase: number
  checked: boolean
  busy: boolean
  onCheckedChange: (checked: boolean) => void
  onSubmit: () => void
  onCancel: () => void
}) {
  const t = useTranslations('web.sharedList')
  const common = useTranslations('web.common')
  const login = useTranslations('web.login')
  const locale = matchLocale([useLocale()])
  const titleId = useId()
  return (
    <>
      <div aria-hidden="true" className="qs qs-scrim" style={{ position: 'absolute', inset: 0, zIndex: zBase }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="shared-consent"
        className="qs qs-dlg"
        style={{
          position: 'absolute',
          left: 24,
          right: 24,
          maxWidth: 354,
          marginInline: 'auto',
          top: '50%',
          transform: 'translateY(-50%)',
          zIndex: zBase + 1,
        }}
      >
        <h3 id={titleId} className="qs-dlg-h" style={{ marginTop: 0 }}>
          {t('consent.title')}
        </h3>
        <p className="qs-dlg-b">
          <JpText text={t('consent.body')} />
        </p>
        <p className="qs-dlg-b">
          <JpText text={t('consent.expiry')} />
        </p>
        <label className="qs-cr" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            data-testid="shared-consent-check"
            checked={checked}
            disabled={busy}
            onChange={(event) => onCheckedChange(event.target.checked)}
          />
          <span>
            {login.rich('consentTerms', {
              ph: (chunks) => <span className="qs-ph">{chunks}</span>,
              terms: (chunks) => (
                <a href={legalPath(locale, 'terms')} target="_blank" rel="noopener" onClick={(event) => event.stopPropagation()}>
                  {chunks}
                </a>
              ),
              privacy: (chunks) => (
                <a href={legalPath(locale, 'privacy')} target="_blank" rel="noopener" onClick={(event) => event.stopPropagation()}>
                  {chunks}
                </a>
              ),
            })}
          </span>
        </label>
        <div className="qs-dlg-col">
          <button
            type="button"
            className="qs-btn qs-btn-p"
            data-testid="shared-consent-submit"
            disabled={!checked || busy}
            aria-busy={busy}
            onClick={onSubmit}
          >
            {t('consent.submit')}
          </button>
          <button type="button" className="qs-btn qs-btn-s" disabled={busy} onClick={onCancel}>
            {common('cancel')}
          </button>
        </div>
      </div>
    </>
  )
}
