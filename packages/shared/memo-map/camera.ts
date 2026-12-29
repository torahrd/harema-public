import { DEFAULT_MAP_CENTER } from '../constants'
import { WALK_LIMIT_M, type MemoPosition, type MemoRow } from '../memo'
import type { MapFilter } from './shops'
import { MEMO_MAP_NAME, MEMO_MAP_PAD, MEMO_MAP_PAD_LOW, MEMO_MAP_TIP, MEMO_MAP_ZOOM } from './values'

export type MapBox = { readonly width: number; readonly height: number }
export type MapCamera = { readonly center: MemoPosition; readonly zoom: number }

// ── Web メルカトル(世界の幅を 1 とした座標。y は南が正) ─────────────────────────

type Point = { readonly x: number; readonly y: number }

const RAD = Math.PI / 180
const EARTH_RADIUS_M = 6_371_000

function project({ lat, lng }: MemoPosition): Point {
  return { x: (lng + 180) / 360, y: 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI) }
}

function unproject({ x, y }: Point): MemoPosition {
  return { lat: (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RAD, lng: x * 360 - 180 }
}

/** そのズームで、世界の幅が画面の何 px(pt)か。 */
function worldWidth(zoom: number): number {
  return 256 * 2 ** zoom
}

// ── 範囲 ───────────────────────────────────────────────────────────────────

type Pad = { readonly x: number; readonly top: number; readonly bottom: number }

function padFor(kind: 'range' | 'walk', height: number): Pad {
  const pad = MEMO_MAP_PAD[kind]
  const ratio = Math.min(1, height / MEMO_MAP_PAD_LOW.height)
  const top = pad.top * ratio
  return {
    x: pad.x,
    top: kind === 'range' ? Math.max(MEMO_MAP_PAD_LOW.rangeTop, top) : top,
    bottom: pad.bottom * ratio,
  }
}

/** 点が全部、余白の内側に入る一番寄ったズーム(`maxZoom` まで)と、その中心。 */
function fit(positions: readonly MemoPosition[], pad: Pad, box: MapBox, maxZoom: number): MapCamera {
  const points = positions.map(project)
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  const world = Math.min(
    worldWidth(maxZoom),
    (box.width - pad.x * 2) / (right - left),
    (box.height - pad.top - pad.bottom) / (bottom - top),
  )
  return {
    // 上の余白が広い分だけ、点の真ん中を画面の中央より下に置く。
    center: unproject({ x: (left + right) / 2, y: (top + bottom) / 2 - (pad.top - pad.bottom) / 2 / world }),
    zoom: Math.log2(world / 256),
  }
}

/** 輪の東西南北の端。 */
function ringEdges({ lat, lng }: MemoPosition): MemoPosition[] {
  const dLat = WALK_LIMIT_M / EARTH_RADIUS_M / RAD
  const dLng = dLat / Math.cos(lat * RAD)
  return [
    { lat: lat + dLat, lng },
    { lat: lat - dLat, lng },
    { lat, lng: lng - dLng },
    { lat, lng: lng + dLng },
  ]
}

/** 出ている店が全部入る範囲。「徒歩圏内だけ」の時は輪、場所の在る店が無い時は今いる所(無ければ東京駅)。 */
export function rangeCamera(
  shops: readonly MemoRow[],
  filter: MapFilter,
  here: MemoPosition | null,
  box: MapBox,
): MapCamera {
  if (filter.walkOnly && filter.from !== null) {
    return fit(ringEdges(filter.from), padFor('walk', box.height), box, MEMO_MAP_ZOOM.walk)
  }
  const positions = shops.flatMap((row) => (row.position === null ? [] : [row.position]))
  if (positions.length === 0) return { center: here ?? DEFAULT_MAP_CENTER, zoom: MEMO_MAP_ZOOM.empty }
  return fit(positions, padFor('range', box.height), box, MEMO_MAP_ZOOM.range)
}

/** 選んだ店。ピンの先が中央の少し下に来る。 */
export function shopCamera(position: MemoPosition): MapCamera {
  const { x, y } = project(position)
  return {
    center: unproject({ x, y: y - MEMO_MAP_TIP / worldWidth(MEMO_MAP_ZOOM.selected) }),
    zoom: MEMO_MAP_ZOOM.selected,
  }
}

/**
 * 2 つの位置の間の、動きの途中の位置。`u` は経った割合(0〜1)。初めが速く、枠の左上の角がまっすぐ動く。
 * 終わりは `to` をそのまま返す(端数がずれると、画面の側が「指で動かした」と読む)。
 */
export function flyCamera(from: MapCamera, to: MapCamera, u: number, box: MapBox): MapCamera {
  if (u >= 1) return to
  const k = 1 - (1 - Math.max(0, u)) ** 3
  const mix = (a: number, b: number) => a + (b - a) * k
  /** 中央から左上の角まで(世界の座標)。 */
  const half = (zoom: number): Point => ({
    x: box.width / 2 / worldWidth(zoom),
    y: box.height / 2 / worldWidth(zoom),
  })
  const zoom = mix(from.zoom, to.zoom)
  const [a, b] = [project(from.center), project(to.center)]
  const [halfA, halfB, halfNow] = [half(from.zoom), half(to.zoom), half(zoom)]
  return {
    center: unproject({
      x: mix(a.x - halfA.x, b.x - halfB.x) + halfNow.x,
      y: mix(a.y - halfA.y, b.y - halfB.y) + halfNow.y,
    }),
    zoom,
  }
}

/**
 * 地図が知らせる範囲(緯度・経度の真ん中と幅)から、中心とズームに戻す。
 * 緯度の真ん中は画面の中央ではない(北ほど伸びて描かれる)ので、上下の端から取り直す。
 */
export function cameraFromSpan(
  middle: MemoPosition,
  span: { readonly lat: number; readonly lng: number },
  box: MapBox,
): MapCamera {
  const north = project({ lat: middle.lat + span.lat / 2, lng: middle.lng })
  const south = project({ lat: middle.lat - span.lat / 2, lng: middle.lng })
  return {
    center: unproject({ x: north.x, y: (north.y + south.y) / 2 }),
    zoom: Math.log2((box.width * 360) / span.lng / 256),
  }
}

/** 地図の中での位置(左上が 0)。 */
export function pointInBox(camera: MapCamera, box: MapBox, position: MemoPosition): { x: number; y: number } {
  const world = worldWidth(camera.zoom)
  const center = project(camera.center)
  const point = project(position)
  return {
    x: box.width / 2 + (point.x - center.x) * world,
    y: box.height / 2 + (point.y - center.y) * world,
  }
}

// ── ピンの横の店名 ───────────────────────────────────────────────────────────

/** 右に出す。右に入らない時は左。`x` は地図の中でのピンの先。 */
export function nameSide(x: number, nameWidth: number, boxWidth: number): 'left' | 'right' {
  return x + MEMO_MAP_NAME.gap + nameWidth + MEMO_MAP_NAME.edge <= boxWidth ? 'right' : 'left'
}

/**
 * 店名の幅の上限。選んだ直後(ピンが中央)に、左右のどちらにも入る幅。測る側が切り上げるので整数。
 * 1 引くのは、地図が知らせる範囲から出した中央が、端数だけずれるため。
 */
export function nameMaxWidth(boxWidth: number): number {
  return Math.floor(boxWidth / 2 - MEMO_MAP_NAME.gap - MEMO_MAP_NAME.edge) - 1
}
