'use client'

import { APIProvider } from '@vis.gl/react-google-maps'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { useMemo, useState } from 'react'
import { clientEnv } from '@/env/client'
import { discardCreateDraft, putCreateDraft, readCreateDraft } from '@/lib/shared-lists/create-draft'
import { itemsOverLimit, pickHref, withUnsavedPlace } from '@/lib/shared-lists/draft-flow'
import type { ConsentNoticeContent } from '../../map/consent-notice-dialog'
import type { PlaceDisplay } from '../../saved/types'
import type { SharedToastVariant } from '../../shared-list/shared-toast'
import { CreateSharedSheet, type CreateSheetFields, type CreateSheetOutcome } from './create-sheet'
import { SearchPlaceSheet } from './search-place-sheet'
import { usePlaceNames } from './place-names'

/**
 * 「リスト」の画面(`/lists`)で作成するシートを開く置き場(単位 temp-list-unsaved・PLAN 1.1)。
 * 作成するシートと「店を検索して入れる」のシートは店の名前と候補に Places を使うので、**シートを開いている間だけ** APIProvider で包む
 * (言語は `useLocale()` の値・`region="JP"`)。「リスト」の画面(`lists-screen.tsx`)は Maps と Places を import せず、
 * 開くだけでは地図の SDK を読まない(`lists-screen-wiring.test.mjs` の照合と同じ意図)。
 *
 * 中身は下書き(`create-draft.ts`・sessionStorage)から読む。下書きが無い・作る途中でない時は何も描かない。
 * 「+ 保存した店から選ぶ」は、入力(名前・日数・メモ)を下書きに置いて保存した店の一覧の選ぶ形(`/saved?pick=create`)へ行く。
 * 検索で選んだ店は、保存していない店として下書きに足す(同じ店が在れば足さない・20 店まで)。
 * 作成が済んだ時・閉じて取り消した時は下書きを捨てる。保存した店の一覧へ離れる時は捨てない(シートは閉じ終えずに消える)。
 * 呼ぶ側は、この部品を**最初の描画の後に**描く(sessionStorage を読むため)。
 */
export function CreateSheetHost({
  userId,
  consentNotice,
  onToast,
  onClosed,
}: {
  /** 検証済みの本人(`getVerifiedUser()` の `sub`)。下書きが本人の物かを照らすためだけに使う。 */
  userId: string
  consentNotice: ConsentNoticeContent | null
  onToast: (variant: SharedToastVariant) => void
  onClosed: (outcome: CreateSheetOutcome) => void
}) {
  // 地図の SDK の言語は表示言語に合わせる。region は国の書式と順位の指定なので JP のまま(一覧・詳細と同じ)。
  const locale = useLocale()
  return (
    <APIProvider apiKey={clientEnv.googleMapsApiKey} language={locale} region="JP">
      <HostView userId={userId} consentNotice={consentNotice} onToast={onToast} onClosed={onClosed} />
    </APIProvider>
  )
}

const Z_SHEET = 20
const Z_SEARCH = 30

function HostView({
  userId,
  consentNotice,
  onToast,
  onClosed,
}: {
  userId: string
  consentNotice: ConsentNoticeContent | null
  onToast: (variant: SharedToastVariant) => void
  onClosed: (outcome: CreateSheetOutcome) => void
}) {
  const router = useRouter()
  const [draft, setDraft] = useState(() => readCreateDraft(userId))
  const [searching, setSearching] = useState(false)
  const items = draft?.mode === 'create' ? draft.items : []
  const { names, failed } = usePlaceNames(items.map((item) => item.googlePlaceId))
  const displays = useMemo<ReadonlyMap<string, PlaceDisplay>>(
    () => new Map([...names].map(([id, displayName]) => [id, { displayName, formattedAddress: '' }])),
    [names],
  )
  if (draft === null || draft.mode !== 'create') return null

  const pickSaved = (fields: CreateSheetFields) => {
    putCreateDraft(userId, { ...draft, name: fields.name, days: fields.days, memos: { ...fields.memos } })
    router.push(pickHref('create'))
  }

  const selectPlace = (googlePlaceId: string) => {
    const next = withUnsavedPlace(draft.items, googlePlaceId)
    if (!next.added) return
    if (itemsOverLimit(next.items)) {
      onToast('shared-places-limit')
      return
    }
    const nextDraft = { ...draft, items: next.items }
    putCreateDraft(userId, nextDraft)
    setDraft(nextDraft)
  }

  return (
    <>
      <CreateSharedSheet
        zBase={Z_SHEET}
        items={draft.items}
        initial={{ name: draft.name, days: draft.days, memos: draft.memos }}
        displays={displays}
        failedIds={failed}
        ensureName={null}
        consentNotice={consentNotice}
        addRows={{ onPickSaved: pickSaved, onSearch: () => setSearching(true) }}
        onClosed={(outcome) => {
          // 作成が済んだ・閉じて取り消した。どちらも下書きは役目を終える。
          discardCreateDraft()
          onClosed(outcome)
        }}
      />
      {searching && (
        <SearchPlaceSheet
          zBase={Z_SEARCH}
          onSelect={selectPlace}
          onError={() => onToast('shared-error')}
          onClosed={() => setSearching(false)}
        />
      )}
    </>
  )
}
