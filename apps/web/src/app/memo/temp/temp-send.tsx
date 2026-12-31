'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { MEMO_ROW, canSendTemp, cutListName, findTimedOutTemp, googleNamed, removeTempItem, setTempMemo, tempCreateInput, tempItemKey, type MemoRow, type TempDraft, type TempDraftItem } from '@harema/shared/memo'
import { legalPath, matchLocale } from '@harema/shared/i18n'
import { createSharedList, readSavedPlaceMemos, readTempLists } from '@/app/shared-list/actions'
import { asLines } from '@/i18n/lines'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import { expiryMs } from '@/lib/shared-lists/expiry-format'
import type { TempListSummary } from '@/lib/shared-lists/summary'
import { useMemoApp } from '../memo-context'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoIcon } from '../ui/memo-icon'
import { TempExpirySheet } from './temp-expiry-sheet'
import { TempHead, TempRow, useTempName, useTempNotes, type TempShop } from './temp-parts'
import { TempCheck, TempLines, useTempDate } from './temp-ui'
import { TempShopSheet } from './temp-shop-sheet'
import { useTemp } from './use-temp-draft'

/** 期限の字を合わせ直す間(期限は、送った時から数える)。 */
const TICK_MS = 15_000

/** 下書きの店を、行に出す形にする。保存した店は今の行から(名前を直した物が出る)。 */
function shopOf(item: TempDraftItem, rows: readonly MemoRow[]): TempShop {
  switch (item.kind) {
    case 'saved': {
      const row = rows.find(({ id }) => id === item.savedPlaceId)
      return row ?? { shopName: null, googlePlaceId: item.googlePlaceId, genre: null, area: null, listIds: [] }
    }
    case 'unsaved':
      return { shopName: item.shopName, googlePlaceId: item.googlePlaceId, genre: null, area: item.area, listIds: [] }
    case 'shop':
      return { shopName: item.shopName, googlePlaceId: null, genre: item.genre, area: item.area, listIds: [] }
    case 'text':
      return { shopName: item.shopName, googlePlaceId: null, genre: null, area: item.area, listIds: [] }
  }
}

export type TempSendProps = {
  draft: TempDraft
  /** 一番前に出ているか(書く所が上に在る時は偽)。 */
  active: boolean
  onBack: () => void
  onWrite: () => void
  /**
   * 一時リストができた。`token` は、送り先の一覧に渡すリンクの値(答えが届かず、読み直して見つけた時は null = 開くだけ)。
   * 押した手の中の印が残るうちに呼ぶ。
   */
  onSent: (list: TempListSummary, token: string | null) => void
  /** 送っている間は真(画面を閉じさせない)。 */
  onBusy: (busy: boolean) => void
}

