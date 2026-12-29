'use client'

import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MemoRow } from '@harema/shared/memo'
import {
  mapEvents,
  runEvents,
  stillTold,
  type MapEvent,
  type MapSeen,
  type MapTold,
  type MapView,
} from '@harema/shared/memo-map'
import { useMemoApp } from '../memo-context'
import { MemoKeepContext, startMap, type MemoMapKeep } from '../memo-keep'
import { useMemoWide, type MemoWide } from '../use-memo-wide'
import { useMapLocation, type MapFix } from './use-map-location'

/** 帯の「もう一度試す」の印を出しておく最短(今の地図と同じ値)。 */
const RETRY_SPINNER_MIN_MS = 600

type MapHost = {
  onListChange: (listId: string | null) => void
  onGenresChange: (genres: readonly string[]) => void
  onOpenShop: (row: MemoRow) => void
}

/** 位置の帯に渡す値。null = 出さない。 */
export type MapBanner = { retrying: boolean; onRetry: () => void; onDismiss: () => void }

type WideSeen = Pick<MemoWide, 'form' | 'shopId' | 'side' | 'pressed'>

/**
 * 広い画面で、横の店の画面が開いた・閉じた事。`since` は、横の画面が在る間に店を開いたか(店の後に「設定」などへ替えても残す)。
 * 電話の形へ替わる時は何も渡さない(見えない地図を動かさない)。
 */
function wideEvents(before: WideSeen, now: WideSeen, since: boolean): { events: MapEvent[]; since: boolean } {
  if (now.form === 'phone') return { events: [], since: false }
  const widened = before.form === 'phone'
  if (now.shopId !== null) {
    const opened = widened || now.shopId !== before.shopId || now.pressed !== before.pressed
    return { events: opened ? [{ type: 'shopOpened', id: now.shopId }] : [], since: true }
  }
  const closed = before.shopId !== null
  if (widened || !since || (now.side && !closed)) return { events: [], since }
  return { events: [{ type: 'shopClosed', back: !now.side }], since: now.side }
}

