'use client'

import { APILoadingStatus, Circle, Map, useApiLoadingStatus, useMap, type MapMouseEvent } from '@vis.gl/react-google-maps'
import { Component, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { pinMarkFor } from '@harema/shared/lists'
import { WALK_LIMIT_M, type MemoList, type MemoRow } from '@harema/shared/memo'
import {
  MEMO_MAP_FLY,
  MEMO_MAP_RING,
  flyCamera,
  pointInBox,
  rangeCamera,
  shopCamera,
  type CameraOrder,
  type MapBox,
  type MapCamera,
  type MapFilter,
  type MapView,
} from '@harema/shared/memo-map'
import { clientEnv } from '@/env/client'
import { usePinSettings } from '@/lib/pin-settings/context'
import { CurrentLocationMarker } from '../../map/current-location-marker'
import { useColorScheme, useMapColorScheme } from '../../map/use-color-scheme'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { MapPin } from './map-pin'
import type { MapFix } from './use-map-location'

const MAP_ID = 'memo-map'
/** 送った位置と比べて、これより違えば手で動かしたと読む(中心は px)。 */
const MOVED = { px: 0.5, zoom: 0.001 } as const

type MapCanvasProps = {
  /** 出す店(`mapShops` の答え)。中身が同じ間は同じ配列を渡す(ピンを描き直さないため)。`onPinPress` も同じ。 */
  shops: readonly MemoRow[]
  lists: readonly MemoList[]
  /** `shops` を出した絞り。`from` は輪の中心も兼ねる。 */
  filter: MapFilter
  /** 青い点の位置(最新)。 */
  fix: MapFix | null
  selectedId: string | null
  /** 横に開いている店と、横に何か開いているか(広い画面だけ)。店を閉じた時に戻す所を控えるために使う。 */
  shopId: string | null
  side: boolean
  active: boolean
  order: MapView['camera']
  /** 控えから始める時の、中心と拡大。 */
  start: MapCamera | null
  /** 地図が読めない(読めないまま動かすと、Google の中の誤りで画面全体が落ちるので、外す)。 */
  failed: boolean
  onPinPress: (id: string) => void
  onPoiPress: (googlePlaceId: string) => void
  /** 指・ホイール・キーで動かした。 */
  onGesture: () => void
  /** 地図の今の中心と拡大(動きの途中と、隠れていてまだ動けない間は、行き先)。 */
  onCamera: (camera: MapCamera) => void
}

/**
 * 鍵が拒まれると、Google は地図を壊す。その地図を外す前に、出たばかりの点やピンが位置を書くと、
 * Google の中の誤りで画面全体が落ちるので、ここで受ける。拒まれていない時の誤りは、そのまま上へ渡す。
 */
class RefusedMapBoundary extends Component<{ failed: boolean; children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  override render() {
    if (this.state.error === null) return this.props.children
    if (!this.props.failed) throw this.state.error
    return null
  }
}

/** 地図の枠いっぱいの地図。大きさが分かってから作り、初めから店に合わせた位置で出す。 */
export function MapCanvas(props: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<MapBox | null>(null)
  const loaded = useApiLoadingStatus() === APILoadingStatus.LOADED

  useEffect(() => {
    const frame = frameRef.current
    if (frame === null) return
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = frame
      setBox((before) => (before?.width === width && before.height === height ? before : { width, height }))
    })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={frameRef} className="mm-canvas">
      <RefusedMapBoundary failed={props.failed}>
        {loaded && !props.failed && box !== null && box.width > 0 && box.height > 0 && (
          <GoogleMap {...props} box={box} frameRef={frameRef} />
        )}
      </RefusedMapBoundary>
    </div>
  )
}

function readCamera(map: google.maps.Map): MapCamera | null {
  const center = map.getCenter()
  const zoom = map.getZoom()
  return center === undefined || zoom === undefined ? null : { center: center.toJSON(), zoom }
}

