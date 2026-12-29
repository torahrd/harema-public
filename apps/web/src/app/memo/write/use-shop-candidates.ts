'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_MAP_CENTER, meetsSearchMinLength } from '@harema/shared/constants'
import type { ShopSearchResponse } from '@harema/shared/shop-search'
import { useAutocompleteSuggestions, type ClassifiedSuggestion } from '../../map/use-autocomplete-suggestions'
import { useMemoApp } from '../memo-context'
import { useToLogin } from './use-memo-save'
import { googleOpen, limitName, nextShown, type GoogleAnswer, type ShopSearch, type Shown } from './write-core'

export type SearchShops = (query: string, signal: AbortSignal) => Promise<ShopSearchResponse>

/** 字が変わってから店データを引くまで。 */
const SEARCH_WAIT_MS = 200
/** 書いた字を名前に使う時に、店データの返事(名前と場所の分け方)を待つ上限。 */
const ANSWER_WAIT_MS = 1500

/** 寄せは決まった所だけ。地図の範囲も今いる所も送らない。 */
const locationBias = () => DEFAULT_MAP_CENTER

export type ShownCandidates = Shown<ClassifiedSuggestion>

/** 書いた字の候補。店データを引き、見つからない時だけ Google の飲食の候補を引く。 */
export function useShopCandidates({
  text,
  composing,
  places,
  searchShops,
}: {
  /** 書いた字(`cleanTyped` でそろえた物)。 */
  text: string
  composing: boolean
  places: google.maps.PlacesLibrary | null
  searchShops: SearchShops
}): {
  shown: ShownCandidates | null
  /** 店データの最後の返事(引けない人は null)。 */
  search: ShopSearch | null
  /** `wanted` への返事を待つ。引けない人・時間切れは null。 */
  waitAnswer: (wanted: string) => Promise<ShopSearch | null>
  discardSessionToken: () => void
} {
  const { open, note } = useMemoApp()
  const toast = useTranslations('web.map.toast')
  const toLogin = useToLogin()

  // 失敗の知らせは、次に候補が通るまで、店データと Google を合わせて 1 回だけ(字を打つたびに出さない)。
  const toldRef = useRef(false)
  const tell = useCallback(() => {
    if (toldRef.current) return
    toldRef.current = true
    note({ tone: 'error', body: toast('suggestionsBody'), tail: toast('suggestionsTail') })
  }, [note, toast])

  // ── 店データ ──
  const [last, setLast] = useState<ShopSearch | null>(null)
  const lastRef = useRef<ShopSearch | null>(null)
  const waitersRef = useRef<((answer: ShopSearch) => void)[]>([])
  const onAnswer = useCallback(
    (answer: ShopSearch) => {
      lastRef.current = answer
      setLast(answer)
      for (const waiter of [...waitersRef.current]) waiter(answer)
      if (answer.response.ok || answer.response.reason === 'consent_required') return
      if (answer.response.reason === 'unauthenticated') toLogin()
      else tell()
    },
    [tell, toLogin],
  )
  // 知らせの口が替わっただけで引き直さないよう、ref から読む。
  const onAnswerRef = useRef(onAnswer)
  useEffect(() => {
    onAnswerRef.current = onAnswer
  }, [onAnswer])
  useEffect(() => {
    if (!open || text === '') return
    const controller = new AbortController()
    const settle = (response: ShopSearchResponse) => {
      if (!controller.signal.aborted) onAnswerRef.current({ text, response })
    }
    const timer = window.setTimeout(() => {
      // 変換の途中の字は上限を越えることがあり、そのまま送ると受け口が拒む。
      searchShops(limitName(text), controller.signal).then(settle, () => settle({ ok: false, reason: 'failed' }))
    }, SEARCH_WAIT_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, text, searchShops])
  const search = open ? last : null

  const waitAnswer = useCallback(
    (wanted: string) => {
      if (!open) return Promise.resolve(null)
      if (lastRef.current?.text === wanted) return Promise.resolve(lastRef.current)
      return new Promise<ShopSearch | null>((resolve) => {
        const finish = (answer: ShopSearch | null) => {
          window.clearTimeout(timer)
          waitersRef.current = waitersRef.current.filter((other) => other !== waiter)
          resolve(answer)
        }
        const waiter = (answer: ShopSearch) => {
          if (answer.text === wanted) finish(answer)
        }
        const timer = window.setTimeout(() => finish(null), ANSWER_WAIT_MS)
        waitersRef.current.push(waiter)
      })
    },
    [open],
  )

  // ── Google ──
  const [googleFailedText, setGoogleFailedText] = useState<string | null>(null)
  const asksGoogle = googleOpen(open, search, text)
  const { suggestions, discardSessionToken } = useAutocompleteSuggestions({
    places,
    input: text,
    enabled: asksGoogle,
    composing,
    getLocationBias: locationBias,
    onError: () => {
      setGoogleFailedText(text)
      tell()
    },
  })
  // hook は、答えがまだの間はいつも同じ空の物を返す。
  const [noAnswer] = useState(suggestions)
  const googleAnswered = suggestions !== noAnswer
  const google: GoogleAnswer<ClassifiedSuggestion> = googleAnswered
    ? suggestions.food
    : googleFailedText === text
      ? 'failed'
      : 'waiting'

  // 今の字の候補が通ったら、次の失敗をまた知らせる。短くて Google を引かない字も、通ったとみなす。
  const shopsFound = search?.text === text && search.response.ok && search.response.shops.length > 0
  const passed = shopsFound || googleAnswered || (asksGoogle && text !== '' && !meetsSearchMinLength(text))
  useEffect(() => {
    if (passed) toldRef.current = false
  }, [passed])

  // ── 出す物 ──
  const [shown, setShown] = useState<ShownCandidates | null>(null)
  const next = nextShown(shown, { open, search, text, composing, google })
  if (next !== shown) setShown(next)

  return { shown: next, search, waitAnswer, discardSessionToken }
}
