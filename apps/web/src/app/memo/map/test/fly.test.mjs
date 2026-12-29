// 地図の動きの途中の位置(harema#454)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { flyCamera, pointInBox } from '../../../../../../../packages/shared/memo-map/index.ts'

const BOX = { width: 393, height: 315 }
const FROM = { center: { lat: 35.7, lng: 139.6 }, zoom: 11.2 }
const TO = { center: { lat: 35.62, lng: 139.8 }, zoom: 13.4 }
const near = (actual, expected, by, label) =>
  assert.ok(Math.abs(actual - expected) <= by, `${label}: ${actual}(期待 ${expected})`)

/** 枠の左上の角の、メルカトルの座標(世界の幅を 1 とする)。 */
function corner({ center, zoom }) {
  const world = 256 * 2 ** zoom
  const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (center.lat * Math.PI) / 360)) / (2 * Math.PI)
  return { x: (center.lng + 180) / 360 - BOX.width / 2 / world, y: y - BOX.height / 2 / world }
}

describe('地図の動き', () => {
  it('始めは今の位置、終わりは行き先そのもの', () => {
    const start = flyCamera(FROM, TO, 0, BOX)
    near(start.center.lat, FROM.center.lat, 1e-9, '緯度')
    near(start.center.lng, FROM.center.lng, 1e-9, '経度')
    near(start.zoom, FROM.zoom, 1e-9, 'ズーム')
    assert.deepEqual(flyCamera(FROM, TO, 1, BOX), TO)
    assert.deepEqual(flyCamera(FROM, TO, 1.4, BOX), TO)
  })
  it('時間の半分で 0.875 まで進み、左上の角がまっすぐ動く', () => {
    const middle = flyCamera(FROM, TO, 0.5, BOX)
    near(middle.zoom, FROM.zoom + (TO.zoom - FROM.zoom) * 0.875, 1e-9, 'ズーム')
    const [a, b, now] = [corner(FROM), corner(TO), corner(middle)]
    near(now.x, a.x + (b.x - a.x) * 0.875, 1e-10, '角の横')
    near(now.y, a.y + (b.y - a.y) * 0.875, 1e-10, '角の縦')
  })
  it('ズームが同じ時は、中央もまっすぐ動く', () => {
    const to = { center: TO.center, zoom: FROM.zoom }
    const { x, y } = pointInBox(flyCamera(FROM, to, 0.5, BOX), BOX, FROM.center)
    const end = pointInBox(to, BOX, FROM.center)
    near(x - BOX.width / 2, (end.x - BOX.width / 2) * 0.875, 1e-6, '横')
    near(y - BOX.height / 2, (end.y - BOX.height / 2) * 0.875, 1e-6, '縦')
  })
})
