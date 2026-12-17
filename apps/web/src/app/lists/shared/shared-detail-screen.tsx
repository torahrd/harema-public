'use client'

import { APIProvider } from '@vis.gl/react-google-maps'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useState } from 'react'
import { sharedListHref, sharedListPath } from '@harema/shared/constants'
import { countPlaceKinds, deleteConfirmKey, removeConfirmKey } from '@harema/shared/shared-list-confirm'
import { clientEnv } from '@/env/client'
import { markSessionNotice } from '@/lib/session-notice'
import { takeSharedAddedNotice } from '@/lib/shared-lists/added-notice'
import { discardCreateDraft, putCreateDraft } from '@/lib/shared-lists/create-draft'
import { needsConsentNotice, newAddDraft, pickHref } from '@/lib/shared-lists/draft-flow'
import { elapsedDays, formatSharedDate, minExpiryDays, parseExpiryDays } from '@/lib/shared-lists/expiry-format'
import type { OwnSharedListDetail, OwnSharedListPlace } from '@/lib/shared-lists/share-deps'
import { FullViewportShell } from '@/app/full-viewport-shell'
import { JpText } from '../../_ui/jp-text'
import { ConsentNoticeDialog, type ConsentNoticeContent } from '../../map/consent-notice-dialog'
import { GoogleAttribution } from '../../saved/google-attribution'
import { LABEL_JA, META, NUM, heading } from '../../text-styles'
import {
  addSharedListPlaces,
  deleteSharedList,
  removeSharedListPlace,
  setSharedListExpiry,
  updateSharedListMemo,
} from '../../shared-list/actions'
import { SharedToastSlot, useSharedToast, type SharedToastVariant } from '../../shared-list/shared-toast'
import { VotersLine } from '../../shared-list/voters-line'
import { SheetFrame } from '../list-sheet'
import { SharedConfirmDialog } from './confirm-dialog'
import { copyText } from './copy-text'
import { SMALL_BUTTON_STYLE, fieldStyle } from './field-style'
import { MemoField } from './memo-field'
import { PlaceAddRows } from './place-add-rows'
import { usePlaceNames } from './place-names'
import { SearchPlaceSheet } from './search-place-sheet'

/**
 * 作った人の一時リストの詳細(「リスト」の画面の一時リストの行を押した先・`/lists/shared/[id]`。承認済みの画像 G-3・G-1c)。
 * 上から: 頭(戻る・一時リストの名前)・件数と期限・「リンクをコピーする →」・「リンクを開く ↗」(新しいタブで `/s/<token>`)・
 * 期限(日数の欄と「変更する」・終わる日時・作成日時から数える旨)・店の行(番号・名前・メモの先頭・投票者の行(0 票の店は出さない)・票の数)・「一時リストを削除する」。
 * 店の行を押すとメモのシート(題 = 店の名前・専用のメモの欄・店が 2 件以上なら「この一時リストから外す」・「更新する →」)。
 * 外す・削除は確かめの窓を出してから行う。店の名前は今の一覧と同じ読み方(`usePlaceNames`。Place Details Pro 1 件・端末のメモリの入れ物)。
 * 名前・メモは `<bdi>` で包む(向きの文字の混入に備える。見る画面と同じ)。値は `tokens` を含むこの画面にだけ渡す(一覧には渡さない)。
 * 描き直しは Server Action の `revalidatePath` が行う(`router.refresh()` は呼ばない)。
 * 単位 temp-list-unsaved: 店の段の後に、保存していない店が 1 つ以上ある時は Google のロゴ(A12)、入口の門(`searchOpen`)が真の時は 2 行
 * 「+ 保存した店から選ぶ」(保存した店の一覧の選ぶ形へ。足す途中)・「+ 店を検索して入れる」(検索のシート → 保存していない店として入れる。
 * 改定のお知らせが要る人には先にお知らせ)。外す・削除の確かめの文は店の内訳から選ぶ(`shared-list-confirm`)。
 */

type SharedDetailScreenProps = {
  detail: OwnSharedListDetail
  /** 店ごとの票の数と投票者のニックネーム(投票した順。`shared_list_vote_counts`)。 */
  counts: readonly { position: number; votes: number; voters: readonly string[] }[]
  /** 新しい入口(店の後の 2 行)を出してよいか(DB の `shared_lists_search_open()`)。偽の時は今のまま。 */
  searchOpen: boolean
  /** 検証済みの本人(`getVerifiedUser()` の `sub`)。足す途中の下書きが本人の物かを照らすためだけに使う。 */
  userId: string
  /** 改定のお知らせの中身(お知らせが要る人だけ)。保存していない店を入れる時に先に出す。 */
  consentNotice: ConsentNoticeContent | null
}

