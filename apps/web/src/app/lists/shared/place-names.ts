'use client'

import { APILoadingStatus, useApiLoadingStatus, useMapsLibrary } from '@vis.gl/react-google-maps'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getPlaceDetails } from '@/lib/places/details-cache'

/**
 * 作った人の画面(詳細)の店の名前。今の一覧と同じ読み方: Place Details Pro 1 件(`displayName`・`formattedAddress`・`addressComponents`。
 * 一覧・店舗詳細と同じ項目にして、端末のメモリの入れ物 `details-cache` の同じ項目を使う)を、1 つの店に 1 回だけ取る。
 * 失敗しても取り直さない(日次の上限を二重に使わない)。取った名前は表示のためだけに持ち、サーバ・DB へ送らない。
 * `<APIProvider>` の内側で使う(Places の読み込みを待つ)。地図は描かない。
 */
export function usePlaceNames(googlePlaceIds: readonly string[]): {
  names: ReadonlyMap<string, string>
  failed: ReadonlySet<string>
} {
  const places = useMapsLibrary('places')
  const apiStatus = useApiLoadingStatus()
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const startedRef = useRef<Set<string>>(new Set())

  const load = useCallback(async (library: google.maps.PlacesLibrary, googlePlaceId: string) => {
    try {
      const place = await getPlaceDetails(library, googlePlaceId, ['displayName', 'formattedAddress', 'addressComponents'])
      const displayName = place.displayName
      if (typeof displayName !== 'string') {
        setFailed((previous) => new Set(previous).add(googlePlaceId))
        return
      }
      setNames((previous) => new Map(previous).set(googlePlaceId, displayName))
    } catch {
      setFailed((previous) => new Set(previous).add(googlePlaceId))
    }
  }, [])

  const key = googlePlaceIds.join(',')
  useEffect(() => {
    if (places === null) return
    for (const googlePlaceId of key === '' ? [] : key.split(',')) {
      if (startedRef.current.has(googlePlaceId)) continue
      startedRef.current.add(googlePlaceId)
      void load(places, googlePlaceId)
    }
  }, [places, key, load])

  // Maps JS 本体が読み込めなかった時は、取得待ちの店を全部「失敗」に収束させる(スケルトンのまま固まらない)。
  if (apiStatus === APILoadingStatus.FAILED) return { names, failed: new Set(googlePlaceIds) }
  return { names, failed }
}