/** 外から渡る値の替わりと押した事を `mapStep` へ渡し、親へ知らせ、地図と一覧への命令を控える(iPhone の同じ名前の物と同じ形)。 */
export function useMapState({
  onListChange,
  onGenresChange,
  onOpenShop,
  ...given
}: Omit<MapSeen, 'open' | 'here'> & MapHost): {
  view: MapView
  dispatch: (event: MapEvent) => void
  /** 青い点(最新の位置)。 */
  fix: MapFix | null
  banner: MapBanner | null
  /** 控えに要る、ここが持つ値。 */
  keep: Pick<MemoMapKeep, 'state' | 'place' | 'dismissed'>
} {
  const { active } = given
  const { open, ensureConsent } = useMemoApp()
  const { map: kept } = useContext(MemoKeepContext)
  const { form, shopId, side, pressed, registerMap, onWalk, onLocating } = useMemoWide()

  const [dismissed, setDismissed] = useState(kept?.dismissed ?? false)
  const [retrying, setRetrying] = useState(false)
  if (retrying && !active) setRetrying(false)
  const retriedAt = useRef(0)
  const retryTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(retryTimer.current), [])
  const onAnswer = useCallback(() => {
    const rest = RETRY_SPINNER_MIN_MS - (Date.now() - retriedAt.current)
    window.clearTimeout(retryTimer.current)
    retryTimer.current = window.setTimeout(() => setRetrying(false), Math.max(0, rest))
  }, [])
  const { fix, permission, failed, ask } = useMapLocation({ active, initial: kept?.place, onAnswer })

  const here = useMemo(() => (fix === null ? null : { lat: fix.lat, lng: fix.lng }), [fix])
  const seen: MapSeen = { ...given, open, here }
  const [view, setView] = useState(() => startMap(kept, seen))
  const live = useRef<{
    view: MapView
    /** 最後に描いた時の props(次の描画と比べる)。 */
    props: MapSeen
    /** 出来事を当てる時の値。`props` に、知らせたばかりのリストとジャンルを当てた物(描く前に続けて押されても、前の答えの上に載る)。 */
    seen: MapSeen
    told: MapTold
    host: MapHost
    wide: WideSeen
    /** 横の画面が在る間に、店を開いたか。 */
    since: boolean
  }>({
    view,
    // 控えから始める時は、一覧から移って来た事(`opened`)も、ここからの替わりとして読む。
    props: kept === null ? seen : { ...seen, openedAt: 0 },
    seen,
    told: {},
    host: { onListChange, onGenresChange, onOpenShop },
    // 初めから店が開いている時(`?shop=`)も、開いた事として読む。
    wide: { form: 'phone', shopId: null, side: false, pressed: 0 },
    since: false,
  })

  const run = useCallback(
    (events: readonly MapEvent[]) => {
      const now = live.current
      const { view: next, input, tell } = runEvents(now.view, events, now.seen)
      now.view = next
      now.seen = { ...now.seen, listId: input.listId, genres: input.genres }
      setView(next)
      for (const item of tell) {
        if (item.type === 'list') {
          now.told = { ...now.told, listId: item.listId }
          now.host.onListChange(item.listId)
        } else if (item.type === 'genres') {
          now.told = { ...now.told, genres: item.genres }
          now.host.onGenresChange(item.genres)
        } else if (item.type === 'openShop') {
          const row = now.seen.rows.find(({ id }) => id === item.id)
          if (row !== undefined) now.host.onOpenShop(row)
        } else if (item.type === 'askLocation') {
          // × で閉じた後でも、断られている事をもう一度知らせる。
          setDismissed(false)
          ask()
        }
        // `askConsent` は、取り消しを後始末で捨てられるように、下の effect が行う。
      }
    },
    [ask],
  )
  const dispatch = useCallback((event: MapEvent) => run([event]), [run])

  // 前の選びのまま画面に出ないよう、出る前に描き直す。
  useLayoutEffect(() => {
    const now = live.current
    const wide = wideEvents(now.wide, { form, shopId, side, pressed }, now.since)
    const events = [
      ...mapEvents(now.props, seen, now.told).map(
        (event): MapEvent => (form !== 'phone' && event.type === 'filterOutside' ? { type: 'filterBeside' } : event),
      ),
      ...wide.events,
    ]
    now.wide = { form, shopId, side, pressed }
    now.since = wide.since
    now.told = stillTold(now.told, seen)
    now.props = seen
    now.seen = seen
    now.host = { onListChange, onGenresChange, onOpenShop }
    if (events.length > 0) run(events)
  })
  // 上の後に走らせる(同じ描画で戻った時に、戻った後の出来事として受ける)。
  const lost = active && permission === 'denied'
  useLayoutEffect(() => {
    if (lost) dispatch({ type: 'hereLost' })
  }, [lost, dispatch])

  const { wantsWalk } = view.state
  const gaveUp = useEffectEvent(() => {
    if (wantsWalk === 'place') dispatch({ type: 'walkFailed' })
  })
  useEffect(() => {
    if (failed > 0) gaveUp()
  }, [failed])

  const askConsent = useEffectEvent(ensureConsent)
  const wantsConsent = wantsWalk === 'consent'
  useEffect(() => {
    if (!wantsConsent) return
    let current = true
    const answer = (agreed: boolean) => {
      if (current) dispatch({ type: agreed ? 'walkAgreed' : 'walkFailed' })
    }
    void askConsent().then(answer, () => answer(false))
    return () => {
      current = false
    }
  }, [wantsConsent, dispatch])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') dispatch({ type: 'foreground' })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [dispatch])

  const { state } = view
  const walkAt = form !== 'phone' && state.walkOnly ? state.orderAt : null
  useLayoutEffect(() => onWalk(walkAt), [walkAt, onWalk])
  const locating = permission === 'idle'
  useEffect(() => onLocating(locating), [locating, onLocating])
  useEffect(() => {
    registerMap({
      showAll: () => dispatch({ type: 'showAll' }),
      askHere: () => {
        setDismissed(false)
        ask()
      },
      walkOff: () => dispatch({ type: 'walkOff' }),
    })
    return () => registerMap(null)
  }, [registerMap, dispatch, ask])
  const keep = useMemo(() => ({ state, place: { fix, permission, failed: 0 }, dismissed }), [state, fix, permission, dismissed])

  return {
    view,
    dispatch,
    fix,
    keep,
    banner:
      permission === 'denied' && !dismissed
        ? {
            retrying,
            onRetry: () => {
              window.clearTimeout(retryTimer.current)
              retriedAt.current = Date.now()
              setRetrying(true)
              ask()
            },
            onDismiss: () => setDismissed(true),
          }
        : null,
  }
}