export function SharedDetailScreen(props: SharedDetailScreenProps) {
  // 地図の SDK の言語は表示言語に合わせる。region は国の書式と順位の指定なので JP のまま(一覧と同じ)。
  const locale = useLocale()
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language={locale} region="JP">
      <SharedDetailView {...props} />
    </APIProvider>
  )
}

const Z_SHEET = 20
const Z_SEARCH = 30
const Z_CONFIRM = 40

function SharedDetailView({ detail, counts, searchOpen, userId, consentNotice }: SharedDetailScreenProps) {
  const router = useRouter()
  const t = useTranslations('web.sharedList')
  const lists = useTranslations('web.lists')
  const savedList = useTranslations('web.savedList')
  const sheetText = useTranslations('web.saveSheet')
  const baseId = useId()
  const { toast, visible, show, dismiss } = useSharedToast()

  // 保存した店の一覧の選ぶ形(足す途中)の帯で入れて戻ってきた時だけ「一時リストに入れました。」を出す(合図は読んだら消える)。
  useEffect(() => {
    if (takeSharedAddedNotice(detail.id)) show('shared-added')
  }, [detail.id, show])

  const { names, failed } = usePlaceNames(detail.places.map((place) => place.googlePlaceId))
  const votes = new Map(counts.map((entry) => [entry.position, entry.votes]))
  const voters = new Map(counts.map((entry) => [entry.position, entry.voters]))
  const link = sharedListHref(new URL(clientEnv.appUrl).origin, detail.token)

  // 期限: 日数の欄は「今の期限が作った日時から何日か」で始める。数え方は DB の規則(作った日時から数え、最小は経過日数 + 1)。
  const [now] = useState(() => Date.now())
  const minDays = minExpiryDays(detail.createdAt, now)
  const elapsed = elapsedDays(detail.createdAt, now)
  const [daysText, setDaysText] = useState(() =>
    String(Math.round((Date.parse(detail.expiresAt) - Date.parse(detail.createdAt)) / 86_400_000)),
  )
  const [daysFocused, setDaysFocused] = useState(false)
  const [daysTouched, setDaysTouched] = useState(false)
  const [expiryBusy, setExpiryBusy] = useState(false)
  const days = parseExpiryDays(daysText, minDays)
  const showDaysError = daysTouched && days === null
  const previewUntil = days === null ? null : formatSharedDate(Date.parse(detail.createdAt) + days * 86_400_000)

  const [editing, setEditing] = useState<OwnSharedListPlace | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  // 「+ 店を検索して入れる」: searching = 検索のシート・pendingAdd = お知らせの同意を待っている店・noticeAgreed = この画面で同意した・addBusy = 入れている間。
  const [searching, setSearching] = useState(false)
  const [pendingAdd, setPendingAdd] = useState<string | null>(null)
  const [noticeAgreed, setNoticeAgreed] = useState(false)
  const [addBusy, setAddBusy] = useState(false)
  const hasUnsaved = detail.places.some((place) => place.savedPlaceId === null)

  const toLogin = () => {
    markSessionNotice()
    router.replace('/login')
  }

  const copyLink = async () => {
    show((await copyText(link)) ? 'shared-copied' : 'shared-copy-failed')
  }

  const changeExpiry = async () => {
    setDaysTouched(true)
    if (days === null || expiryBusy) return
    setExpiryBusy(true)
    try {
      const result = await setSharedListExpiry({ sharedListId: detail.id, days })
      if (result.ok) {
        show('shared-expiry-changed')
      } else if (result.reason === 'unauthenticated') {
        toLogin()
      } else if (result.reason === 'gone') {
        show('shared-change-gone')
      } else if (result.reason === 'invalid_input') {
        // 日数が範囲の外。欄の下の文が出ているはず。
        setDaysTouched(true)
      } else {
        show('shared-error')
      }
    } catch {
      show('shared-error')
    } finally {
      setExpiryBusy(false)
    }
  }

  // 保存した店の一覧の選ぶ形へ(足す途中。前の下書きは捨てて、この一時リストに足す下書きを置く)。
  const pickSaved = () => {
    discardCreateDraft()
    putCreateDraft(userId, newAddDraft(detail.id))
    router.push(pickHref('add'))
  }

  // 検索で選んだ店を、保存していない店としてこの一時リストに入れる。同じ店が既に在れば入れない。結果は知らせで伝える。
  const addSearchedPlace = async (googlePlaceId: string) => {
    if (addBusy) return
    setAddBusy(true)
    try {
      const result = await addSharedListPlaces({ sharedListId: detail.id, items: [{ kind: 'unsaved', googlePlaceId }] })
      if (result.ok) {
        show('shared-added')
      } else if (result.reason === 'unauthenticated') {
        toLogin()
      } else if (result.reason === 'consent_required' && consentNotice !== null) {
        // 同意が要る(お知らせを先に出していなかった・改定が新しくなった)。お知らせを出し、同意の後に入れ直す。
        setNoticeAgreed(false)
        setPendingAdd(googlePlaceId)
      } else if (result.reason === 'limit' || result.reason === 'invalid_input') {
        show('shared-places-limit')
      } else if (result.reason === 'gone') {
        show('shared-change-gone')
      } else {
        show('shared-error')
      }
    } catch {
      show('shared-error')
    } finally {
      setAddBusy(false)
    }
  }

  const selectSearchedPlace = (googlePlaceId: string) => {
    // 既に入っている店は、入れずに閉じる。
    if (detail.places.some((place) => place.googlePlaceId === googlePlaceId)) return
    if (needsConsentNotice({ hasUnsaved: true, noticeDue: consentNotice !== null, agreed: noticeAgreed })) {
      setPendingAdd(googlePlaceId)
      return
    }
    void addSearchedPlace(googlePlaceId)
  }

  const confirmDelete = async () => {
    if (deleteBusy) return
    setDeleteBusy(true)
    try {
      const result = await deleteSharedList({ sharedListId: detail.id })
      if (result.ok) {
        router.replace('/lists')
        return
      }
      setDeleteOpen(false)
      if (result.reason === 'unauthenticated') toLogin()
      else show('shared-error')
    } catch {
      setDeleteOpen(false)
      show('shared-error')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <FullViewportShell>
      <header style={{ flex: 'none', height: 52, display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px' }}>
        <Link
          href="/lists"
          aria-label={lists('label')}
          style={{
            flex: 'none',
            width: 36,
            height: 36,
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--surface)',
          }}
        >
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
        </Link>
        <h1
          style={{
            ...heading(18),
            color: 'var(--fg-1)',
            margin: 0,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <bdi>{detail.name}</bdi>
        </h1>
      </header>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 20px 28px' }}>
        <p data-testid="shared-detail-meta" style={{ ...META, ...NUM, color: 'var(--fg-2)', margin: '4px 0 12px' }}>
          {t('meta', { n: detail.placeCount, date: formatSharedDate(detail.expiresAt) })}
        </p>

        <button
          type="button"
          className="btn-hairline"
          data-testid="shared-detail-copy"
          onClick={() => void copyLink()}
        >
          {t('link.copy')} <span className="arrow">→</span>
        </button>
        <a
          className="btn"
          data-testid="shared-detail-open"
          href={sharedListPath(detail.token)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ width: '100%', boxSizing: 'border-box', justifyContent: 'center', marginTop: 10 }}
        >
          {t('link.open')} <span aria-hidden>↗</span>
        </a>

        <div style={{ ...LABEL_JA, margin: '22px 0 8px' }}>{t('create.expiryLabel')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            className="sheet-field"
            data-testid="shared-detail-days"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={t('create.expiryLabel')}
            aria-invalid={showDaysError}
            value={daysText}
            disabled={expiryBusy}
            onFocus={() => setDaysFocused(true)}
            onBlur={() => {
              setDaysFocused(false)
              setDaysTouched(true)
            }}
            onChange={(event) => setDaysText(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            style={{ ...fieldStyle(daysFocused), ...NUM, width: 96, textAlign: 'right' }}
          />
          <span style={{ ...META, color: 'var(--fg-1)' }}>{t('create.expiryUnit')}</span>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            data-testid="shared-detail-expiry-change"
            disabled={expiryBusy}
            aria-busy={expiryBusy}
            onClick={() => void changeExpiry()}
            style={{ ...SMALL_BUTTON_STYLE, opacity: expiryBusy ? 0.5 : 1 }}
          >
            {t('detail.expiryChange')}
          </button>
        </div>
        {previewUntil !== null && (
          <p data-testid="shared-detail-expiry-until" style={{ ...META, ...NUM, color: 'var(--fg-2)', margin: '8px 0 0' }}>
            {t('create.expiryUntil', { date: previewUntil })}
          </p>
        )}
        {showDaysError && (
          <p role="alert" style={{ ...META, color: 'var(--akane-text)', margin: '4px 0 0' }}>
            {t('notice.expiryRange', { min: minDays })}
          </p>
        )}
        <p style={{ ...META, color: 'var(--fg-2)', margin: '4px 0 0' }}>
          <JpText
            text={t('detail.expiryNote', { created: formatSharedDate(detail.createdAt), days: elapsed, min: minDays })}
          />
        </p>

        <div style={{ ...LABEL_JA, margin: '22px 0 0' }}>{t('detail.placesHeading')}</div>
        <div data-testid="shared-detail-places">
          {detail.places.map((place, index) => {
            const name = names.get(place.googlePlaceId)
            const nameFailed = failed.has(place.googlePlaceId)
            return (
              <button
                key={place.position}
                type="button"
                data-testid="shared-detail-place"
                onClick={() => setEditing(place)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '12px 0',
                  border: 0,
                  borderBottom: '1px solid var(--border-subtle)',
                  background: 'transparent',
                  textAlign: 'left',
                  color: 'var(--fg-1)',
                  cursor: 'pointer',
                  font: 'inherit',
                }}
              >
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
                <span style={{ flex: 1, minWidth: 0 }}>
                  {name === undefined && !nameFailed ? (
                    <div className="saved-skeleton-bar" style={{ width: '45%', height: 10 }} />
                  ) : (
                    <span
                      style={{
                        ...META,
                        fontSize: 16,
                        lineHeight: '24px',
                        display: 'block',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <bdi>{name ?? savedList('detailsUnavailable')}</bdi>
                    </span>
                  )}
                  <span
                    data-testid="shared-detail-memo-preview"
                    style={{
                      ...META,
                      display: 'block',
                      color: 'var(--fg-2)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {place.memo === null || place.memo.trim() === '' ? t('detail.noMemo') : <bdi>{place.memo}</bdi>}
                  </span>
                  {(voters.get(place.position) ?? []).length > 0 && (
                    // 3 行目: 投票者(投票した順・0 票の店は出さない)。見る画面と同じ文。… で切らず、句読点の後で折る(V-2 の B の 4)。
                    <span data-testid="shared-detail-voters" style={{ ...META, display: 'block', color: 'var(--fg-2)', overflowWrap: 'anywhere' }}>
                      <VotersLine names={voters.get(place.position) ?? []} />
                    </span>
                  )}
                </span>
                <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span data-testid="shared-detail-votes" style={{ ...META, ...NUM, color: 'var(--fg-2)' }}>
                    {t('view.votes', { n: votes.get(place.position) ?? 0 })}
                  </span>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--fg-3)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </span>
              </button>
            )
          })}
        </div>

        {/* 保存していない店(Places のデータ)を地図なしに出すので、Google のロゴを店の段の後・2 行の前に置く(A12・仕様 §4.4)。 */}
        {hasUnsaved && <GoogleAttribution />}
        {searchOpen && <PlaceAddRows disabled={addBusy} onPickSaved={pickSaved} onSearch={() => setSearching(true)} />}

        <button
          type="button"
          className="btn"
          data-testid="shared-detail-delete"
          onClick={() => setDeleteOpen(true)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            justifyContent: 'center',
            marginTop: 22,
            color: 'var(--akane-text)',
          }}
        >
          {t('detail.deleteButton')}
        </button>
      </div>

      {editing !== null && (
        <MemoSheet
          key={editing.position}
          baseId={baseId}
          sharedListId={detail.id}
          place={editing}
          name={names.get(editing.googlePlaceId) ?? null}
          canRemove={detail.places.length >= 2}
          onClosed={(outcome) => {
            setEditing(null)
            if (outcome !== null) show(outcome)
          }}
          onLogin={toLogin}
          updateLabel={sheetText('ctaEdit')}
        />
      )}

      {searching && (
        <SearchPlaceSheet
          zBase={Z_SEARCH}
          onSelect={selectSearchedPlace}
          onError={() => show('shared-error')}
          onClosed={() => setSearching(false)}
        />
      )}

      {pendingAdd !== null && consentNotice !== null && (
        // 改定のお知らせ(地図で出す今の部品。文・ボタン・動きとも変えない)。同意の後に、選んだ店をそのまま入れる。
        <ConsentNoticeDialog
          notice={consentNotice}
          onAgreed={() => {
            const googlePlaceId = pendingAdd
            setNoticeAgreed(true)
            setPendingAdd(null)
            void addSearchedPlace(googlePlaceId)
          }}
        />
      )}

      {deleteOpen && (
        <SharedConfirmDialog
          zBase={Z_CONFIRM}
          title={t('detail.deleteConfirmTitle')}
          body={t(deleteConfirmKey(countPlaceKinds(detail.places)), { name: detail.name })}
          confirmLabel={sheetText('deleteLabel')}
          pending={deleteBusy}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={() => void confirmDelete()}
        />
      )}

      <SharedToastSlot toast={toast} visible={visible} onDismiss={dismiss} />
    </FullViewportShell>
  )
}

/**
 * 店のメモのシート(承認済みの画像 G-3 の 8・G-1c の 5/6)。題 = 店の名前。専用のメモの欄(空で保存した店のメモがあれば灰色の字と「このメモを使う」)・
 * 店が 2 件以上の時だけ「この一時リストから外す」(確かめの窓を出してから外す)・「更新する →」。
 * 閉じた時に `onClosed(知らせ)`(知らせの無い閉じ方は null)。
 */
function MemoSheet({
  baseId,
  sharedListId,
  place,
  name,
  canRemove,
  onClosed,
  onLogin,
  updateLabel,
}: {
  baseId: string
  sharedListId: string
  place: OwnSharedListPlace
  name: string | null
  canRemove: boolean
  onClosed: (outcome: SharedToastVariant | null) => void
  onLogin: () => void
  updateLabel: string
}) {
  const t = useTranslations('web.sharedList')
  const savedList = useTranslations('web.savedList')
  const [memo, setMemo] = useState(place.memo ?? '')
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [outcome, setOutcome] = useState<SharedToastVariant | null>(null)
  const title = name ?? savedList('detailsUnavailable')

  const update = async (close: () => void) => {
    if (busy) return
    setBusy(true)
    try {
      const result = await updateSharedListMemo({
        sharedListId,
        position: place.position,
        memo: memo.trim() === '' ? null : memo,
      })
      if (result.ok) setOutcome('shared-updated')
      else if (result.reason === 'unauthenticated') {
        onLogin()
        return
      } else setOutcome(result.reason === 'gone' ? 'shared-change-gone' : 'shared-error')
      close()
    } catch {
      setOutcome('shared-error')
      close()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (close: () => void) => {
    if (busy) return
    setBusy(true)
    try {
      const result = await removeSharedListPlace({ sharedListId, position: place.position })
      if (result.ok) setOutcome('shared-removed')
      else if (result.reason === 'unauthenticated') {
        onLogin()
        return
      } else setOutcome(result.reason === 'gone' ? 'shared-change-gone' : 'shared-error')
      setConfirmOpen(false)
      close()
    } catch {
      setOutcome('shared-error')
      setConfirmOpen(false)
      close()
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetFrame
      zBase={Z_SHEET}
      title={title}
      onClosed={() => onClosed(outcome)}
      holdBaseline
      lockClose={busy}
      overlay={(api) =>
        confirmOpen ? (
          <SharedConfirmDialog
            zBase={Z_CONFIRM}
            title={t('remove.confirmTitle')}
            body={t(removeConfirmKey(place), { name: title })}
            confirmLabel={t('remove.confirm')}
            pending={busy}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => void remove(api.close)}
          />
        ) : null
      }
      footer={(api) => (
        <button
          type="button"
          className="btn-hairline"
          data-testid="shared-memo-update"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void update(api.close)}
          style={busy ? { opacity: 0.5, cursor: 'default' } : undefined}
        >
          {updateLabel} <span className="arrow">→</span>
        </button>
      )}
    >
      {() => (
        <div style={{ opacity: busy ? 0.5 : 1 }}>
          <div style={{ ...LABEL_JA, margin: '4px 0 8px' }}>{t('detail.memoSheetLabel')}</div>
          <MemoField
            id={`${baseId}-memo-sheet`}
            ariaLabel={t('detail.memoSheetLabel')}
            value={memo}
            onChange={setMemo}
            savedMemo={place.savedMemo}
            disabled={busy}
          />
          <p style={{ ...META, color: 'var(--fg-2)', margin: '8px 0 0' }}>
            <JpText text={t('detail.memoSheetHelp')} />
          </p>
          {canRemove && (
            <button
              type="button"
              className="btn"
              data-testid="shared-remove-place"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                justifyContent: 'center',
                margin: '16px 0 4px',
                color: 'var(--akane-text)',
              }}
            >
              {t('remove.button')}
            </button>
          )}
        </div>
      )}
    </SheetFrame>
  )
}
