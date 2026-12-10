// ログインが無効と分かってログイン画面へ送る時に置く、「ログアウトされました。」の合図(sessionStorage・同じタブの中だけ)。
// LP の合図(`lp-notice.ts`・鍵 `harema:lp-notice`)と同じ作りで、鍵だけ別(LP の側の部品と検査に手を入れないため)。
// URL・cookie・サーバには何も載せない。端末に残る印は置かない(sessionStorage はタブを閉じると消える)。
// 読んだら必ず消す(1 回だけ)。60 秒を超えた印は無効。値は置いた時刻だけで、利用者を識別する物は入れない。
// 出すかどうかの最後の判断は `/login` のサーバ側の状態(`getSessionState()`)とこの合図の両方で決める(login-session-gate.tsx)。
export const SESSION_NOTICE_KEY = 'harema:session-notice'
export const SESSION_NOTICE_MAX_AGE_MS = 60_000

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const defaultStorage: GetStorage = () => window.sessionStorage

/** 合図を置く。保存が使えない環境では何もしない(知らせが出ないだけ)。 */
export function markSessionNotice(getStorage: GetStorage = defaultStorage, now: number = Date.now()): void {
  try {
    getStorage().setItem(SESSION_NOTICE_KEY, JSON.stringify({ t: now }))
  } catch {
    // 保存が使えない環境。知らせを出さないだけ。
  }
}

/** 合図を読んで必ず消す。形が合い、60 秒以内に置かれた物なら true。 */
export function takeSessionNotice(getStorage: GetStorage = defaultStorage, now: number = Date.now()): boolean {
  let raw: string | null = null
  try {
    const storage = getStorage()
    raw = storage.getItem(SESSION_NOTICE_KEY)
    try {
      storage.removeItem(SESSION_NOTICE_KEY)
    } catch {
      // 消せなくても読んだ結果は下で判定する。
    }
  } catch {
    return false
  }
  if (raw === null) return false
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return false
    const { t } = v as { t?: unknown }
    if (typeof t !== 'number' || !Number.isFinite(t)) return false
    const age = now - t
    return age >= 0 && age <= SESSION_NOTICE_MAX_AGE_MS
  } catch {
    return false
  }
}

// 「置かない」の印(メモリの中だけ・保存領域に書かない)。登録の中止の間、ガードの部品が合図も移動も出さないために使う。
// 中止の後は client が文書ごと読み直す移動(LP へ)をするので、メモリの印は移った先に残らない。60 秒で無効。
let heldAt: number | null = null

export function holdSessionNotice(now: number = Date.now()): void {
  heldAt = now
}

export function releaseSessionNotice(): void {
  heldAt = null
}

export function sessionNoticeHeld(now: number = Date.now()): boolean {
  if (heldAt === null) return false
  const age = now - heldAt
  return age >= 0 && age <= SESSION_NOTICE_MAX_AGE_MS
}
