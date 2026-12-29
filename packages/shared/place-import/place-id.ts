/**
 * Google マップの URL に入っている店の番号(`!1s0x<A>:0x<B>`)から、Place ID を組む(純粋・ネットワークを使わない)。
 *
 * 形: `0A 12 09` + A(8 byte・little endian)+ `11` + B(8 byte・little endian)の 20 byte を base64url にした 27 字(`ChIJ…`)。
 * 公式の文書の例の組で一致を確かめた形で、Google が約束した形ではない。組んだ ID は信用せず、実在はサーバが Google に確かめる。
 */

/** 番号は 16 進で 1〜16 桁(頭の 0 は落ちることがある)。後ろに 16 進でない字や 17 桁目が続く物は番号と読まない。 */
const FEATURE_ID = /!1s0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})(?![0-9a-z])/iu

/** 組めない時(番号が無い・どちらかが 0・桁の超えた番号)は null。 */
export function placeIdFromMapsUrl(url: string): string | null {
  const match = FEATURE_ID.exec(url)
  if (match?.[1] === undefined || match[2] === undefined) return null
  const a = BigInt(`0x${match[1]}`)
  const b = BigInt(`0x${match[2]}`)
  const zero = BigInt(0)
  if (a === zero || b === zero) return null

  const bytes = new Uint8Array(20)
  const view = new DataView(bytes.buffer)
  bytes.set([0x0a, 0x12, 0x09], 0)
  view.setBigUint64(3, a, true)
  bytes[11] = 0x11
  view.setBigUint64(12, b, true)
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
    .replace(/=+$/u, '')
}
