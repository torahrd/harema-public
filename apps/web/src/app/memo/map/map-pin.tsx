'use client'

import { AdvancedMarker, useMap } from '@vis.gl/react-google-maps'
import { memo, useEffect, useRef, useState } from 'react'
import type { PinMark } from '@harema/shared/lists'
import type { MemoPosition, MemoRow } from '@harema/shared/memo'
import { nameMaxWidth, nameSide, pointInBox, type MapBox } from '@harema/shared/memo-map'
import { Pin } from '../../map/pin'
import { useShopName } from '../ui/shop-names'

type MapPinProps = {
  row: MemoRow
  position: MemoPosition
  mark: PinMark
  /** 設定で選んだ基本の色(null = 既定)。 */
  base: string | null
  /** 選んだピンの時だけ、地図の枠の大きさ(null = 選んでいない)。 */
  box: MapBox | null
  /** 店名を Google から取ってよいか。 */
  active: boolean
  onPress: (id: string) => void
}

/** ピン 1 つ。1,000 件あるので、選びが替わった 2 つだけを描き直す。 */
export const MapPin = memo(function MapPin({ row, position, mark, base, box, active, onPress }: MapPinProps) {
  if (row.status === 'no_thanks') return null
  return (
    <AdvancedMarker
      position={position}
      // 絵の中での、ピンの先。
      anchorLeft="-12px"
      anchorTop="-29px"
      zIndex={box !== null ? 10 : row.status === 'visit_again' ? 2 : 1}
      onClick={() => onPress(row.id)}
    >
      <span className="mm-pin" data-pin={row.id} data-selected={box === null ? undefined : ''}>
        <span className="mm-pin-mark">
          <Pin status={row.status} mark={mark} base={base} />
        </span>
        {box !== null && <PinName row={row} position={position} box={box} active={active} />}
      </span>
    </AdvancedMarker>
  )
})

/** ピンの横の店名。背景は付けず、地図の地の色の縁だけで読ませる。取っている間と取れない時は、下の行に任せて出さない。 */
function PinName({
  row,
  position,
  box,
  active,
}: {
  row: MemoRow
  position: MemoPosition
  box: MapBox
  active: boolean
}) {
  const map = useMap()
  const { name } = useShopName(row, active)
  const ref = useRef<HTMLSpanElement>(null)
  const [side, setSide] = useState<'left' | 'right' | null>(null)
  const shown = name !== null

  useEffect(() => {
    const text = ref.current
    if (!shown || text === null || !map) return
    let width: number | null = null
    const place = () => {
      const center = map.getCenter()
      const zoom = map.getZoom()
      if (width === null || center === undefined || zoom === undefined) return
      setSide(nameSide(pointInBox({ center: center.toJSON(), zoom }, box, position).x, width, box.width))
    }
    // 字体は後から届くので、幅が替わるたびに決め直す。
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined) return
      width = Math.ceil(entry.contentRect.width)
      place()
    })
    observer.observe(text)
    const moved = map.addListener('bounds_changed', place)
    return () => {
      observer.disconnect()
      moved.remove()
    }
  }, [map, box, position, shown])

  if (!shown) return null
  return (
    <span ref={ref} className="mm-pin-name" data-side={side ?? undefined} style={{ maxWidth: nameMaxWidth(box.width) }}>
      {name}
    </span>
  )
}
