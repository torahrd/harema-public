// plus code(packages/shared/maps/plus-code.ts)と、場所だけを指す Google マップの URL(harema#509)。
// 表は google/open-location-code の test_data/encoding.csv(Apache License 2.0)の、10 桁の行の全部。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { plusCode } from '../../../../../packages/shared/maps/plus-code.ts'
import { mapsPointHref } from '../../../../../packages/shared/memo-shop/index.ts'

const TABLE = [
  [20.3700625, 2.7821875, '7FG49QCJ+2V'],
  [47.0000625, 8.0000625, '8FVC2222+22'],
  [-41.2730625, 174.7859375, '4VCPPQGP+Q9'],
  [-89.9999375, -179.9999375, '22222222+22'],
  [90, 1, 'CFX3X2X2+X2'],
  [47.0000625, 728.0000625, '8FVC2222+22'],
  [-41.2730625, 1254.7859375, '4VCPPQGP+Q9'],
  [47.0000625, -711.9999375, '8FVC2222+22'],
  [-41.2730625, -905.2140625, '4VCPPQGP+Q9'],
  [1.2, 3.4, '6FH56C22+22'],
  [35.6, 3.033, '8F75J22M+26'],
  [66.89, -106, '95RPV2R2+22'],
  [-37.014, -159.936, '43J2X3P7+CJ'],
  [58.66, 149.17, '9RCFM56C+22'],
  [10.734, -168.294, '722HPPM4+JC'],
  [-25.798, -59.812, '5862652Q+R6'],
  [-19.212, 107.423, '5PG9QCQF+66'],
  [-18.32, 96.397, '5MHRM9JW+2R'],
  [-93.84140, -162.06820, '222V2W2J+2P'],
  [-44.545247, -40.700335, '487XF73X+WV'],
  [91.37590, -96.45974, 'C6X5XGXR+X4'],
  [-48, -141, '434X2222+22'],
  [29.096, 166.130, '7VX834WJ+C2'],
  [67.496291, 38.248585, '9GVWF6WX+GC'],
  [66.1423, -96.6000, '96R54CR2+W2'],
  [-83.5768747454, -84.1155546149, '268QCVFM+7Q'],
  [87.1741743283, -98.9097172279, 'C6V353FR+M4'],
  [-69.8553608, 38.5416297, '3G2W4GVR+VM'],
  [95.854385181, 79.466306447, 'CJXXXFX8+XG'],
  [27.8722, -178.2141, '72V3VQCP+V9'],
  [-98, 139, '2Q2X2222+22'],
  [96.0835607732, -29.0019350420, 'C9XGXXXX+X6'],
  [23.01778459, -75.75490333, '77M6269W+42'],
  [-38.2448857266, -111.9149619865, '45HCQ34P+22'],
  [99.2751473, 147.8120144, 'CRX9XRX6+XR'],
  [-79.78071, 133.66290, '2QGM6M97+P5'],
  [-44.755, 21.329, '4G7368WH+2J'],
  [-81.83814, 13.38568, '2FCM596P+P7'],
  [-0.8932, -141.8127, '63FW454P+PW'],
  [48.64, 42.02, '8HW4J2RC+22'],
]

describe('plusCode', () => {
  it('公開の表の 10 桁の行と全部一致する', () => {
    assert.equal(TABLE.length, 40)
    for (const [latitude, longitude, code] of TABLE) {
      assert.equal(plusCode(latitude, longitude), code, `${latitude},${longitude}`)
    }
  })

  it('数でない値は null', () => {
    assert.equal(plusCode(Number.NaN, 1), null)
    assert.equal(plusCode(1, Number.POSITIVE_INFINITY), null)
  })
})

describe('mapsPointHref', () => {
  it('緯度経度だけを渡す', () => {
    assert.equal(mapsPointHref({ lat: 10.5, lng: 20 }), 'https://www.google.com/maps/search/?api=1&query=10.5%2C20')
    assert.equal(mapsPointHref({ lat: -100, lng: 0 }), 'https://www.google.com/maps/search/?api=1&query=-100%2C0')
  })

  it('小さい数も指数の形の字にしない', () => {
    assert.equal(
      mapsPointHref({ lat: 0.0000001, lng: -0.12345678 }),
      'https://www.google.com/maps/search/?api=1&query=0.0000001%2C-0.1234568',
    )
  })
})
