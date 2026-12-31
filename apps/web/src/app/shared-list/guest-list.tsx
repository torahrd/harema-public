'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { TempCheck, useTempVotes } from '../memo/temp/temp-ui'

/** 受け取った人の画面の 1 店。`page.tsx` が、読んだ値だけから作る(Google は呼ばない)。 */
export type GuestPlace = {
  /** 並びの順(DB の値)。前に投票したニックネームの店を引く。 */
  position: number
  /** 行の id。投票する店を指す(作った人が店を入れ替えた後は無くなり、別の店に票が入らない)。 */
  rowId: string
  /** 作った人の側の名前。分からない時は null。 */
  name: string | null
  genre: string | null
  area: string | null
  /** 地図の枠の URL。書いた字だけの店と、鍵の無い環境では null。 */
  embedSrc: string | null
  /** 「Google マップで開く」。開ける物が無い店は null。 */
  mapsHref: string | null
  /** 出典。`name` は「Instagram で見る」の名前。 */
  source: { url: string; name: string } | null
  /** この一時リストだけのメモ。 */
  memo: string | null
  votes: number
  /** 投票した人のニックネーム(投票した順)。 */
  voters: readonly string[]
}

/** 押すと 1 店の画面が開く店か。番号も名前も無い店は、開く物が無い。 */
export function canOpen(place: GuestPlace): boolean {
  return place.name !== null || place.mapsHref !== null
}

/**
 * 受け取った人の一覧(名前・期限・店の行)。名前・ジャンル・場所・メモ・ニックネームは React の字として出し、`<bdi>` で包む
 * (方向を変える字で、見え方と中身が違う文にならないように)。
 */
export function GuestList({
  name,
  until,
  places,
  checkedId,
  onOpen,
  onCheck,
  children,
}: {
  name: string
  /** 「1月28日 20:00 まで」。 */
  until: string
  places: readonly GuestPlace[]
  /** 印の付いた店(投票した店か、今投票しようとしている店)。 */
  checkedId: string | null
  onOpen: (rowId: string) => void
  onCheck: (rowId: string) => void
  /** 店の並びの下。 */
  children: ReactNode
}) {
  const t = useTranslations('web.sharedList.temp')
  return (
    <>
      <header>
        <div className="memo-head mt-head">
          <span className="guest-brand">hareMa</span>
          <h1 className="mt-title">
            <bdi>{name}</bdi>
          </h1>
        </div>
        <p className="mt-side mt-under">{until}</p>
      </header>
      <div className="guest-column" aria-hidden="true">
        {t('voteColumn')}
      </div>
      <ul className="guest-rows" aria-label={name}>
        {places.map((place) => (
          <GuestRow
            key={place.rowId}
            place={place}
            checked={place.rowId === checkedId}
            onOpen={() => onOpen(place.rowId)}
            onCheck={() => onCheck(place.rowId)}
          />
        ))}
      </ul>
      {children}
    </>
  )
}

function GuestRow({
  place,
  checked,
  onOpen,
  onCheck,
}: {
  place: GuestPlace
  checked: boolean
  onOpen: () => void
  onCheck: () => void
}) {
  const t = useTranslations('web.sharedList.temp')
  const votesText = useTempVotes()
  const { name, area, memo } = place
  const text = (
    <>
      {name !== null ? (
        <bdi className="memo-name">{name}</bdi>
      ) : (
        canOpen(place) && <span className="mt-link">{t('viewOnMap')}</span>
      )}
      {(area !== null || place.votes > 0) && (
        <span className="memo-place mt-place">
          {area !== null && <bdi className="memo-place-text">{area}</bdi>}
          {place.votes > 0 && <bdi className="mt-votes">{votesText(place.votes, place.voters)}</bdi>}
        </span>
      )}
      {memo !== null && <bdi className="mt-memo">{memo}</bdi>}
    </>
  )
  return (
    <li className="memo-row guest-row">
      <span className="memo-row-side">
        <bdi className="memo-name">{place.genre}</bdi>
      </span>
      {canOpen(place) ? (
        <button type="button" className="memo-row-main memo-press" data-open={place.rowId} onClick={onOpen}>
          {text}
        </button>
      ) : (
        <div className="memo-row-main">{text}</div>
      )}
      <button
        type="button"
        className="guest-check memo-press"
        data-vote={place.rowId}
        aria-pressed={checked}
        aria-label={name === null ? t('voteForThis') : t('voteFor', { shop: name })}
        onClick={(event) => {
          // Safari は押したボタンに焦点を移さないので、窓を閉じた時に返せるよう自分で移す。
          event.currentTarget.focus({ preventScroll: true })
          onCheck()
        }}
      >
        <TempCheck on={checked} />
      </button>
    </li>
  )
}
