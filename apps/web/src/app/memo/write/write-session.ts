import type { MemoSaveInput } from '@harema/shared/memo'

/**
 * 書く行と保存の前の詳細が一緒に使う控え。外枠 1 つごとに持ち、外枠が外れると消える
 * (ログインし直すとモジュールの変数は残るので、前の人の同意や番号を次の人に使わない)。
 */
export type WriteSession = {
  lastSend: { readonly body: string; readonly saveId: string } | null
  consented: boolean
  /** 店データの店(番号)を Google の店と結んだ答え(null = 結べない店)。結ぶたびに、全員で共用の枠を使う。 */
  readonly resolved: Map<string, string | null>
}
const sessions = new WeakMap<object, WriteSession>()

/** `owner`(外枠が 1 回だけ作る物。鍵に使うだけで中身は触らない)の控え。 */
export function sessionOf(owner: object): WriteSession {
  const found = sessions.get(owner)
  if (found !== undefined) return found
  const session: WriteSession = { lastSend: null, consented: false, resolved: new Map() }
  sessions.set(owner, session)
  return session
}

/** 送る番号。リストのほかが最後に送った物と同じなら同じ番号(返事が届かずに押し直しても、同じ店が 2 行にならない)。 */
export function saveIdFor(session: WriteSession, input: MemoSaveInput): string {
  const entries = Object.entries(input).filter(([key]) => key !== 'listIds')
  const body = JSON.stringify(entries.sort(([a], [b]) => (a < b ? -1 : 1)))
  if (session.lastSend?.body !== body) session.lastSend = { body, saveId: crypto.randomUUID() }
  return session.lastSend.saveId
}

/** 保存できた。遅れて届いた前の保存が、今の保存の番号を消さないように照らす。 */
export function forgetSave(session: WriteSession, saveId: string): void {
  if (session.lastSend?.saveId === saveId) session.lastSend = null
}

/** この外枠で改定に同意した印(`open` は読み直しが済むまで偽のままなので、二度聞かないために持つ)。 */
export function markConsented(session: WriteSession): void {
  session.consented = true
}

export function hasConsented(session: WriteSession): boolean {
  return session.consented
}
