import { MEMO_MAX_LENGTH, PLACE_IMPORT_MAX_ROWS } from '../constants/limits'
import { nameFromGoogleMapsUrl } from '../share-url'
import { placeIdFromMapsUrl } from './place-id'

/**
 * 保存リストの CSV を、店の行にする(純粋)。見出しの字と前書きの行数に頼らない:
 * マップの店の URL(無ければ、マップのほかの URL)が一番多い列を URL の列とし、URL の無い行(前書き・見出し)は外れる。
 */

/** 取り込める店。サーバへ送るのは `placeId` と `memo` だけで、`name` は端末の中で結果を見せるためだけに使う。 */
export type PlaceImportPlace = { placeId: string; name: string; memo: string }

export type PlaceImportCsv = {
  places: PlaceImportPlace[]
  /** URL から Place ID を組めない行の名前(「取り込めなかった店」)。地図に置いたピン(`/maps/search/緯度,経度`)も入る。サーバへ送らない。 */
  unresolved: string[]
  /** 500 字で切ったメモの数。 */
  memoCut: number
}

/** Google マップの URL が 1 つも無い(= 保存リストの CSV でない)は `none`・行が多すぎるは `too_many_rows`。 */
export type ReadPlaceCsvResult = { ok: true; csv: PlaceImportCsv } | { ok: false; reason: 'none' | 'too_many_rows' }

const MAPS_HOSTS: ReadonlySet<string> = new Set(['www.google.com', 'google.com', 'maps.google.com'])

/** 見出しが既知の語の時だけ使う(前後の空白を除いて完全一致)。ファイルを読むための型で、画面に出す文ではない。 */
const TITLE_HEADER = /^(?:title|name|タイトル|名前)$/iu
const NOTE_HEADER = /^(?:notes?|メモ)$/iu
const COMMENT_HEADER = /^(?:comments?|コメント)$/iu

/** `https` で、ホストが Google マップの 3 つのどれか(port なし)の URL。違えば null。 */
function readMapsUrl(value: string): URL | null {
  // URL でない欄に new URL を呼ばない(例外が遅く、欄の多いファイルで画面が固まる)
  if (!/^\s*https:/iu.test(value)) return null
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  return url.protocol === 'https:' && MAPS_HOSTS.has(url.host) ? url : null
}

/** Google マップの店の URL(道が `/maps/place/` で始まる)。 */
export const isMapsPlaceUrl = (value: string): boolean => readMapsUrl(value)?.pathname.startsWith('/maps/place/') === true

/** 店の URL と、店でない Google マップの URL(地図に置いたピンなど)。Google 検索・画像などの URL は入らない。 */
function isMapsUrl(value: string): boolean {
  const url = readMapsUrl(value)
  return url !== null && (url.host === 'maps.google.com' || url.pathname === '/maps' || url.pathname.startsWith('/maps/'))
}

/**
 * CSV(RFC 4180 の形)を行と欄にする。引用符の中の改行・`,`・`""` を欄の中身として読む。空の行は捨てる。
 * `maxRows` を超えたら、そこで読むのをやめて `overflow` を真にする。
 */
export function parseCsv(text: string, maxRows: number): { rows: string[][]; overflow: boolean } {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const endRow = (): void => {
    row.push(field)
    field = ''
    if (row.some((value) => value !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') {
        field += '"'
        i += 1
      } else quoted = false
    } else if (char === '"' && field === '') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      endRow()
      if (rows.length > maxRows) return { rows: rows.slice(0, maxRows), overflow: true }
    } else field += char
  }
  endRow()
  if (rows.length > maxRows) return { rows: rows.slice(0, maxRows), overflow: true }
  return { rows, overflow: false }
}

