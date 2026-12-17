'use client'

import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'
import { LIST_NAME_MAX_LENGTH, SHARED_LIST_DAYS_DEFAULT, sharedListHref } from '@harema/shared/constants'
import { legalPath, matchLocale } from '@harema/shared/i18n'
import { createDraftItemKey, listNameSchema, type CreateDraftItem } from '@harema/shared/validations'
import { clientEnv } from '@/env/client'
import { asLines } from '@/i18n/lines'
import { markSessionNotice } from '@/lib/session-notice'
import { hasUnsavedItem, needsConsentNotice, toCreateInputItems } from '@/lib/shared-lists/draft-flow'
import { expiryMs, formatSharedDate, parseExpiryDays } from '@/lib/shared-lists/expiry-format'
import { JpText } from '../../_ui/jp-text'
import { ConsentNoticeDialog, type ConsentNoticeContent } from '../../map/consent-notice-dialog'
import { GoogleAttribution } from '../../saved/google-attribution'
import type { PlaceDisplay } from '../../saved/types'
import { LABEL_JA, META, NUM } from '../../text-styles'
import { createSharedList, readSavedPlaceMemos } from '../../shared-list/actions'
import type { SharedToastVariant } from '../../shared-list/shared-toast'
import { SheetFrame, type SheetFrameApi } from '../list-sheet'
import { copyText } from './copy-text'
import { fieldStyle } from './field-style'
import { MemoField } from './memo-field'
import { PlaceAddRows } from './place-add-rows'

/**
 * 一時リストを作るシート(一覧の「選ぶ」の帯の「一時リストを作成する」・「リスト」の画面の「+ 一時リストを作成する」・選ぶ形の帯から。承認済みの画像 G-1・G-1b)。
 * 3 つの段を 1 つのシートの中で替える(シートを開き直さない):
 * 1. 作成する: 名前・期限(日数と終わる日時)・店ごとのメモ(保存した店のメモの灰色と「このメモを使う」)・保存していない店があれば Google のロゴ(A12)・
 *    店の後の 2 行「+ 保存した店から選ぶ」「+ 店を検索して入れる」(A2・呼ぶ側が `addRows` を渡した時だけ)・見える物の説明 → 「作成する」
 *    (店が 1 つも無い間は押せない。保存していない店を含み、改定のお知らせが要る人には、先にお知らせ → 同意の後に次の確かめの窓・A8)
 * 2. 作成するたびの確かめの窓(G-1b・推す案で承認): 改定のお知らせと同じ器(外を押しても閉じない)。チェックの文と 2 つのリンクは今の文で、
 *    頁は新しいタブで開く。付くまで「同意して作成する」は押せない。「キャンセル」で 1 に戻る(入れた物は残る)。
 * 3. 作成した後: 見出し(「一時リスト：〈名前〉を作成しました」・3 つの塊の間でだけ折る・V-7-done)・リンク(読むだけ・長い所は … で切る)と期限。「リンクをコピーする」(押すとシートが閉じ、知らせを出す)・「閉じる」。
 * 作る道は Server Action `createSharedList`(DB の関数 1 回)。失敗: 上限(2 個)→ シートを閉じて上限の知らせ・ログイン切れ → /login・
 * ほか → シートの中に今の失敗の文。店の名前は今の一覧が持つ値(`displays`)を使い、無い店は一覧と同じ読み方で取る(`ensureName`)。
 * 重なりは `zBase`(シート = zBase + 1・確かめの窓 = zBase + 10 + 1)。
 */

const NAME_ID_PREFIX = 'shared-create'

/** 下書きの店 1 つ(`saved` = 保存した店・`unsaved` = 保存していない店。`createDraftItemSchema` と同じ形)。 */
type Item = CreateDraftItem

/** シートが持つ入力(名前・日数・店ごとのメモ)。「+ 保存した店から選ぶ」で離れる時に、呼ぶ側が下書きへ置く。 */
export type CreateSheetFields = { name: string; days: number; memos: Readonly<Record<string, string>> }