/** 送る前の確かめ。名前・期限・店ごとのメモ・同意。 */
export function TempSend({ draft, active, onBack, onWrite, onSent, onBusy }: TempSendProps) {
  const t = useTranslations('web.sharedList')
  const listText = useTranslations('web.lists')
  const login = useTranslations('web.login')
  const memoText = useTranslations('memo.common')
  const locale = matchLocale([useLocale()])
  const { note, ensureConsent } = useMemoApp()
  const { store, state, rows, lists, shopsOpen, shopsGate, canWrite } = useTemp()
  const notes = useTempNotes()
  const { until } = useTempDate()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])
  const [agreed, setAgreed] = useState(false)
  const [expiryOpen, setExpiryOpen] = useState(false)
  const [shopKey, setShopKey] = useState<string | null>(null)
  const composingRef = useRef(false)
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const item = shopKey === null ? undefined : draft.items.find((one) => tempItemKey(one) === shopKey)
  const shops = draft.items.map((one) => ({ item: one, key: tempItemKey(one), shop: shopOf(one, rows) }))

  /** 今の下書きに書く(往復の間は書かせない)。 */
  const change = (next: (draft: TempDraft) => TempDraft) => {
    const current = store.get().draft
    if (current !== null && !busyRef.current) store.setDraft(next(current))
  }

  /** 答えが届かなかった時に、できていた一時リストを探す。 */
  const findSent = async (knownIds: readonly string[]): Promise<TempListSummary | null> => {
    const read = await runAction(() => readTempLists())
    if (!read.ok) return null
    const id = findTimedOutTemp(knownIds, { name: draft.name, placeCount: draft.items.length }, read.lists)
    return read.lists.find((list) => list.id === id) ?? null
  }
  const send = async () => {
    if (busyRef.current || !canSendTemp(draft, agreed)) return
    busyRef.current = true
    setBusy(true)
    onBusy(true)
    const knownIds = state.summaries.lists.map(({ id }) => id)
    // 投げた時も、できているかもしれない。
    const create = (names: boolean) =>
      runAction(() => createSharedList(tempCreateInput(draft, names))).catch(() => ({ ok: false, reason: 'timeout' }) as const)
    try {
      let result = await create(shopsOpen)
      if (!result.ok && result.reason === 'consent_required') {
        if (!(await ensureConsent())) return
        result = await create(shopsGate)
      }
      if (result.ok) {
        const { id, token, expires_at: expiresAt } = result.list
        const createdAt = new Date(expiryMs(Date.parse(expiresAt), -draft.days)).toISOString()
        onSent({ id, name: draft.name.trim(), placeCount: draft.items.length, expiresAt, createdAt, votes: 0 }, token)
        return
      }
      if (result.reason === 'timeout') {
        const found = await findSent(knownIds)
        if (found !== null) {
          onSent(found, null)
          return
        }
      }
      if (result.reason === 'unauthenticated') leaveToLogin()
      else note(result.reason === 'limit' ? notes.countLimit : notes.failed)
    } catch {
      note(notes.failed)
    } finally {
      busyRef.current = false
      setBusy(false)
      onBusy(false)
    }
  }

  const sheetOpen = expiryOpen || item !== undefined
  return (
    <>
      <div className="memo-over mt-screen mt-send" inert={sheetOpen}>
        <div className="mt-scroll" inert={busy}>
          <TempHead title={t('temp.sendTitle')} onBack={onBack} held={busy} />
          <div className="mt-setting mt-setting-first">
            <span className="mt-setting-side">{listText('nameLabel')}</span>
            <span className="mt-field">
              <input
                type="text"
                value={draft.name}
                placeholder={t('create.namePlaceholder')}
                aria-label={listText('nameLabel')}
                autoComplete="off"
                enterKeyHint="done"
                onChange={(event) => {
                  // 変換の途中で切ると、打っている字が壊れる。確定した時に切る。
                  const { value } = event.target
                  change((current) => ({ ...current, name: composingRef.current ? value : cutListName(value) }))
                }}
                onCompositionStart={() => {
                  composingRef.current = true
                }}
                onCompositionEnd={(event) => {
                  composingRef.current = false
                  const { value } = event.currentTarget
                  change((current) => ({ ...current, name: cutListName(value) }))
                }}
                onKeyDown={(event) => {
                  // Safari は変換を確定する Enter を keyCode 229 で送る。
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
                  event.preventDefault()
                  event.currentTarget.blur()
                }}
              />
            </span>
          </div>
          <div className="mt-setting">
            <span className="mt-setting-side" aria-hidden="true">
              {t('create.expiryLabel')}
            </span>
            <button
              type="button"
              className="mt-link memo-press"
              aria-label={`${t('create.expiryLabel')} ${until(expiryMs(now, draft.days))}`}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true })
                setExpiryOpen(true)
              }}
            >
              {until(expiryMs(now, draft.days))}
            </button>
          </div>
          <div className="mt-rows">
            {shops.map(({ key, shop }) => {
              const memo = draft.memos[key]
              return (
                <TempRow
                  key={key}
                  shop={shop}
                  lists={lists}
                  memo={
                    memo === undefined ? (
                      <span className="mt-memo mt-write-memo">{t('temp.writeMemo')}</span>
                    ) : (
                      <bdi className="mt-memo">{memo}</bdi>
                    )
                  }
                  onPress={() => setShopKey(key)}
                />
              )
            })}
            {googleNamed(shops.map(({ shop }) => shop)) && <MemoGoogleMark className="ml-google" />}
          </div>
          {canWrite && <TempPen onPress={onWrite} label={memoText('write')} />}
        </div>
        <div className="mt-foot">
          <div className="mt-foot-note">
            <TempLines text={[t('consent.body'), asLines(t.raw('create.info'))[0] ?? '']} />
          </div>
          <label className="mt-consent">
            <input
              type="checkbox"
              checked={agreed}
              disabled={busy}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <TempCheck on={agreed} square />
            <span>
              {login.rich('consentTerms', {
                ph: (chunks) => <span className="mt-phrase">{chunks}</span>,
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
          <div className="mt-actions" data-end="">
            <button
              type="button"
              className="memo-press"
              disabled={busy || !canSendTemp(draft, agreed)}
              aria-busy={busy}
              onClick={() => void send()}
            >
              {t('temp.send')}
            </button>
          </div>
        </div>
      </div>
      {active && expiryOpen && (
        <TempExpirySheet
          days={draft.days}
          createdAt={null}
          busy={false}
          onClose={() => setExpiryOpen(false)}
          onDone={(days) => {
            change((current) => ({ ...current, days }))
            setNow(Date.now())
            setExpiryOpen(false)
          }}
        />
      )}
      {active && item !== undefined && shopKey !== null && (
        <DraftShopSheet
          key={shopKey}
          item={item}
          shop={shopOf(item, rows)}
          memo={draft.memos[shopKey] ?? ''}
          onClose={() => setShopKey(null)}
          onRemove={() => {
            change((current) => removeTempItem(current, shopKey))
            setShopKey(null)
          }}
          onDone={(memo) => {
            change((current) => setTempMemo(current, shopKey, memo))
            setShopKey(null)
          }}
        />
      )}
    </>
  )
}

/** 店の並びの下のペン。 */
export function TempPen({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button type="button" className="mt-side mt-pen memo-press" aria-label={label} onClick={onPress}>
      <MemoIcon name="pencil" size={MEMO_ROW.pencil} />
    </button>
  )
}

/** 送る前の店の窓。保存した店の普段のメモは、開いた時に読む(読めない時は出さないだけ)。 */
function DraftShopSheet({
  item,
  shop,
  memo,
  onClose,
  onRemove,
  onDone,
}: {
  item: TempDraftItem
  shop: TempShop
  memo: string
  onClose: () => void
  onRemove: () => void
  onDone: (memo: string) => void
}) {
  const name = useTempName(shop, true)
  const savedPlaceId = item.kind === 'saved' ? item.savedPlaceId : null
  const [savedMemo, setSavedMemo] = useState<string | null>(null)
  const read = useCallback(async (id: string) => {
    const result = await runAction(() => readSavedPlaceMemos({ savedPlaceIds: [id] })).catch(() => null)
    return result?.ok === true ? (result.memos.find((one) => one.savedPlaceId === id)?.memo ?? null) : null
  }, [])
  useEffect(() => {
    if (savedPlaceId === null) return
    let live = true
    void read(savedPlaceId).then((found) => {
      if (live) setSavedMemo(found)
    })
    return () => {
      live = false
    }
  }, [savedPlaceId, read])
  return (
    <TempShopSheet
      name={name}
      memo={memo}
      savedMemo={savedMemo}
      busy={false}
      onClose={onClose}
      onRemove={onRemove}
      onDone={onDone}
    />
  )
}
