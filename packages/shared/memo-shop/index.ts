/**
 * メモの店の画面の計算(出典の読み・営業時間の行・リンク・書き直しの列・控え)。web と iPhone が同じ答えにするための正本。
 * react・DB・画面の部品・`URL`・日本語の文字列を使わない。出どころ: harema#454。
 */
import type { SavedPlaceStatus } from '../constants'
import { googleMapsHref, googleMapsPlaceHref } from '../constants/google-maps-link'
import {
  AREA_MAX_LENGTH,
  GENRE_MAX_LENGTH,
  MEMO_MAX_LENGTH,
  SHOP_NAME_MAX_LENGTH,
  SOURCE_TEXT_MAX_LENGTH,
} from '../constants/limits'
import { hasForbiddenUsernameCharacter } from '../validations/username'

// ── 出典 ─────────────────────────────────────────────────────────────────────

const SOURCE_SITES: readonly { readonly name: string; readonly hosts: readonly string[] }[] = [
  { name: 'Instagram', hosts: ['instagram.com'] },
  { name: 'TikTok', hosts: ['tiktok.com'] },
  { name: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  { name: 'X', hosts: ['x.com', 'twitter.com'] },
  { name: 'Threads', hosts: ['threads.net', 'threads.com'] },
  { name: 'Facebook', hosts: ['facebook.com'] },
]

/** 「://」の後のホスト。最後の @ より前(名前と合言葉)・ポート・末尾の点を捨てて小文字にする。 */
function hostOf(afterScheme: string): string {
  const authority = afterScheme.split(/[/?#\\]/, 1)[0] ?? ''
  return authority
    .slice(authority.lastIndexOf('@') + 1)
    .replace(/:\d*$/, '')
    .replace(/\.+$/, '')
    .toLowerCase()
}

/**
 * 出典の欄の字が、全体で 1 つの http(s) の URL の時だけ、開く URL と「… で見る」に入れる名前を返す。
 * 名前は、実際に開くホストから作る(字の中に有名なサイトの名前が在っても、ホストが違えばそのホストを出す)。
 */
export function memoSourceLink(text: string): { url: string; name: string } | null {
  const match = /^(https?):\/\/(\S+)$/i.exec(text.trim())
  const scheme = match?.[1]
  // iPhone は「\」を区切りと読まないので、? と # より前の「\」を「/」にして、名前を作ったホストと開くホストを揃える(web のブラウザと同じ読み方)。
  const rest = match?.[2]?.replace(/^[^?#]*/, (head) => head.replaceAll('\\', '/'))
  if (scheme === undefined || rest === undefined) return null
  const host = hostOf(rest)
  if (host === '') return null
  const site = SOURCE_SITES.find(({ hosts }) => hosts.some((known) => host === known || host.endsWith(`.${known}`)))
  // 開く所の判定(`isHttpUrl`)は小文字の「http」だけを受けるので、大文字で書いた物もここで揃える。
  return { url: `${scheme.toLowerCase()}://${rest}`, name: site?.name ?? host.replace(/^www\./, '') }
}

// ── 営業時間 ──────────────────────────────────────────────────────────────────

/** `label` は曜日(元の字のまま)。読めない行は空で、`times` に元の文を入れる。 */
export type MemoHoursRow = { label: string; times: string[]; today: boolean }

/** `Date#getDay()` の番号の順。 */
const WEEKDAYS: readonly RegExp[] = [
  /^(?:日曜日|Sunday)$/i,
  /^(?:月曜日|Monday)$/i,
  /^(?:火曜日|Tuesday)$/i,
  /^(?:水曜日|Wednesday)$/i,
  /^(?:木曜日|Thursday)$/i,
  /^(?:金曜日|Friday)$/i,
  /^(?:土曜日|Saturday)$/i,
]

/** 1 日 1 行の営業時間を、曜日と時間に分ける。7 日が揃って読めた時だけ月曜始まりに並べ、ほかは元の順のまま。 */
export function memoHoursRows(lines: readonly string[] | null, today: number): MemoHoursRow[] {
  const read = (lines ?? []).map((line): { day: number; row: MemoHoursRow } => {
    const match = /^\s*([^:\uff1a]+?)\s*[:\uff1a]\s*(.+?)\s*$/.exec(line)
    const label = match?.[1] ?? ''
    const day = WEEKDAYS.findIndex((name) => name.test(label))
    if (day === -1) return { day, row: { label: '', times: [line], today: false } }
    const times = (match?.[2] ?? '')
      .split(/[,、]/)
      .map((time) => time.trim())
      .filter((time) => time !== '')
    return { day, row: { label, times, today: day === today } }
  })
  const wholeWeek = read.length === 7 && read.every(({ day }) => day !== -1) && new Set(read.map(({ day }) => day)).size === 7
  if (wholeWeek) read.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7))
  return read.map(({ row }) => row)
}

// ── リンク ────────────────────────────────────────────────────────────────────

/** 「Google マップで開く」の URL。Google の店と結べていない店は、名前と場所の検索。 */
export function memoMapsHref(shop: {
  name: string | null
  area: string | null
  googlePlaceId: string | null
}): string | null {
  const name = (shop.name ?? '').trim()
  if (shop.googlePlaceId !== null) {
    return name === '' ? googleMapsPlaceHref(shop.googlePlaceId) : googleMapsHref(name, shop.googlePlaceId)
  }
  const query = [name, (shop.area ?? '').trim()].filter((part) => part !== '').join(' ')
  return query === '' ? null : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/**
 * 緯度経度だけを指す Google マップの URL(Maps URLs の `query` は緯度経度を受ける)。場所だけを指し、店を名指ししないので、別の店の情報が出ない。
 * 一時リストを受け取った人の画面の、Google の店の番号が無く、店データの座標の在る店だけが使う。小数は 7 桁まで(指数の形の字にしない)。
 */
export function mapsPointHref(position: { readonly lat: number; readonly lng: number }): string {
  const degrees = (value: number) => value.toFixed(7).replace(/\.?0+$/, '')
  const query = `${degrees(position.lat)},${degrees(position.lng)}`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** 電話をかける URL。数字と先頭の + だけにする。 */
export function memoTelHref(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, '')
  if (digits === '') return null
  return `tel:${phone.trim().startsWith('+') ? '+' : ''}${digits}`
}

// ── 書き直し ──────────────────────────────────────────────────────────────────

export type MemoShopTextKey = 'shopName' | 'genre' | 'area' | 'memo' | 'sourceText'
export type MemoShopText = Record<MemoShopTextKey, string>

/** 変えた項目だけ。書き直しの受け口の `fields` にそのまま渡せる。 */
export type MemoShopPatch = {
  shopName?: string | null
  genre?: string | null
  area?: string | null
  memo?: string
  sourceText?: string
  status?: SavedPlaceStatus
}

export type MemoShopSaveResult = { ok: true } | { ok: false; reason: string }

export type MemoShopEditorRow = {
  shopName: string | null
  genre: string | null
  area: string | null
  status: SavedPlaceStatus | null
}

export type MemoShopEditorDeps = {
  row: MemoShopEditorRow
  /** 省略した時は送らずに溜める(保存の前の詳細)。`split` は、落ちた 1 本を 1 項目ずつに分けた送り直しか。 */
  save?: (patch: MemoShopPatch, context: { split: boolean }) => Promise<MemoShopSaveResult>
  onSaved?: (patch: MemoShopPatch) => void
  onFailed?: (failure: { patch: MemoShopPatch; reason: string }) => void
  /** ログイン切れ。この時は `onFailed` を呼ばない。 */
  onUnauthenticated?: () => void
}

export type MemoShopSnapshot = { text: MemoShopText; status: SavedPlaceStatus | null; loaded: boolean }

export type MemoShopEditor = {
  subscribe(listener: () => void): () => void
  /** 画面に出す値。変わらない間は同じ参照。 */
  snapshot(): MemoShopSnapshot
  /** 保存済みの値。 */
  saved(): { text: MemoShopText; status: SavedPlaceStatus | null }
  /** 一覧の行に無い項目を読み終わった時。2 回目からは何もしない。 */
  load(values: { memo: string; sourceText: string; status?: SavedPlaceStatus }): void
  /** 親の行が新しくなった時。 */
  sync(row: MemoShopEditorRow): void
  /** 書くたびに呼ぶ。送らない。 */
  setText(key: MemoShopTextKey, value: string): void
  /** 欄を離れた時。渡した項目だけを送る。 */
  commit(fields: Partial<MemoShopText>): void
  /** 状態を押した時。その場で送る(書きかけの字は一緒に送らない)。どの状態からどの状態へも替えられる。 */
  pickStatus(next: SavedPlaceStatus): void
  /** 書きかけの字を 1 本で送る。返す約束は、送る物が無くなった時に果たす。 */
  flush(): Promise<void>
  /** 削除を送る前。止めている間に返った返事は、`resume()` まで控える。 */
  pause(): void
  /** 削除が失敗した時。 */
  resume(): void
  /** 保存済みの値から変えた項目だけ。空の名前は入れない。 */
  changes(): MemoShopPatch
}

const TEXT_KEYS: readonly MemoShopTextKey[] = ['shopName', 'genre', 'area', 'memo', 'sourceText']
const ROW_TEXT_KEYS = ['shopName', 'genre', 'area'] as const

const TEXT_MAX_LENGTH: Record<MemoShopTextKey, number> = {
  shopName: SHOP_NAME_MAX_LENGTH,
  genre: GENRE_MAX_LENGTH,
  area: AREA_MAX_LENGTH,
  memo: MEMO_MAX_LENGTH,
  sourceText: SOURCE_TEXT_MAX_LENGTH,
}

type FieldKey = MemoShopTextKey | 'status'

/**
 * 1 つの項目。`value` = 画面の値、`saved` = 保存済みの値、`sent` = 最後に送った値(送っていなければ `saved` と同じ)、
 * `row` = 前に渡された行の値、`awaited` = 保存が通ってから、同じ値の行が来るのを待っている値。
 */
type Field<T> = { value: T; saved: T; sent: T; row: T; awaited: { value: T } | null }

function fieldOf<T>(value: T): Field<T> {
  return { value, saved: value, sent: value, row: value, awaited: null }
}

function adopt<T>(field: Field<T>, value: T): void {
  field.value = value
  field.saved = value
  field.sent = value
}

/** 保存する時の形(前後の空白を除く)。字を比べる時もこの形で比べる。 */
function same<T extends string | null>(a: T, b: T): boolean {
  return (a?.trim() ?? null) === (b?.trim() ?? null)
}

/** 貼った字に混じる見えない字。受け口が拒む字と同じ判定で落とす(残すと、何度直しても保存できず、理由も見えない)。 */
function dropInvisible(line: string): string {
  return Array.from(line.replace(/\t/g, ' '))
    .filter((character) => !hasForbiddenUsernameCharacter(character))
    .join('')
}

function limitText(key: MemoShopTextKey, value: string): string {
  const oneLine = key === 'memo' ? value : value.replace(/[\r\n\u2028\u2029]/g, '')
  const line = key === 'shopName' || key === 'genre' || key === 'area' ? dropInvisible(oneLine) : oneLine
  const characters = Array.from(line)
  return characters.length <= TEXT_MAX_LENGTH[key] ? line : characters.slice(0, TEXT_MAX_LENGTH[key]).join('')
}

function copyItem<K extends FieldKey>(from: MemoShopPatch, to: MemoShopPatch, key: K): void {
  to[key] = from[key]
}

/** 1 本にまとめた事が理由ではない落ち方。分けて送り直しても変わらない。 */
const NEVER_SPLIT: ReadonlySet<string> = new Set(['failed', 'unauthenticated', 'stale'])

export function createMemoShopEditor(deps: MemoShopEditorDeps): MemoShopEditor {
  const text: Record<MemoShopTextKey, Field<string>> = {
    shopName: fieldOf(deps.row.shopName ?? ''),
    genre: fieldOf(deps.row.genre ?? ''),
    area: fieldOf(deps.row.area ?? ''),
    memo: fieldOf(''),
    sourceText: fieldOf(''),
  }
  const status = fieldOf<SavedPlaceStatus | null>(deps.row.status)
  let loaded = false

  const listeners = new Set<() => void>()
  /** 次の 1 本に入れる項目。 */
  const queued = new Set<FieldKey>()
  /** 送っていて、まだ返事を扱い終えていない項目。 */
  const sending = new Set<FieldKey>()
  let running = false
  let paused = false
  let onResume: (() => void)[] = []
  let onIdle: (() => void)[] = []

  function textOf(read: (field: Field<string>) => string): MemoShopText {
    return {
      shopName: read(text.shopName),
      genre: read(text.genre),
      area: read(text.area),
      memo: read(text.memo),
      sourceText: read(text.sourceText),
    }
  }
  const currentText = () => textOf((field) => field.value)

  let shown: MemoShopSnapshot = { text: currentText(), status: status.value, loaded }
  function emit(): void {
    const next = currentText()
    const unchanged =
      shown.loaded === loaded && shown.status === status.value && TEXT_KEYS.every((key) => shown.text[key] === next[key])
    if (unchanged) return
    shown = { text: next, status: status.value, loaded }
    for (const listener of [...listeners]) listener()
  }

  /** 前に渡した値(保存済みか最後に送った値)と違う項目を足す。空の名前は送らない。 */
  function put(patch: MemoShopPatch, key: FieldKey, base: 'saved' | 'sent'): void {
    if (key === 'status') {
      if (status.value !== null && status.value !== status[base]) patch.status = status.value
      return
    }
    const field = text[key]
    if (same(field.value, field[base])) return
    const value = field.value.trim()
    if (key === 'shopName') {
      if (value !== '') patch.shopName = value
    } else if (key === 'genre' || key === 'area') {
      patch[key] = value === '' ? null : value
    } else {
      patch[key] = value
    }
  }

  function differs(key: FieldKey): boolean {
    const patch: MemoShopPatch = {}
    put(patch, key, 'sent')
    return patch[key] !== undefined
  }

  function enqueue(key: FieldKey): void {
    if (deps.save !== undefined && differs(key)) queued.add(key)
  }

  function keysOf(patch: MemoShopPatch): FieldKey[] {
    return [...TEXT_KEYS, 'status' as const].filter((key) => patch[key] !== undefined)
  }

  function untouched(key: FieldKey): boolean {
    if (sending.has(key)) return false
    return key === 'status' ? status.value === status.sent : same(text[key].value, text[key].sent)
  }

  function settleSaved(patch: MemoShopPatch): void {
    for (const key of keysOf(patch)) {
      sending.delete(key)
      if (key === 'status') {
        const value = patch.status ?? null
        status.saved = value
        status.sent = value
        status.awaited = { value }
      } else {
        const value = patch[key] ?? ''
        text[key].saved = value
        text[key].sent = value
        text[key].awaited = { value }
      }
    }
    emit()
    deps.onSaved?.(patch)
  }

  function settleFailed(patch: MemoShopPatch): void {
    for (const key of keysOf(patch)) {
      sending.delete(key)
      if (key === 'status') {
        status.sent = status.saved
        // 送っている間に選び直していたら、その値は次の 1 本で送る。
        if (status.value === patch.status) status.value = status.saved
      } else {
        text[key].sent = text[key].saved
      }
    }
    emit()
  }

  function report(patch: MemoShopPatch, reason: string): void {
    if (reason === 'stale') return
    if (reason === 'unauthenticated') deps.onUnauthenticated?.()
    else deps.onFailed?.({ patch, reason })
  }

  async function whileResumed(): Promise<void> {
    while (paused) await new Promise<void>((resolve) => onResume.push(resolve))
  }

  async function send(
    save: NonNullable<MemoShopEditorDeps['save']>,
    patch: MemoShopPatch,
    split: boolean,
  ): Promise<MemoShopSaveResult> {
    let result: MemoShopSaveResult
    try {
      result = await save(patch, { split })
    } catch {
      result = { ok: false, reason: 'failed' }
    }
    await whileResumed()
    return result
  }

  /** 落ちた 1 本を 1 項目ずつに分けて送り直す。落ちた項目は、全部返ってから理由ごとに 1 回で知らせる。 */
  async function sendSplit(save: NonNullable<MemoShopEditorDeps['save']>, patch: MemoShopPatch): Promise<void> {
    const failures = new Map<string, MemoShopPatch>()
    let stopped: string | null = null
    for (const key of keysOf(patch)) {
      const item: MemoShopPatch = {}
      copyItem(patch, item, key)
      let reason: string | null = stopped
      if (reason === null) {
        const result: MemoShopSaveResult = await send(save, item, true)
        if (result.ok) {
          settleSaved(item)
          // `onSaved` の中で止められた時は、次の 1 本を送る前に待つ。
          await whileResumed()
          continue
        }
        reason = result.reason
        // 人が替わった・ログインが切れた後は、残りを送っても同じ理由で落ちる。
        if (reason === 'unauthenticated' || reason === 'stale') stopped = reason
      }
      const failed = failures.get(reason) ?? {}
      copyItem(patch, failed, key)
      failures.set(reason, failed)
    }
    for (const failed of failures.values()) settleFailed(failed)
    for (const [reason, failed] of failures) report(failed, reason)
  }

  async function sendOne(save: NonNullable<MemoShopEditorDeps['save']>, patch: MemoShopPatch): Promise<void> {
    const keys = keysOf(patch)
    for (const key of keys) {
      sending.add(key)
      if (key === 'status') status.sent = status.value
      else text[key].sent = text[key].value.trim()
    }
    const result = await send(save, patch, false)
    if (result.ok) {
      settleSaved(patch)
    } else if (keys.length > 1 && !NEVER_SPLIT.has(result.reason)) {
      await sendSplit(save, patch)
    } else {
      settleFailed(patch)
      report(patch, result.reason)
    }
  }

  /** 溜まった項目を 1 本ずつ送る。同時に走るのは 1 つだけ。最初の 1 本は、呼ばれたその場で送る(頁を閉じる時のため)。 */
  async function run(): Promise<void> {
    if (deps.save === undefined || running || paused) return
    running = true
    try {
      while (queued.size > 0) {
        const patch: MemoShopPatch = {}
        for (const key of queued) put(patch, key, 'sent')
        queued.clear()
        if (keysOf(patch).length > 0) await sendOne(deps.save, patch)
        await whileResumed()
      }
    } finally {
      running = false
    }
    const waiting = onIdle
    onIdle = []
    for (const resolve of waiting) resolve()
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => shown,
    saved: () => ({ text: textOf((field) => field.saved), status: status.saved }),
    load(values) {
      if (loaded) return
      loaded = true
      adopt(text.memo, values.memo)
      adopt(text.sourceText, values.sourceText)
      // この画面が送った後の読みは、送る前の古い値を持っている事が在るので入れない。
      if (values.status !== undefined && !sending.has('status') && status.awaited === null) {
        const chosen = status.value !== status.sent
        status.saved = values.status
        status.sent = values.status
        if (!chosen) status.value = values.status
      }
      emit()
    },
    sync(row) {
      for (const key of ROW_TEXT_KEYS) syncField(text[key], row[key] ?? '', untouched(key))
      syncField(status, row.status, untouched('status'))
      emit()
    },
    setText(key, value) {
      if (!loaded && (key === 'memo' || key === 'sourceText')) return
      text[key].value = limitText(key, value)
      emit()
    },
    commit(fields) {
      for (const key of TEXT_KEYS) {
        const value = fields[key]
        if (value === undefined || (!loaded && (key === 'memo' || key === 'sourceText'))) continue
        const field = text[key]
        field.value = limitText(key, value)
        if (key === 'shopName' && field.value.trim() === '') field.value = field.sent
        enqueue(key)
      }
      emit()
      void run()
    },
    pickStatus(next) {
      if (next === status.value) return
      status.value = next
      enqueue('status')
      emit()
      void run()
    },
    flush() {
      for (const key of TEXT_KEYS) enqueue(key)
      void run()
      if (!running && queued.size === 0) return Promise.resolve()
      return new Promise((resolve) => onIdle.push(resolve))
    },
    pause() {
      paused = true
    },
    resume() {
      if (!paused) return
      paused = false
      const waiting = onResume
      onResume = []
      for (const resolve of waiting) resolve()
      void run()
    },
    changes() {
      const patch: MemoShopPatch = {}
      for (const key of TEXT_KEYS) put(patch, key, 'saved')
      put(patch, 'status', 'saved')
      return patch
    },
  }
}

/**
 * 新しい行の値を入れる。画面の値とでなく、前に渡された行と比べる。
 * 保存が通った項目は、同じ値の行が来るまで待つ(続けて直した時の、途中の値の行が遅れて来ても戻さないため)。
 */
function syncField<T extends string | null>(field: Field<T>, next: T, untouched: boolean): void {
  const changed = !same(field.row, next)
  field.row = next
  if (field.awaited !== null) {
    if (same(field.awaited.value, next)) field.awaited = null
    return
  }
  if (changed && untouched) adopt(field, next)
}

// ── 控え ─────────────────────────────────────────────────────────────────────

export type MemoShopKeep = {
  /** 在れば同じ editor、無ければ `create` で作る。使用中の印を立てる(数えない)。 */
  take(id: string, create: () => MemoShopEditor): MemoShopEditor
  /** 画面が外れた時。残りを送り、全部通っていれば捨てる。落ちた字が在れば残す。 */
  leave(id: string): void
  /** 使用中でも捨てる。以後の返事は黙る(削除の成功・ログイン切れ)。 */
  drop(id: string): void
}

/** 店の id ごとの editor の控え。画面が外れた後も、送っている途中の物と、落ちた字を失わないために持つ(メモリだけ)。 */
export function createMemoShopKeep(): MemoShopKeep {
  const entries = new Map<string, { editor: MemoShopEditor; used: boolean }>()
  return {
    take(id, create) {
      const found = entries.get(id)
      if (found !== undefined) {
        found.used = true
        return found.editor
      }
      const editor = create()
      entries.set(id, { editor, used: true })
      return editor
    },
    leave(id) {
      const entry = entries.get(id)
      if (entry === undefined) return
      entry.used = false
      void entry.editor.flush().then(() => {
        if (entry.used || entries.get(id) !== entry) return
        if (Object.keys(entry.editor.changes()).length === 0) entries.delete(id)
      })
    },
    drop(id) {
      entries.get(id)?.editor.pause()
      entries.delete(id)
    },
  }
}
