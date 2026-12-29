'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { MemoSort } from '@harema/shared/memo'
import {
  INITIAL_SORT,
  applyNear,
  chooseSort,
  createRequestGate,
  startNear,
  type NearResult,
  type SortState,
} from './list-model'

/** 位置を待つ上限と、「もう一度試す」の回る印を出しておく最短(今の地図と同じ値)。 */
const LOCATE_TIMEOUT_MS = 10_000
const RETRY_SPINNER_MIN_MS = 600

type NearOptions = {
  /** 今度の改定に同意した人か。偽の間は、位置を使う前に `ensureConsent` を待つ。 */
  open: boolean
  ensureConsent: () => Promise<boolean>
  /** 書いている間。届いた位置の答えを、書き終わるまで当てない(書く行が画面の外へ動かないように)。 */
  held: boolean
  /** 始めの並び(控えから開く時は、控えた時の並び)。 */
  initial?: SortState
}

type Near = SortState & {
  choose: (sort: MemoSort) => void
  retrying: boolean
  retry: () => void
  dismiss: () => void
}

/** 並べ替えと、近い順の時の現在地。位置はメモリだけに持つ(保存・送信・記録をしない)。 */
export function useNear({ open, ensureConsent, held, initial = INITIAL_SORT }: NearOptions): Near {
  const [stored, setStored] = useState<SortState>(initial)
  const [result, setResult] = useState<NearResult | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [gate] = useState(createRequestGate)
  const spinnerRef = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(spinnerRef.current), [])

  // 答えは、書いていない描画で当てる(描画の中の set。同じ回で書いた店を覚えるので、当てた後の番号を返す)。
  let state = stored
  if (result !== null && !held) {
    state = applyNear(stored, result)
    setStored(state)
    setResult(null)
  }

  const locate = useCallback(
    (request: number, back: MemoSort, settled: () => void = () => {}) => {
      const finish = (next: NearResult) => {
        if (!gate.isCurrent(request)) return
        settled()
        setResult(next)
      }
      if (!('geolocation' in navigator)) {
        finish({ kind: 'failed', back })
        return
      }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => finish({ kind: 'here', here: { lat: coords.latitude, lng: coords.longitude } }),
        (error) => finish({ kind: error.code === error.PERMISSION_DENIED ? 'denied' : 'failed', back }),
        { timeout: LOCATE_TIMEOUT_MS },
      )
    },
    [gate],
  )

  const choose = (sort: MemoSort) => {
    if (sort === 'near' && state.sort === 'near') return
    window.clearTimeout(spinnerRef.current)
    setRetrying(false)
    if (sort !== 'near') {
      gate.cancel()
      setResult(null)
      setStored(chooseSort(state, sort))
      return
    }
    const request = gate.start()
    const back = state.sort
    const ask = () => {
      setStored(startNear)
      locate(request, back)
    }
    if (open) {
      ask()
      return
    }
    void ensureConsent().then((agreed) => {
      if (agreed && gate.isCurrent(request)) ask()
    })
  }

  const retry = () => {
    const startedAt = Date.now()
    window.clearTimeout(spinnerRef.current)
    setRetrying(true)
    locate(gate.start(), state.sort, () => {
      const rest = Math.max(RETRY_SPINNER_MIN_MS - (Date.now() - startedAt), 0)
      spinnerRef.current = window.setTimeout(() => setRetrying(false), rest)
    })
  }

  // 待っている試し直しも捨てる(閉じた帯がまた出たり、読んでいる並びが替わったりしないように)。
  const dismiss = () => {
    gate.cancel()
    window.clearTimeout(spinnerRef.current)
    setRetrying(false)
    setStored((before) => ({ ...before, denied: false }))
  }

  return { ...state, choose, retrying, retry, dismiss }
}