/** `matches` に合う URL が一番多い列。1 つも無ければ -1。 */
function findUrlColumn(rows: readonly string[][], matches: (value: string) => boolean): number {
  const counts: number[] = []
  for (const row of rows) {
    row.forEach((value, index) => {
      if (matches(value)) counts[index] = (counts[index] ?? 0) + 1
    })
  }
  let best = -1
  counts.forEach((count, index) => {
    if (count > (counts[best] ?? 0)) best = index
  })
  return best
}

const findHeader = (row: readonly string[], pattern: RegExp): number =>
  row.findIndex((value) => pattern.test(value.trim()))

type Columns = { title: number; note: number; comment: number }

/** 店名・メモ・コメントの列。最初の URL の行より前に既知の見出しがあればそれを使い、無ければ並びで決める。無い列は -1。 */
function findColumns(rows: readonly string[][], urlColumn: number): Columns {
  const firstPlace = rows.findIndex((row) => isMapsUrl(row[urlColumn] ?? ''))
  const header = rows
    .slice(0, firstPlace)
    .findLast((row) => row.length > urlColumn && (findHeader(row, TITLE_HEADER) >= 0 || findHeader(row, NOTE_HEADER) >= 0))
  const title = header === undefined ? -1 : findHeader(header, TITLE_HEADER)
  const note = header === undefined ? -1 : findHeader(header, NOTE_HEADER)
  const width = rows[firstPlace]?.length ?? 0
  const titleColumn = title >= 0 ? title : urlColumn === 0 ? -1 : 0
  return {
    title: titleColumn,
    // 並びで決める時は URL の 1 つ前。それが店名の列なら、メモの列は無い
    note: note >= 0 ? note : urlColumn - 1 === titleColumn ? -1 : urlColumn - 1,
    // 見出しが読めない時は最後の列(URL より後ろに在る時だけ)
    comment: header !== undefined ? findHeader(header, COMMENT_HEADER) : width - 1 > urlColumn ? width - 1 : -1,
  }
}

/** 1 つの CSV の文字(UTF-8 で読んだ後)を読む。同じ店は最初の 1 つにまとめる(メモは空でない最初の物)。 */
export function readPlaceCsv(text: string): ReadPlaceCsvResult {
  const { rows, overflow } = parseCsv(text.replace(/^\uFEFF/u, ''), PLACE_IMPORT_MAX_ROWS)
  // 店の URL の列。無ければ、ピンだけのリスト(全部が「取り込めなかった店」)として、マップの URL の列
  const placeColumn = findUrlColumn(rows, isMapsPlaceUrl)
  const urlColumn = placeColumn >= 0 ? placeColumn : findUrlColumn(rows, isMapsUrl)
  if (urlColumn < 0) return { ok: false, reason: 'none' }
  if (overflow) return { ok: false, reason: 'too_many_rows' }

  const columns = findColumns(rows, urlColumn)
  const places = new Map<string, PlaceImportPlace>()
  const unresolved: string[] = []
  for (const row of rows) {
    const url = (row[urlColumn] ?? '').trim()
    if (!isMapsUrl(url)) continue
    const cell = (index: number): string => (row[index] ?? '').replace(/\r\n?/gu, '\n').trim()
    const name = cell(columns.title) || nameFromGoogleMapsUrl(url)
    const placeId = isMapsPlaceUrl(url) ? placeIdFromMapsUrl(url) : null
    if (placeId === null) {
      unresolved.push(name)
      continue
    }
    const memo = cell(columns.note) || cell(columns.comment)
    const same = places.get(placeId)
    if (same === undefined) places.set(placeId, { placeId, name, memo })
    else if (same.memo === '') same.memo = memo
  }

  let memoCut = 0
  for (const place of places.values()) {
    const characters = Array.from(place.memo)
    if (characters.length <= MEMO_MAX_LENGTH) continue
    place.memo = characters.slice(0, MEMO_MAX_LENGTH).join('')
    memoCut += 1
  }
  return { ok: true, csv: { places: [...places.values()], unresolved, memoCut } }
}