/** 塊の中では折らず、塊の間でだけ折る(字の大きさと行の高さは見出しの今の値のまま)。 */
const TITLE_UNIT = { display: 'inline-block', maxWidth: '100%', overflowWrap: 'anywhere' } as const

/**
 * 作成した後の見出し「一時リスト：〈名前〉を作成しました」(V-7-done)。「一時リスト：」・名前・「を作成しました」の 3 つを
 * 語の途中で折らない塊にし、折れるのは塊の間だけ。名前は `<bdi>` で包む(見る画面と同じ)。
 */
function DoneTitle({ head, name, tail }: { head: string; name: string; tail: string }) {
  return (
    <span data-testid="shared-done-title">
      <span style={TITLE_UNIT}>{head}</span>
      <span style={TITLE_UNIT}>
        <bdi>{name}</bdi>
      </span>
      <span style={TITLE_UNIT}>{tail}</span>
    </span>
  )
}

export type CreateSheetOutcome = {
  /** 一時リストを作った(選びを終える)。 */
  created: boolean
  /** シートが閉じた後に出す知らせ。 */
  toast?: SharedToastVariant
}

export function CreateSharedSheet({
  zBase,
  items,
  initial,
  displays,
  failedIds,
  ensureName,
  consentNotice = null,
  addRows,
  onClosed,
}: {
  zBase: number
  items: readonly Item[]
  /** 下書きから戻った時の入力(名前・日数・店ごとのメモ)。無ければ空の入力。 */
  initial?: CreateSheetFields
  displays: ReadonlyMap<string, PlaceDisplay>
  failedIds: ReadonlySet<string>
  ensureName: ((googlePlaceId: string) => void) | null
  /** 改定のお知らせの中身(お知らせが要る人だけ。`notice_due`)。保存していない店を含めて作る時に先に出す。 */
  consentNotice?: ConsentNoticeContent | null
  /** 店の後の 2 行(入口の門 `searchOpen` が真の時だけ渡す)。押すと入力を渡して離れる・検索のシートを開く。 */
  addRows?: { onPickSaved: (fields: CreateSheetFields) => void; onSearch: () => void }
  onClosed: (outcome: CreateSheetOutcome) => void
}) {
  const router = useRouter()
  const t = useTranslations('web.sharedList')
  const lists = useTranslations('web.lists')
  const savedList = useTranslations('web.savedList')
  const common = useTranslations('web.common')
  const login = useTranslations('web.login')
  const locale = matchLocale([useLocale()])
  const baseId = useId()

  const [step, setStep] = useState<'form' | 'consent' | 'done'>('form')
  const [name, setName] = useState(initial?.name ?? '')
  const [nameFocused, setNameFocused] = useState(false)
  const [daysText, setDaysText] = useState(String(initial?.days ?? SHARED_LIST_DAYS_DEFAULT))
  const [daysFocused, setDaysFocused] = useState(false)
  const [daysTouched, setDaysTouched] = useState(false)
  const [memos, setMemos] = useState<Readonly<Record<string, string>>>(initial?.memos ?? {})
  // 改定のお知らせ(同意の取り直し)。出ている間 = true。同意した後はこのシートの中では出さない。
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [noticeAgreed, setNoticeAgreed] = useState(false)
  const [savedMemos, setSavedMemos] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [created, setCreated] = useState<{ token: string; expiresAt: string } | null>(null)
  // 期限の見込みの表示に使う「今」。シートを開いた時刻(DB は作った時刻から数えるので、数秒の違いは出る)。
  const [openedAt] = useState(() => Date.now())
  // 作成した後の見出しの切れ目(頭・末尾。名前は間に入る)。web と iPhone が同じ辞書の鍵を読む。
  const [doneTitleHead = '', doneTitleTail = ''] = asLines(t.raw('done.title'))
  const pendingToastRef = useRef<SharedToastVariant | undefined>(undefined)

  // 店の名前: 一覧が持っていない店は、今の一覧と同じ読み方で取る(`ensureName` は一覧の Places の読み込み後に付く)。
  const idsKey = items.map((item) => item.googlePlaceId).join(',')
  useEffect(() => {
    if (ensureName === null) return
    for (const googlePlaceId of idsKey.split(',')) ensureName(googlePlaceId)
  }, [ensureName, idsKey])

  // 保存した店のメモ(灰色の字と「このメモを使う」)。読めなくても作れる(灰色の字が出ないだけ)。保存した店が無ければ読まない。
  const savedIdsKey = items.flatMap((item) => (item.kind === 'saved' ? [item.savedPlaceId] : [])).join(',')
  useEffect(() => {
    if (savedIdsKey === '') return
    let alive = true
    void readSavedPlaceMemos({ savedPlaceIds: savedIdsKey.split(',') })
      .then((result) => {
        if (alive && result.ok) setSavedMemos(new Map(result.memos.map((entry) => [entry.savedPlaceId, entry.memo])))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [savedIdsKey])

  const days = parseExpiryDays(daysText)
  const nameValid = listNameSchema.safeParse(name).success
  // 店が 1 つも無い間は作れない(A3)。
  const canSubmit = nameValid && days !== null && items.length > 0 && !busy
  const hasUnsaved = hasUnsavedItem(items)
  const showDaysError = daysTouched && days === null

  const link = created === null ? '' : sharedListHref(new URL(clientEnv.appUrl).origin, created.token)

  const submit = async (api: SheetFrameApi) => {
    if (busy || days === null || !nameValid) return
    setBusy(true)
    setError(false)
    try {
      const result = await createSharedList({
        name,
        days,
        items: toCreateInputItems(items, memos),
      })
      if (result.ok) {
        setCreated({ token: result.list.token, expiresAt: result.list.expires_at })
        setStep('done')
        return
      }
      if (result.reason === 'unauthenticated') {
        markSessionNotice()
        router.replace('/login')
        return
      }
      if (result.reason === 'limit') {
        // 2 個ある(別の画面で作った・数が古かった)。シートを閉じて、上限の知らせを出す。
        pendingToastRef.current = 'shared-count-limit'
        api.close()
        return
      }
      if (result.reason === 'consent_required' && consentNotice !== null) {
        // 同意が要る(お知らせを出した後に改定が新しくなった・この画面で出していなかった)。お知らせを出し直す。
        setNoticeAgreed(false)
        setNoticeOpen(true)
        setStep('form')
        return
      }
      setStep('form')
      setError(true)
    } catch {
      setStep('form')
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  const copyAndClose = async (api: SheetFrameApi) => {
    if (busy) return
    setBusy(true)
    const ok = await copyText(link)
    pendingToastRef.current = ok ? 'shared-copied' : 'shared-copy-failed'
    setBusy(false)
    api.close()
  }

  const finish = () => onClosed({ created: created !== null, toast: pendingToastRef.current })

  const goToConsent = () => {
    setDaysTouched(true)
    if (!canSubmit) return
    // 保存していない店を含めて作る時は、お知らせが要る人には先にお知らせ(同意の後に作成の確かめの窓)。
    if (needsConsentNotice({ hasUnsaved, noticeDue: consentNotice !== null, agreed: noticeAgreed })) {
      setNoticeOpen(true)
      return
    }
    setChecked(false)
    setStep('consent')
  }

  return (
    <SheetFrame
      zBase={zBase}
      title={step === 'done' ? `${doneTitleHead}${name}${doneTitleTail}` : t('create.button')}
      titleContent={step === 'done' ? <DoneTitle head={doneTitleHead} name={name} tail={doneTitleTail} /> : undefined}
      onClosed={finish}
      holdBaseline
      lockClose={busy}
      overlay={(api) =>
        noticeOpen && consentNotice !== null ? (
          // 改定のお知らせ(地図で出す今の部品。文・ボタン・動きとも変えない)。同意の後に、作成の確かめの窓へ進む。
          <ConsentNoticeDialog
            notice={consentNotice}
            onAgreed={() => {
              setNoticeAgreed(true)
              setNoticeOpen(false)
              setChecked(false)
              setStep('consent')
            }}
          />
        ) : step === 'consent' ? (
          <>
            {/* 作成するたびの確かめの窓(改定のお知らせ `consent-notice-dialog.tsx` と同じ器・同じ値)。外を押しても閉じない。 */}
            <div aria-hidden="true" className="qs qs-scrim" style={{ position: 'absolute', inset: 0, zIndex: zBase + 10 }} />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${baseId}-consent-title`}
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
                zIndex: zBase + 11,
              }}
            >
              <h3 id={`${baseId}-consent-title`} className="qs-dlg-h" style={{ marginTop: 0 }}>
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
                  onChange={(event) => setChecked(event.target.checked)}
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
                  onClick={() => void submit(api)}
                >
                  {t('consent.submit')}
                </button>
                <button type="button" className="qs-btn qs-btn-s" disabled={busy} onClick={() => setStep('form')}>
                  {common('cancel')}
                </button>
              </div>
            </div>
          </>
        ) : null
      }
      footer={(api) =>
        step === 'done' ? (
          <>
            <button
              type="button"
              className="btn-hairline"
              data-testid="shared-copy"
              disabled={busy}
              onClick={() => void copyAndClose(api)}
            >
              {t('link.copy')} <span className="arrow">→</span>
            </button>
            <button
              type="button"
              className="btn"
              data-testid="shared-done-close"
              disabled={busy}
              onClick={api.close}
              style={{ width: '100%', boxSizing: 'border-box', justifyContent: 'center', marginTop: 10 }}
            >
              {common('close')}
            </button>
          </>
        ) : (
          <>
            {error && (
              <p role="alert" style={{ margin: '0 0 12px', ...META, color: 'var(--akane-text)' }}>
                {common('actionError')}
              </p>
            )}
            <button
              type="button"
              className="btn-hairline"
              data-testid="shared-create-submit"
              onClick={goToConsent}
              disabled={busy || !canSubmit}
              aria-busy={busy}
              style={busy || !canSubmit ? { opacity: 0.5, cursor: 'default' } : undefined}
            >
              {lists('create')} <span className="arrow">→</span>
            </button>
          </>
        )
      }
    >
      {() =>
        step === 'done' && created !== null ? (
          <div>
            <div style={{ ...LABEL_JA, margin: '4px 0 8px' }}>{t('done.linkLabel')}</div>
            <div
              data-testid="shared-link"
              style={{
                ...fieldStyle(false),
                background: 'var(--bg-sunken)',
                border: '1px solid var(--border-subtle)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {link}
            </div>
            <p style={{ ...META, ...NUM, color: 'var(--fg-2)', margin: '8px 0 0' }}>
              {t('done.until', { date: formatSharedDate(created.expiresAt) })}
            </p>
            <p style={{ ...META, color: 'var(--fg-2)', margin: 0 }}>
              <JpText text={t('done.note')} />
            </p>
          </div>
        ) : (
          <div style={{ opacity: busy ? 0.5 : 1 }}>
            <label htmlFor={`${NAME_ID_PREFIX}-name`} style={{ display: 'block', ...LABEL_JA, margin: '4px 0 8px' }}>
              {lists('nameLabel')}
            </label>
            <input
              id={`${NAME_ID_PREFIX}-name`}
              className="sheet-field"
              data-testid="shared-name"
              type="text"
              autoComplete="off"
              value={name}
              disabled={busy}
              placeholder={t('create.namePlaceholder')}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              onChange={(event) => {
                setName([...event.target.value].slice(0, LIST_NAME_MAX_LENGTH).join(''))
                if (error) setError(false)
              }}
              style={fieldStyle(nameFocused)}
            />
            <p style={{ margin: '7px 0 0', ...META, color: 'var(--fg-2)' }}>{lists('nameHelp')}</p>

            <label htmlFor={`${NAME_ID_PREFIX}-days`} style={{ display: 'block', ...LABEL_JA, margin: '16px 0 8px' }}>
              {t('create.expiryLabel')}
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                id={`${NAME_ID_PREFIX}-days`}
                className="sheet-field"
                data-testid="shared-days"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={daysText}
                disabled={busy}
                aria-invalid={showDaysError}
                onFocus={() => setDaysFocused(true)}
                onBlur={() => {
                  setDaysFocused(false)
                  setDaysTouched(true)
                }}
                onChange={(event) => setDaysText(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                style={{ ...fieldStyle(daysFocused), ...NUM, width: 96, textAlign: 'right' }}
              />
              <span style={{ ...META, color: 'var(--fg-1)' }}>{t('create.expiryUnit')}</span>
              {days !== null && (
                <span data-testid="shared-expiry-until" style={{ ...META, ...NUM, color: 'var(--fg-2)' }}>
                  {t('create.expiryUntil', { date: formatSharedDate(expiryMs(openedAt, days)) })}
                </span>
              )}
            </div>
            {showDaysError ? (
              <p role="alert" style={{ margin: '7px 0 0', ...META, color: 'var(--akane-text)' }}>
                {t('notice.expiryRange', { min: 1 })}
              </p>
            ) : (
              <p style={{ margin: '7px 0 0', ...META, color: 'var(--fg-2)' }}>
                <JpText text={t('create.expiryHelp')} />
              </p>
            )}

            <div style={{ ...LABEL_JA, margin: '18px 0 0' }}>{t('create.memoLabel')}</div>
            <p style={{ margin: '4px 0 0', ...META, color: 'var(--fg-2)' }}>
              <JpText text={t('create.memoHelp')} />
            </p>
            {items.map((item, index) => {
              const display = displays.get(item.googlePlaceId)
              const failed = failedIds.has(item.googlePlaceId)
              const itemKey = createDraftItemKey(item)
              return (
                <div key={itemKey} style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 14, paddingTop: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        ...NUM,
                        flex: 'none',
                        width: 24,
                        height: 24,
                        borderRadius: 'var(--radius-chip)',
                        background: 'var(--bg-sunken)',
                        fontSize: 12,
                        lineHeight: '24px',
                        textAlign: 'center',
                        color: 'var(--fg-1)',
                      }}
                    >
                      {index + 1}
                    </span>
                    {display === undefined && !failed ? (
                      <div className="saved-skeleton-bar" style={{ width: '45%', height: 10 }} />
                    ) : (
                      <span style={{ ...META, fontSize: 16, lineHeight: '24px', color: 'var(--fg-1)', minWidth: 0, overflowWrap: 'anywhere' }}>
                        {display === undefined ? savedList('detailsUnavailable') : display.displayName}
                      </span>
                    )}
                  </div>
                  <MemoField
                    id={`${baseId}-memo-${index}`}
                    ariaLabel={display?.displayName ?? t('create.memoLabel')}
                    value={memos[itemKey] ?? ''}
                    onChange={(next) => setMemos((previous) => ({ ...previous, [itemKey]: next }))}
                    savedMemo={item.kind === 'saved' ? (savedMemos.get(item.savedPlaceId) ?? null) : null}
                    disabled={busy}
                  />
                </div>
              )
            })}

            {/* 保存していない店(Places のデータ)を地図なしに出すので、Google のロゴを店の段の後・2 行の前に置く(A12・仕様 §4.4)。 */}
            {hasUnsaved && <GoogleAttribution />}
            {addRows !== undefined && (
              <PlaceAddRows
                disabled={busy}
                onPickSaved={() => addRows.onPickSaved({ name, days: days ?? SHARED_LIST_DAYS_DEFAULT, memos })}
                onSearch={addRows.onSearch}
              />
            )}

            <div style={{ margin: '18px 0 12px' }}>
              <p style={{ ...META, color: 'var(--fg-2)', margin: 0 }}>
                {asLines(t.raw('create.info')).map((line) => (
                  <span key={line} style={{ display: 'block' }}>
                    <JpText text={line} />
                  </span>
                ))}
              </p>
            </div>
          </div>
        )
      }
    </SheetFrame>
  )
}
