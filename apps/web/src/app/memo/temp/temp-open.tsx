'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { sharedListPath } from '@harema/shared/constants'
import { googleNamed, type MemoRow } from '@harema/shared/memo'
import { countPlaceKinds, deleteConfirmKey, removeConfirmKey } from '@harema/shared/shared-list-confirm'
import {
  deleteSharedList,
  readTempList,
  removeSharedListPlace,
  setSharedListExpiry,
  updateSharedListMemo,
} from '@/app/shared-list/actions'
import { asLines } from '@/i18n/lines'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import type { OwnSharedListPlace } from '@/lib/shared-lists/share-deps'
import type { TempListSummary } from '@/lib/shared-lists/summary'
import { copyText } from '../../lists/shared/copy-text'
import { useMemoApp, type MemoNoteInput } from '../memo-context'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoIcon } from '../ui/memo-icon'
import { TempExpirySheet } from './temp-expiry-sheet'
import { TempHead, TempRow, sentNote, useTempName, useTempNotes, type TempShop } from './temp-parts'
import { TempConfirm, TempLines, useTempDate, useTempVotes } from './temp-ui'
import { TempPen } from './temp-send'
import { TempShopSheet } from './temp-shop-sheet'
import { sendLink, tempLink, type SendLinkResult } from './send-link'
import { useTabBack, useTemp } from './use-temp-draft'

const DAY_MS = 24 * 60 * 60 * 1000

/** 作った日時から、今の期限までの日数。 */
function daysOf(list: Pick<TempListSummary, 'createdAt' | 'expiresAt'>): number {
  return Math.round((Date.parse(list.expiresAt) - Date.parse(list.createdAt)) / DAY_MS)
}

/** 場所の前の線は、今の行のリストの色。 */
function shopOf(place: OwnSharedListPlace, rows: readonly MemoRow[]): TempShop {
  const listIds = rows.find((row) => row.id === place.savedPlaceId)?.listIds ?? []
  return { shopName: place.shopName, googlePlaceId: place.googlePlaceId, genre: place.genre, area: place.area, listIds }
}

export type TempOpenProps = {
  list: TempListSummary
  /** 一番前に出ているか。前に出るたびに、中身と票を読む。 */
  active: boolean
  onBack: () => void
  /** 「保存した店から選ぶ」。 */
  onPickSaved: () => void
  onWrite: () => void
}

