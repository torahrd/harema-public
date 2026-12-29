import {
  PLACE_IMPORT_CSV_MAX_BYTES,
  PLACE_IMPORT_CSV_MAX_COUNT,
  PLACE_IMPORT_FILE_MAX_BYTES,
  PLACE_IMPORT_TOTAL_MAX_BYTES,
} from '../constants/limits'
import { readPlaceCsv, type PlaceImportCsv } from './csv'
import { readZipCsvEntries, type ZipCsvEntry } from './zip'

export { placeIdFromMapsUrl } from './place-id'
export type { PlaceImportPlace } from './csv'

/**
 * Google データ エクスポートの保存リスト(.zip をそのまま・または .csv)を、端末の中で読む。
 * ファイル・店名・URL はサーバへ送らない(送るのは Place ID・メモ・追加先だけ)。
 */

/** 1 つの保存リスト(CSV 1 つ)。`name` はファイル名から `.csv` を除いた物。 */
export type PlaceImportList = PlaceImportCsv & { name: string }

/**
 * 断る理由。`tgz` = .tgz(.zip で書き出し直してもらう)・`unsupported` = .zip でも .csv でもない・`broken` = 読めない zip・
 * `too_large` = ファイルか展開後が大きすぎる・`too_many_files`・`too_many_rows`。
 */
export type PlaceImportFileError = 'tgz' | 'unsupported' | 'broken' | 'too_large' | 'too_many_files' | 'too_many_rows'

/** `lists` は Google マップの URL が 1 つ以上ある CSV だけ。1 つも無ければ空。 */
export type ReadPlaceImportResult =
  | { ok: true; lists: PlaceImportList[] }
  | { ok: false; reason: PlaceImportFileError }

/** ブラウザの `File` が満たす形。 */
export type PlaceImportFile = { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }

const startsWith = (bytes: Uint8Array, ...head: number[]): boolean => head.every((value, index) => bytes[index] === value)

const listName = (path: string): string => (path.split('/').at(-1) ?? path).replace(/\.csv$/iu, '')

export async function readPlaceImportFiles(files: readonly PlaceImportFile[]): Promise<ReadPlaceImportResult> {
  // 中身を読む前に、大きさで断る
  if (files.some((file) => file.size > PLACE_IMPORT_FILE_MAX_BYTES)) return { ok: false, reason: 'too_large' }

  const entries: ZipCsvEntry[] = []
  let left = PLACE_IMPORT_TOTAL_MAX_BYTES
  for (const file of files) {
    let bytes: Uint8Array<ArrayBuffer>
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
      return { ok: false, reason: 'broken' }
    }
    const name = file.name.toLowerCase()
    if (startsWith(bytes, 0x1f, 0x8b) || name.endsWith('.tgz') || name.endsWith('.tar.gz')) return { ok: false, reason: 'tgz' }
    if (name.endsWith('.zip') || startsWith(bytes, 0x50, 0x4b, 0x03, 0x04)) {
      const zip = await readZipCsvEntries(bytes, left)
      if (!zip.ok) return zip
      entries.push(...zip.entries)
      left -= zip.entries.reduce((sum, entry) => sum + entry.bytes.byteLength, 0)
    } else if (name.endsWith('.csv')) {
      if (bytes.byteLength > Math.min(PLACE_IMPORT_CSV_MAX_BYTES, left)) return { ok: false, reason: 'too_large' }
      entries.push({ name: file.name, bytes })
      left -= bytes.byteLength
    } else {
      return { ok: false, reason: 'unsupported' }
    }
    if (entries.length > PLACE_IMPORT_CSV_MAX_COUNT) return { ok: false, reason: 'too_many_files' }
  }

  const lists: PlaceImportList[] = []
  for (const entry of entries) {
    const read = readPlaceCsv(new TextDecoder().decode(entry.bytes))
    if (read.ok) lists.push({ name: listName(entry.name), ...read.csv })
    else if (read.reason === 'too_many_rows') return { ok: false, reason: 'too_many_rows' }
  }
  return { ok: true, lists }
}