function GoogleMap({
  shops,
  lists,
  filter,
  fix,
  selectedId,
  shopId,
  side,
  active,
  order,
  start,
  onPinPress,
  onPoiPress,
  onGesture,
  onCamera,
  box,
  frameRef,
}: MapCanvasProps & { box: MapBox; frameRef: RefObject<HTMLDivElement | null> }) {
  const map = useMap(MAP_ID)
  const reduced = useReducedMotion()
  const scheme = useColorScheme()
  const mapScheme = useMapColorScheme()
  const { visitAgainColor, wantToGoColor } = usePinSettings()

  const rangeIn = (size: MapBox) => rangeCamera(shops, filter, fix === null ? null : { lat: fix.lat, lng: fix.lng }, size)
  const selectedNow = (): MapCamera | null => {
    const position = shops.find((row) => row.id === selectedId)?.position ?? null
    return position === null ? null : shopCamera(position)
  }
  /** 最後に止まった位置。外観が替わると地図は作り直されるので、そこから始める(`default*` は作る時にだけ使われる)。 */
  const [rest, setRest] = useState(() => (order === null ? start : null) ?? selectedNow() ?? rangeIn(box))
  const memoryRef = useRef<{
    /** 済んだ命令。地図を置いた時に在る物は、初めの位置で済んでいる。 */
    done: number
    /** すぐに行えずに控えた命令。行う時は動きなし。 */
    held: number
    /** 最後の命令の行き先。 */
    sent: MapCamera
    /** `sent` から手で動かした事を、もう知らせたか。 */
    told: boolean
    /** 動きの途中の、次のこま。 */
    frame: number | null
    /** 店を開く前の所。 */
    before: MapCamera | null
    /** 前に描いた時の `shopId` と `side`。 */
    shopId: string | null
    side: boolean
  }>({ done: order?.seq ?? 0, held: 0, sent: rest, told: false, frame: null, before: null, shopId, side })

  const stop = () => {
    const memory = memoryRef.current
    if (memory.frame !== null) window.cancelAnimationFrame(memory.frame)
    memory.frame = null
  }
  const go = (target: MapCamera, animated: boolean, size: MapBox) => {
    if (!map) return
    stop()
    const memory = memoryRef.current
    memory.sent = target
    memory.told = false
    onCamera(target)
    const move = ({ center, zoom }: MapCamera) => map.moveCamera({ center, zoom, heading: 0, tilt: 0 })
    const from = animated ? readCamera(map) : null
    if (from === null) {
      move(target)
      return
    }
    const startedAt = performance.now()
    const step = () => {
      const u = (performance.now() - startedAt) / MEMO_MAP_FLY.ms
      memory.frame = u < 1 ? window.requestAnimationFrame(step) : null
      move(flyCamera(from, target, u, size))
    }
    memory.frame = window.requestAnimationFrame(step)
  }

  /** 枠の今の大きさ。`box` は後から届くので、横の画面が閉じて枠が広がった描画では、まだ狭い。 */
  const frameBox = (): MapBox => {
    const frame = frameRef.current
    if (frame === null || frame.clientWidth === 0 || frame.clientHeight === 0) return box
    return { width: frame.clientWidth, height: frame.clientHeight }
  }
  const cameraOf = (to: CameraOrder['to'], size: MapBox): MapCamera | null => {
    if (to === 'selected') return selectedNow()
    return (to === 'before' ? memoryRef.current.before : null) ?? rangeIn(size)
  }
  /** 店が開いた描画で、今の所を控える。命令の無い店(場所が無いなど)でも要るので、命令を見る前に呼ぶ。 */
  const keepBefore = () => {
    const memory = memoryRef.current
    const opened = shopId !== null && memory.shopId === null
    if (side && !memory.side) memory.before = null
    memory.shopId = shopId
    memory.side = side
    // 隠れている間に来た命令をまだ行っていない地図の位置は、古い。
    if (!opened || !map || memory.before !== null || memory.held > memory.done) return
    memory.before = memory.frame === null ? readCamera(map) : memory.sent
  }

  // 中心とズームは、描いた後の店・絞り・枠の大きさから出す。何度走っても、同じ命令は 1 回だけ行う。
  useEffect(() => {
    keepBefore()
    const memory = memoryRef.current
    if (order === null || order.seq === memory.done) return
    if (!map || !active) {
      if (memory.held === order.seq) return
      memory.held = order.seq
      const later = cameraOf(order.to, frameBox())
      if (later !== null) onCamera(later)
      return
    }
    memory.done = order.seq
    const size = frameBox()
    const target = cameraOf(order.to, size)
    if (order.to !== 'selected') memory.before = null
    if (target !== null) go(target, order.animated && memory.held !== order.seq && !reduced, size)
  })

  // 自分の動き・枠の大きさの替わり・ピンの押しでは、送った位置と違わない。
  const checkMoved = useEffectEvent((current: google.maps.Map) => {
    const memory = memoryRef.current
    if (memory.frame !== null || memory.told) return
    const now = readCamera(current)
    if (now === null) return
    const { x, y } = pointInBox(memory.sent, box, now.center)
    const off = Math.max(Math.abs(x - box.width / 2), Math.abs(y - box.height / 2))
    if (off <= MOVED.px && Math.abs(now.zoom - memory.sent.zoom) <= MOVED.zoom) return
    memory.told = true
    onGesture()
  })
  const report = useEffectEvent((current: google.maps.Map) => {
    const now = memoryRef.current.frame === null ? readCamera(current) : null
    if (now !== null) onCamera(now)
  })
  const cancel = useEffectEvent(stop)
  useEffect(() => {
    if (!map) return
    const changed = map.addListener('bounds_changed', () => {
      checkMoved(map)
      report(map)
    })
    const idle = map.addListener('idle', () => {
      const now = readCamera(map)
      if (now !== null) setRest(now)
    })
    return () => {
      cancel()
      changed.remove()
      idle.remove()
    }
  }, [map])
  // 動きの途中で触れたら、その場で止めて指に従う。
  useEffect(() => {
    const frame = frameRef.current
    if (frame === null || !map) return
    const onTouch = () => {
      if (memoryRef.current.frame === null) return
      cancel()
      checkMoved(map)
    }
    const names = ['pointerdown', 'wheel', 'keydown'] as const
    for (const name of names) frame.addEventListener(name, onTouch, { capture: true, passive: true })
    return () => {
      for (const name of names) frame.removeEventListener(name, onTouch, { capture: true })
    }
  }, [map, frameRef])

  const pins = useMemo(
    () =>
      shops.flatMap((row) =>
        row.position === null
          ? []
          : // 色はいつもリストの色(今の設定「リストの分け方」には依らない)。
            [{ row, position: row.position, mark: pinMarkFor(row.listIds, lists, filter.listId, 'color') }],
      ),
    [shops, lists, filter.listId],
  )

  return (
    <Map
      id={MAP_ID}
      mapId={clientEnv.googleMapsMapId}
      colorScheme={mapScheme}
      defaultCenter={rest.center}
      defaultZoom={rest.zoom}
      disableDefaultUI
      gestureHandling="greedy"
      isFractionalZoomEnabled
      // 回すと、範囲と店名の左右の計算が外れる。
      headingInteractionEnabled={false}
      tiltInteractionEnabled={false}
      onClick={(event: MapMouseEvent) => {
        const { placeId } = event.detail
        if (!placeId) return
        event.stop()
        onPoiPress(placeId)
      }}
    >
      {filter.walkOnly && filter.from !== null && (
        <Circle
          center={filter.from}
          radius={WALK_LIMIT_M}
          strokeWeight={1}
          strokeColor={MEMO_MAP_RING[scheme]}
          strokeOpacity={MEMO_MAP_RING.opacity}
          fillOpacity={0}
          clickable={false}
        />
      )}
      {fix !== null && <CurrentLocationMarker position={fix} accuracy={fix.accuracy} />}
      {pins.map(({ row, position, mark }) => (
        <MapPin
          key={row.id}
          row={row}
          position={position}
          mark={mark}
          base={row.status === 'visit_again' ? visitAgainColor : wantToGoColor}
          box={row.id === selectedId ? box : null}
          active={row.id === selectedId && active}
          onPress={onPinPress}
        />
      ))}
    </Map>
  )
}
