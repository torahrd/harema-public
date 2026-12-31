'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useMemo, type ReactNode } from 'react'
import { matchLocale } from '@harema/shared/i18n'
import { lineColors, type MemoList, type MemoRow } from '@harema/shared/memo'
import { asLines } from '@/i18n/lines'
import type { MemoNoteInput } from '../memo-context'
import { MemoLine } from '../ui/memo-line'
import { MemoStroke } from '../ui/memo-stroke'
import { useSeen, useShopName } from '../ui/shop-names'
import type { SendLinkResult } from './send-link'
import '../list/memo-list.css'
import './temp.css'

/** 作る人の画面が共に使う部品(頭・行)と、知らせの文。丸・シート・窓・日時と票の字は、受け取った人の画面も使うので `temp-ui.tsx` に在る。 */

/** 「戻る」・題・右のボタンの行。 */
export function TempHead({
  title,
  onBack,
  right,
  held = false,
}: {
  title: ReactNode
  onBack: () => void
  right?: ReactNode
  /** 送っている間。「戻る」を押せない。 */
  held?: boolean
}) {
  const common = useTranslations('memo.common')
  return (
    <div className="memo-head mt-head">
      <button type="button" className="memo-head-back memo-press" disabled={held} onClick={onBack}>
        <MemoStroke name="back" />
        {common('back')}
      </button>
      <h1 className="mt-title">{title}</h1>
      {right}
    </div>
  )
}

/** 一時リストの画面の行に出す店。名前の無い店は、番号から都度引く(作った人の画面だけ。保存も送信もしない)。 */
export type TempShop = Pick<MemoRow, 'shopName' | 'googlePlaceId' | 'genre' | 'area' | 'listIds'>

/** 店の名前の字。読んでいる間は空。 */
export function useTempName(shop: Pick<TempShop, 'shopName' | 'googlePlaceId'>, visible: boolean): string {
  const failed = useTranslations('web.savedList')
  const { name, state } = useShopName(shop, visible)
  return name ?? (state === 'loading' ? '' : failed('detailsUnavailable'))
}

/** 店の 1 行(左 = ジャンル、右 = 名前・線と場所と票・メモ)。押すと店の窓が開く。 */
export function TempRow({
  shop,
  lists,
  votes = null,
  memo,
  onPress,
}: {
  shop: TempShop
  lists: readonly MemoList[]
  votes?: string | null
  /** 名前の下の、一番下に出す物(メモか「メモを書く」)。 */
  memo?: ReactNode
  onPress: () => void
}) {
  const { ref, seen } = useSeen()
  const name = useTempName(shop, seen)
  return (
    <button
      ref={ref}
      type="button"
      className="memo-row mt-row memo-press"
      onClick={(event) => {
        // Safari は押したボタンに焦点を移さないので、窓を閉じた時に返せるよう自分で移す。
        event.currentTarget.focus({ preventScroll: true })
        onPress()
      }}
    >
      <span className="memo-row-side">
        <bdi className="memo-name">{shop.genre}</bdi>
      </span>
      <span className="memo-row-main">
        {name === '' ? <span className="saved-skeleton-bar ml-wait" /> : <bdi className="memo-name">{name}</bdi>}
        <span className="memo-place mt-place">
          <MemoLine colors={lineColors(shop.listIds, lists)} />
          <bdi className="memo-place-text">{shop.area}</bdi>
          {votes !== null && <bdi className="mt-votes">{votes}</bdi>}
        </span>
        {memo}
      </span>
    </button>
  )
}

/** 一時リストの知らせ(どれも今の文)。 */
export type TempNotes = {
  /** 通信などの失敗。 */
  readonly failed: MemoNoteInput
  /** 2 個ある。 */
  readonly countLimit: MemoNoteInput
  /** 20 店を超える。 */
  readonly placesLimit: MemoNoteInput
  /** 変えようとしたら、期限が過ぎていたか消えていた。 */
  readonly changeGone: MemoNoteInput
  /** 開いたら、期限が過ぎていたか消えていた。 */
  readonly gone: MemoNoteInput
  readonly added: MemoNoteInput
  readonly copied: MemoNoteInput
  readonly copyFailed: MemoNoteInput
}

/** 送った結果の知らせ。送り先の一覧を閉じた時・開けなかった時は、何も出さない。 */
export function sentNote(result: SendLinkResult, notes: TempNotes): MemoNoteInput | null {
  if (result === 'copied') return notes.copied
  return result === 'copyFailed' ? notes.copyFailed : null
}

export function useTempNotes(): TempNotes {
  const t = useTranslations('web.sharedList')
  const webCommon = useTranslations('web.common')
  const lists = useTranslations('web.lists')
  const locale = matchLocale([useLocale()])
  return useMemo(() => {
    const [failedBody = '', failedTail = ''] = asLines(webCommon.raw('errorTryLater'))
    return {
      failed: { tone: 'error', body: failedBody, tail: failedTail },
      countLimit: { tone: 'error', body: asLines(t.raw('create.countLimit')).join(locale === 'ja' ? '' : ' ') },
      placesLimit: { tone: 'error', body: t('create.placesLimit') },
      changeGone: { tone: 'error', body: t('notice.changeFailed'), tail: t('notice.changeFailedGone') },
      gone: { tone: 'error', body: t('notice.gone') },
      added: { tone: 'done', body: t('add.added') },
      copied: { tone: 'done', body: t('link.copied') },
      copyFailed: { tone: 'error', body: t('link.copyFailed'), tail: lists('toastErrorTail') },
    }
  }, [t, webCommon, lists, locale])
}
