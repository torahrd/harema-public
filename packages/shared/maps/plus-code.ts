/**
 * 緯度経度から plus code(Open Location Code)の 10 桁を作る(純粋。外の部品・通信なし)。
 * 一時リストを受け取った人の画面の埋め込み地図で、Google の店の番号が無く座標の在る店の位置を渡すために使う
 * (Maps Embed の `q` は、店の名前・住所・plus code・Place ID だけを受け、緯度経度は公式の文書に無い)。
 * 決まりは https://github.com/google/open-location-code の仕様と同じ。桁は約 14 m 四方。検算はそのテストの表(encoding.csv の 10 桁の行)。
 */
const DIGITS = '23456789CFGHJMPQRVWX'
const LATITUDE_MAX = 90
const LONGITUDE_MAX = 180
/** 仕様の一番細かい桁(15 桁)の、1 度あたりの数。割り切れない小数の端数を、仕様の実装と同じ所で切るために使う。 */
const LATITUDE_PRECISION = 25_000_000
const LONGITUDE_PRECISION = 8_192_000
/** 10 桁で落とす、後ろの 5 桁分(緯度は 5 段・経度は 4 列に分ける)。 */
const LATITUDE_DROP = 5 ** 5
const LONGITUDE_DROP = 4 ** 5
/** 緯度と経度の桁の組の数(10 桁)と、「+」を置く所。 */
const PAIRS = 5
const SEPARATOR_AT = 8

/** 度を一番細かい桁の数に直す。掛け算の端数の誤差(例: -37.014 × 25,000,000 が 1 つ下に落ちる)を丸めてから切り捨てる。 */
const units = (degrees: number, precision: number): number => Math.floor(Math.round(degrees * precision * 1000) / 1000)

/** 緯度は -90〜90 に収め、経度は一回りして -180〜180 に直す。数でない値は null。 */
export function plusCode(latitude: number, longitude: number): string | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  const latitudeRange = 2 * LATITUDE_MAX * LATITUDE_PRECISION
  const longitudeRange = 2 * LONGITUDE_MAX * LONGITUDE_PRECISION
  const row = units(latitude, LATITUDE_PRECISION) + LATITUDE_MAX * LATITUDE_PRECISION
  const column = units(longitude, LONGITUDE_PRECISION) + LONGITUDE_MAX * LONGITUDE_PRECISION
  let lat = Math.floor(Math.min(Math.max(row, 0), latitudeRange - 1) / LATITUDE_DROP)
  let lng = Math.floor((((column % longitudeRange) + longitudeRange) % longitudeRange) / LONGITUDE_DROP)
  let code = ''
  for (let pair = 0; pair < PAIRS; pair += 1) {
    code = `${DIGITS.charAt(lat % DIGITS.length)}${DIGITS.charAt(lng % DIGITS.length)}${code}`
    lat = Math.floor(lat / DIGITS.length)
    lng = Math.floor(lng / DIGITS.length)
  }
  return `${code.slice(0, SEPARATOR_AT)}+${code.slice(SEPARATOR_AT)}`
}
