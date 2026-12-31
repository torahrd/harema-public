import { SHARE_HANDOFF_FUTURE_SKEW_MS, SHARE_HANDOFF_TTL_MS } from '@harema/shared/validations/share-handoff'
import { SHARED_LIST_PATH_PATTERN } from '@harema/shared/constants'

// 共有のリストの見る画面(/s/<token>)でログインしていない人が「まとめて保存」を押した時、ログインの後に同じ画面へ戻すための置き場
// (sessionStorage・同じタブの中だけ)。`share-pending.ts` と同じ作り: 置く → 読んだら必ず消す → 期限(10 分・1 分先まで)。
// 戻り先は `/s/<16 進 64 字>` の道だけ(正規表現に合う同じサイトの道。`//evil`・`https://…` は通さない)。
// 相対 import・package import だけ(`@/`・`server-only` を持たない)。
export const SHARED_LIST_RETURN_KEY = 'harema:shared-list-return'

const SHARED_LIST_TTL_MS = SHARE_HANDOFF_TTL_MS

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const defaultStorage: GetStorage = () => window.sessionStorage

/** 戻り先に置いてよい道か(`/s/<64 字の 16 進>` だけ)。 */
export function isSharedListReturnPath(path: unknown): path is string {
  return typeof path === 'string' && SHARED_LIST_PATH_PATTERN.test(path)
}

export function putPendingSharedListReturn(
  path: string,
  getStorage: GetStorage = defaultStorage,
  now: number = Date.now(),
): void {
  if (!isSharedListReturnPath(path)) return
  try {
    getStorage().setItem(SHARED_LIST_RETURN_KEY, JSON.stringify({ v: 1, path, createdAt: now }))
  } catch {
    // 保存が使えない環境。ログインの後に戻れないだけで、ログインは普通に進む。
  }
}

/** 置いた字から戻り先を取り出す。形・道・期限が外れた物は null。 */
function parsePending(raw: string | null, now: number): string | null {
  if (raw === null) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof json !== 'object' || json === null) return null
  const { v, path, createdAt } = json as { v?: unknown; path?: unknown; createdAt?: unknown }
  if (v !== 1 || !isSharedListReturnPath(path) || typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null
  const age = now - createdAt
  if (age > SHARED_LIST_TTL_MS || age < -SHARE_HANDOFF_FUTURE_SKEW_MS) return null
  return path
}

/** 戻り先が在るか(消さない)。改定のお知らせが要る人を、同意の前に戻さないために見る(`hasPendingShare` と同じ役)。 */
export function hasPendingSharedListReturn(getStorage: GetStorage = defaultStorage, now: number = Date.now()): boolean {
  try {
    return parsePending(getStorage().getItem(SHARED_LIST_RETURN_KEY), now) !== null
  } catch {
    return false
  }
}

/** 読んだら消す。形・道・期限が外れた物は null。 */
export function takePendingSharedListReturn(
  getStorage: GetStorage = defaultStorage,
  now: number = Date.now(),
): string | null {
  let raw: string | null = null
  try {
    const storage = getStorage()
    raw = storage.getItem(SHARED_LIST_RETURN_KEY)
    try {
      storage.removeItem(SHARED_LIST_RETURN_KEY)
    } catch {
      // 消せなくても読んだ結果は下で判定する。
    }
  } catch {
    return null
  }
  return parsePending(raw, now)
}
