'use client'

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { watchErrorRevokesLocation } from '../../map/watch-error'

/** 位置を待つ上限(今の地図と同じ値)。許可の窓を出している間は、ブラウザが数えない。 */
const LOCATE_TIMEOUT_MS = 10_000

export type MapFix = { readonly lat: number; readonly lng: number; readonly accuracy: number }
/** idle = まだ答えが無い・unavailable = 時間切れか、位置が取れない。 */
export type MapPermission = 'idle' | 'granted' | 'denied' | 'unavailable'

type Answer =
  | { readonly kind: 'here'; readonly fix: MapFix }
  /** `hidden` = 地図が隠れている間に届いた。 */
  | { readonly kind: 'denied' | 'unavailable'; readonly hidden: boolean }

export type MapPlace = {
  readonly fix: MapFix | null
  readonly permission: MapPermission
  /** 「徒歩圏内だけ」を諦めてよい失敗の数。 */
  readonly failed: number
}

const START: MapPlace = { fix: null, permission: 'idle', failed: 0 }

function applyAnswer(place: MapPlace, answer: Answer): MapPlace {
  if (answer.kind === 'here') return { ...place, fix: answer.fix, permission: 'granted' }
  if (answer.kind === 'denied') return { fix: null, permission: 'denied', failed: place.failed + 1 }
  // 隠れている間の時間切れは、戻った時の求め直しで決める。
  return { ...place, permission: 'unavailable', failed: place.failed + (answer.hidden ? 0 : 1) }
}

/**
 * 地図の現在地。位置はメモリだけに持つ(保存・送信・記録をしない)。
 * 隠れている間に届いた答えは、前に出た描画で当てる(青い点と並びを一緒に替える)。
 */
export function useMapLocation({
  active,
  initial = START,
  onAnswer,
}: {
  active: boolean
  /** 控えから始める時の値。 */
  initial?: MapPlace
  /** 求めた答えが出た(取れなかった時も)。 */
  onAnswer: () => void
}): MapPlace & {
  /** もう一度求める。答えを待っている間は、その答えを使う。 */
  ask: () => void
} {
  const [stored, setStored] = useState(initial)
  const [held, setHeld] = useState<readonly Answer[]>([])
  let place = stored
  if (active && held.length > 0) {
    place = held.reduce(applyAnswer, stored)
    setStored(place)
    setHeld([])
  }

  const activeRef = useRef(active)
  useLayoutEffect(() => {
    activeRef.current = active
  }, [active])
  const hold = useCallback((answer: Answer) => setHeld((before) => [...before, answer]), [])
  const onPosition = useCallback(
    ({ coords }: GeolocationPosition) =>
      hold({ kind: 'here', fix: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy } }),
    [hold],
  )

  /** `again` = 答えを待っている間に、もう一度頼まれた。 */
  const requestRef = useRef({ waiting: false, again: false })
  const locate = useCallback(() => {
    const request = requestRef.current
    request.waiting = true
    request.again = false
    const start = () =>
      navigator.geolocation.getCurrentPosition(
        (position) => {
          request.waiting = false
          onPosition(position)
          onAnswer()
        },
        ({ code }) => {
          const denied = watchErrorRevokesLocation(code)
          // 前の回の残りの時間で諦めない。
          if (!denied && request.again && activeRef.current) {
            request.again = false
            start()
            return
          }
          request.waiting = false
          hold({ kind: denied ? 'denied' : 'unavailable', hidden: !activeRef.current })
          onAnswer()
        },
        { timeout: LOCATE_TIMEOUT_MS, enableHighAccuracy: false },
      )
    start()
  }, [hold, onAnswer, onPosition])

  const ask = useCallback(() => {
    if (!('geolocation' in navigator)) {
      hold({ kind: 'unavailable', hidden: false })
      onAnswer()
    } else if (requestRef.current.waiting) requestRef.current.again = true
    else locate()
  }, [hold, locate, onAnswer])

  // 初めて前に出た時に 1 回。その後は、時間切れか位置なしで終わっていた時だけ、戻るたびに求め直す。
  const shown = useEffectEvent(() => {
    if (!('geolocation' in navigator) || requestRef.current.waiting) return
    if (place.permission === 'idle' || place.permission === 'unavailable') locate()
  })
  useEffect(() => {
    if (active) shown()
  }, [active])

  const watching = active && place.permission === 'granted'
  useEffect(() => {
    if (!watching) return
    const id = navigator.geolocation.watchPosition(
      onPosition,
      ({ code }) => {
        // 一時の失敗は、最後の点のまま。
        if (watchErrorRevokesLocation(code)) hold({ kind: 'denied', hidden: !activeRef.current })
      },
      { enableHighAccuracy: false },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [watching, hold, onPosition])

  return { ...place, ask }
}
