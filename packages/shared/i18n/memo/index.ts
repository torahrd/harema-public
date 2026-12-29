import { commonEn, commonJa } from './common'
import { listEn, listJa } from './list'
import { mapEn, mapJa } from './map'
import { shopEn, shopJa } from './shop'
import { writeEn, writeJa } from './write'

/** メモの画面の辞書(web と iPhone で同じ字)。画面ごとにファイルを分け、ここで 1 つにする。 */
export const memoJa = { common: commonJa, list: listJa, map: mapJa, shop: shopJa, write: writeJa }

export const memoEn = {
  common: commonEn,
  list: listEn,
  map: mapEn,
  shop: shopEn,
  write: writeEn,
} satisfies typeof memoJa
