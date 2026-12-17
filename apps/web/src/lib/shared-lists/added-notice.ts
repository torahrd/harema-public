// 保存した店の一覧の選ぶ形(足す途中。`/saved?pick=add`)の帯で一時リストに店を入れた後、詳細へ戻った時に出す「一時リストに入れました。」(`shared-added`)の合図
// (sessionStorage・同じタブの中だけ)。ログアウト・退会の知らせの合図(`lp-notice.ts`)と同じ作り: 置く → 読んだら必ず消す(1 回だけ)→ 60 秒を超えた印は無効。
// 詳細のリストの ID を一緒に置き、その詳細だけが受ける(別のリストの詳細・戻らなかった時の古い印では出さない)。URL・cookie・サーバには何も載せない。
// 値は置いた時刻と一時リストの ID だけで、利用者を識別する物は入れない。相対 import・package import だけ(`@/`・`server-only` を持たない)。
export const SHARED_ADDED_NOTICE_KEY = 'harema:shared-added-notice'
export const SHARED_ADDED_NOTICE_MAX_AGE_MS = 60_000

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const defaultStorage: GetStorage = () => window.sessionStorage

/** 合図を置く。保存が使えない環境では何もしない(知らせが出ないだけ)。 */
export function markSharedAddedNotice(
  sharedListId: string,
  getStorage: GetStorage = defaultStorage,
  now: number = Date.now(),
): void {
  try {
    getStorage().setItem(SHARED_ADDED_NOTICE_KEY, JSON.stringify({ id: sharedListId, t: now }))
  } catch {
    // 保存が使えない環境。知らせを出さないだけ。
  }
}

/** 合図を読んで必ず消す。形が合い、60 秒以内に置かれ、`sharedListId` が同じ物なら true。 */
export function takeSharedAddedNotice(
  sharedListId: string,
  getStorage: GetStorage = defaultStorage,
  now: number = Date.now(),
): boolean {
  let raw: string | null = null
  try {
    const storage = getStorage()
    raw = storage.getItem(SHARED_ADDED_NOTICE_KEY)
    try {
      storage.removeItem(SHARED_ADDED_NOTICE_KEY)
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
    const { id, t } = v as { id?: unknown; t?: unknown }
    if (typeof id !== 'string' || id !== sharedListId) return false
    if (typeof t !== 'number' || !Number.isFinite(t)) return false
    const age = now - t
    return age >= 0 && age <= SHARED_ADDED_NOTICE_MAX_AGE_MS
  } catch {
    return false
  }
}