/** 作った一時リストを開いた所。 */
export function TempOpen({ list, active, onBack, onPickSaved, onWrite }: TempOpenProps) {
  const t = useTranslations('web.sharedList')
  const sheet = useTranslations('web.saveSheet')
  const memoText = useTranslations('memo.common')
  const { note, refresh } = useMemoApp()
  const { store, state, rows, lists, canWrite } = useTemp()
  const notes = useTempNotes()
  const { until } = useTempDate()
  const votesText = useTempVotes()
  const tellSent = (result: SendLinkResult) => {
    const told = sentNote(result, notes)
    if (told !== null) note(told)
  }
  const opened = state.opened.get(list.id)
  const [failed, setFailed] = useState(false)
  const [sheetAt, setSheetAt] = useState<'expiry' | 'delete' | { position: number; removing: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const { id } = list

  /** 消えていた・期限が過ぎていた。手元の要約から外すと、外枠がこの画面を閉じる。 */
  const drop = useCallback(
    (told: MemoNoteInput) => {
      store.removeList(id)
      refresh()
      note(told)
    },
    [store, id, refresh, note],
  )
  const readRef = useRef(0)
  /** 窓か往復が終わるまで待たせている読み直しが在るか。 */
  const waitingRef = useRef(false)
  const read = useCallback(async () => {
    const at = (readRef.current += 1)
    waitingRef.current = false
    const result = await runAction(() => readTempList(id)).catch(() => null)
    if (readRef.current !== at) return
    if (result === null || (!result.ok && result.reason === 'failed')) {
      setFailed(true)
      // 前に読んだ物を出している時は、そこに文を出す所が無い。
      if (store.get().opened.has(id)) note(notes.failed)
      return
    }
    if (!result.ok) {
      if (result.reason === 'unauthenticated') leaveToLogin()
      else drop(notes.gone)
      return
    }
    setFailed(false)
    const { detail, counts } = result
    store.putOpened({ detail, counts })
    const votes = counts.reduce((sum, count) => sum + count.votes, 0)
    const known = store.get().summaries.lists.find((one) => one.id === id)
    if (known !== undefined && (known.votes !== votes || known.placeCount !== detail.places.length || known.expiresAt !== detail.expiresAt)) {
      store.putList({ ...known, votes, placeCount: detail.places.length, expiresAt: detail.expiresAt })
    }
  }, [id, store, drop, note, notes])
  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => void read(), 0)
    return () => window.clearTimeout(timer)
  }, [active, read])
  // 窓を開いて書いている間に読むと、店や一時リストが消えていた時に、窓ごと閉じて書いた字が無くなる。往復の間に読むと、変える前の値が後から届く。
  // どちらも、終わってから 1 回読む。
  // 窓を開いた店が無くなった時は、窓も出ていない。
  const covered =
    typeof sheetAt === 'object' && sheetAt !== null
      ? opened?.detail.places.some(({ position }) => position === sheetAt.position) === true
      : sheetAt !== null
  const idle = active && !covered && !busy
  const onTabBack = useCallback(() => {
    if (idle && !busyRef.current) void read()
    else if (active) waitingRef.current = true
  }, [active, idle, read])
  useTabBack(onTabBack)
  useEffect(() => {
    if (idle && waitingRef.current) void read()
  }, [idle, read])

  /** 1 つずつ送る。`run` が真を返したら、窓を閉じる。 */
  const hold = async (run: () => Promise<boolean>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      if (await run()) setSheetAt(null)
    } catch {
      note(notes.failed)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  /** 変えられなかった時の知らせ。真なら窓も閉じる。 */
  const fail = (reason: string): boolean => {
    if (reason === 'unauthenticated') leaveToLogin()
    else if (reason === 'gone') {
      drop(notes.changeGone)
      return true
    } else note(notes.failed)
    return false
  }

  const changeExpiry = (days: number) =>
    hold(async () => {
      if (days === daysOf(list)) return true
      const result = await runAction(() => setSharedListExpiry({ sharedListId: id, days }))
      if (!result.ok) return fail(result.reason)
      store.putList({ ...list, expiresAt: result.expiresAt })
      refresh()
      note({ tone: 'done', body: t('notice.expiryChanged') })
      return true
    })
  const changeMemo = (place: OwnSharedListPlace, memo: string) =>
    hold(async () => {
      if (memo === (place.memo ?? '')) return true
      const input = { sharedListId: id, position: place.position, memo: memo === '' ? null : memo }
      const result = await runAction(() => updateSharedListMemo(input))
      if (!result.ok) return fail(result.reason)
      note({ tone: 'done', body: sheet('toastUpdated') })
      void read()
      return true
    })
  const remove = (place: OwnSharedListPlace) =>
    hold(async () => {
      const result = await runAction(() => removeSharedListPlace({ sharedListId: id, position: place.position }))
      if (!result.ok) {
        // 別の画面で外されていた・最後の 1 店になっていた。読み直して、今の中身を出す。
        void read()
        return fail(result.reason === 'gone' ? 'failed' : result.reason)
      }
      store.putList({ ...list, placeCount: Math.max(0, list.placeCount - 1) })
      refresh()
      note({ tone: 'done', body: t('remove.removed') })
      void read()
      return true
    })
  const deleteList = () =>
    hold(async () => {
      const result = await runAction(() => deleteSharedList({ sharedListId: id }))
      if (!result.ok) return fail(result.reason)
      // 画面を閉じる(履歴を戻す)より先に読み直しを始める。読み直しの間の履歴の動きは、外枠が Next.js に渡さない。
      refresh()
      store.removeList(id)
      return true
    })

  const detail = opened?.detail
  const places = detail?.places ?? []
  const counts = new Map(opened?.counts.map((count) => [count.position, count]))
  const editing = typeof sheetAt === 'object' && sheetAt !== null ? places.find((place) => place.position === sheetAt.position) : undefined
  const removing = typeof sheetAt === 'object' && sheetAt !== null && sheetAt.removing
  return (
    <>
      <div className="memo-over mt-screen mt-opened" inert={sheetAt === 'expiry' || sheetAt === 'delete' || editing !== undefined}>
        <TempHead
          title={<bdi>{list.name}</bdi>}
          onBack={onBack}
          right={
            <button
              type="button"
              className="mt-head-send mt-link memo-press"
              disabled={detail === undefined}
              onClick={() => {
                if (detail !== undefined) void sendLink(detail).then(tellSent)
              }}
            >
              {t('temp.send')}
            </button>
          }
        />
        <div className="mt-side mt-under">
          <button
            type="button"
            className="mt-link memo-press"
            aria-label={`${t('create.expiryLabel')} ${until(list.expiresAt)}`}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })
              setSheetAt('expiry')
            }}
          >
            {until(list.expiresAt)}
          </button>
        </div>
        {failed && detail === undefined && (
          <p role="alert" className="mt-side mt-note mt-failed">
            <TempLines text={[notes.failed.body, notes.failed.tail ?? '']} />
          </p>
        )}
        {detail !== undefined && (
          <>
            <div className="mt-rows">
              {places.map((place) => {
                const count = counts.get(place.position)
                return (
                  <TempRow
                    key={place.position}
                    shop={shopOf(place, rows)}
                    lists={lists}
                    votes={count === undefined || count.votes === 0 ? null : votesText(count.votes, count.voters)}
                    onPress={() => setSheetAt({ position: place.position, removing: false })}
                  />
                )
              })}
              {googleNamed(places) && <MemoGoogleMark className="ml-google" />}
            </div>
            {canWrite && <TempPen onPress={onWrite} label={memoText('write')} />}
            <div className="mt-side mt-tools">
              <button type="button" className="mt-link memo-press" onClick={onPickSaved}>
                {t('create.pickSaved')}
              </button>
            </div>
            <div className="mt-side mt-tools">
              <a href={sharedListPath(detail.token)} target="_blank" rel="noopener noreferrer" className="mt-link memo-press">
                {t('link.open')}
              </a>
            </div>
            <div className="mt-side mt-tools">
              <button
                type="button"
                className="mt-link memo-press"
                onClick={() => void copyText(tempLink(detail.token)).then((ok) => tellSent(ok ? 'copied' : 'copyFailed'))}
              >
                {t('link.copy')}
              </button>
            </div>
            <div className="mt-delete">
              <button
                type="button"
                className="memo-press"
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  setSheetAt('delete')
                }}
              >
                <MemoIcon name="trash" size={21} />
                {sheet('deleteLabel')}
              </button>
            </div>
          </>
        )}
      </div>
      {active && sheetAt === 'expiry' && (
        <TempExpirySheet
          days={daysOf(list)}
          createdAt={list.createdAt}
          busy={busy}
          onClose={() => setSheetAt(null)}
          onDone={(days) => void changeExpiry(days)}
        />
      )}
      {active && editing !== undefined && (
        <PlaceSheet
          key={editing.position}
          place={editing}
          busy={busy}
          removing={removing}
          canRemove={places.length >= 2}
          onClose={() => setSheetAt(null)}
          onAskRemove={(on) => setSheetAt({ position: editing.position, removing: on })}
          onRemove={() => void remove(editing)}
          onDone={(memo) => void changeMemo(editing, memo)}
        />
      )}
      {active && sheetAt === 'delete' && detail !== undefined && (
        <TempConfirm
          title={asLines(t.raw('detail.deleteConfirmTitle'))}
          body={t(deleteConfirmKey(countPlaceKinds(places)), { name: list.name })}
          confirmLabel={sheet('deleteLabel')}
          pending={busy}
          onCancel={() => setSheetAt(null)}
          onConfirm={() => void deleteList()}
        />
      )}
    </>
  )
}

/** 作った後の店の窓と、外す確かめ。 */
function PlaceSheet({
  place,
  busy,
  removing,
  canRemove,
  onClose,
  onAskRemove,
  onRemove,
  onDone,
}: {
  place: OwnSharedListPlace
  busy: boolean
  removing: boolean
  canRemove: boolean
  onClose: () => void
  onAskRemove: (on: boolean) => void
  onRemove: () => void
  onDone: (memo: string) => void
}) {
  const t = useTranslations('web.sharedList')
  const name = useTempName(place, true)
  return (
    <>
      <TempShopSheet
        name={name}
        memo={place.memo ?? ''}
        savedMemo={place.savedMemo}
        busy={busy}
        covered={removing}
        onClose={onClose}
        onRemove={canRemove ? () => onAskRemove(true) : undefined}
        onDone={onDone}
      />
      {removing && (
        <TempConfirm
          title={asLines(t.raw('remove.confirmTitle'))}
          body={t(removeConfirmKey(place), { name })}
          confirmLabel={t('remove.confirm')}
          pending={busy}
          onCancel={() => onAskRemove(false)}
          onConfirm={onRemove}
        />
      )}
    </>
  )
}
