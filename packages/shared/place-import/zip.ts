import {
  PLACE_IMPORT_CSV_MAX_BYTES,
  PLACE_IMPORT_CSV_MAX_COUNT,
  PLACE_IMPORT_TOTAL_MAX_BYTES,
} from '../constants/limits'

/**
 * .zip の中の .csv だけを取り出す(標準の `DecompressionStream` だけを使う。ネットワークもディスクも使わない)。
 * 書かれている大きさは信用せず、展開しながら数えて、上限を超えた所で止める(圧縮爆弾)。
 * 暗号つき・zip64・deflate 以外の圧縮は読まずに `broken` にする。
 */

export type ZipCsvEntry = { name: string; bytes: Uint8Array }
export type ReadZipResult =
  | { ok: true; entries: ZipCsvEntry[] }
  | { ok: false; reason: 'broken' | 'too_many_files' | 'too_large' }

const END_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const END_SIZE = 22
const COMMENT_MAX = 0xffff

class ZipError extends Error {
  readonly reason: 'broken' | 'too_large'
  constructor(reason: 'broken' | 'too_large') {
    super(reason)
    this.reason = reason
  }
}

function findEnd(view: DataView): number {
  const last = view.byteLength - END_SIZE
  for (let at = last; at >= 0 && at >= last - COMMENT_MAX; at -= 1) {
    if (view.getUint32(at, true) === END_SIGNATURE) return at
  }
  throw new ZipError('broken')
}

/** deflate の中身を、`limit` byte を超えたら止めて展開する。 */
async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => undefined)
      throw new ZipError('too_large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.byteLength
  }
  return out
}

type Header = { name: string; method: number; encrypted: boolean; packed: number; size: number; localAt: number }

function readHeaders(bytes: Uint8Array, view: DataView): Header[] {
  const end = findEnd(view)
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const headers: Header[] = []
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== CENTRAL_SIGNATURE) throw new ZipError('broken')
    const nameLength = view.getUint16(at + 28, true)
    headers.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      encrypted: (view.getUint16(at + 8, true) & 1) === 1,
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      localAt: view.getUint32(at + 42, true),
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return headers
}

async function readEntry(bytes: Uint8Array<ArrayBuffer>, view: DataView, header: Header, limit: number): Promise<Uint8Array> {
  if (header.encrypted || view.getUint32(header.localAt, true) !== LOCAL_SIGNATURE) throw new ZipError('broken')
  const start =
    header.localAt + 30 + view.getUint16(header.localAt + 26, true) + view.getUint16(header.localAt + 28, true)
  if (start + header.packed > bytes.byteLength) throw new ZipError('broken')
  const data = bytes.subarray(start, start + header.packed)
  if (header.method !== 0 && header.method !== 8) throw new ZipError('broken')
  if (header.method === 0 && data.byteLength > limit) throw new ZipError('too_large')
  const out = header.method === 0 ? data : await inflate(data, limit)
  if (out.byteLength !== header.size) throw new ZipError('broken')
  return out
}

/** `totalLeft` は、ほかのファイルと合わせた展開後の合計の残り(byte)。 */
export async function readZipCsvEntries(
  bytes: Uint8Array<ArrayBuffer>,
  totalLeft: number = PLACE_IMPORT_TOTAL_MAX_BYTES,
): Promise<ReadZipResult> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    const headers = readHeaders(bytes, view).filter((header) => header.name.toLowerCase().endsWith('.csv'))
    if (headers.length > PLACE_IMPORT_CSV_MAX_COUNT) return { ok: false, reason: 'too_many_files' }
    const entries: ZipCsvEntry[] = []
    let left = totalLeft
    for (const header of headers) {
      const entry = await readEntry(bytes, view, header, Math.min(PLACE_IMPORT_CSV_MAX_BYTES, left))
      left -= entry.byteLength
      entries.push({ name: header.name, bytes: entry })
    }
    return { ok: true, entries }
  } catch (error) {
    // 範囲の外の読み(RangeError)と、展開の失敗(TypeError)も壊れた zip
    return { ok: false, reason: error instanceof ZipError ? error.reason : 'broken' }
  }
}
