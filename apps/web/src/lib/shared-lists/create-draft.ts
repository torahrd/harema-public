import { z } from 'zod'
import { createDraftSchema, type CreateDraft } from '@harema/shared/validations'

export { createDraftItemKey, createDraftSchema, type CreateDraft, type CreateDraftItem } from '@harema/shared/validations'

/**
 * 一時リストの下書き(作る途中・足す途中。単位 temp-list-unsaved・PLAN 1.1)の置き場(sessionStorage・同じタブの中だけ)。
 * 作成するシート → 「+ 保存した店から選ぶ」(保存した店の一覧の選ぶ形)→ 戻る、の間で、名前・日数・選んだ店・メモを持ち回る。
 *
 * - **置く・読む・捨てる**の 3 つだけ。**読んでも消さない・期限は置かない**(`pending-return.ts`・`share-pending.ts` は読んだら消す・期限 10 分で、役目が違う)。
 *   消えるのは、作成が成功した時・取り消した時(画面が `discardCreateDraft` を呼ぶ)・タブを閉じた時(sessionStorage の仕組み)・ログアウトと退会の時・
 *   読む時に今の本人と違った時。頁を読み直しても残る。iPhone は同じ働きを記憶の中に持つ(アプリを終えると消える。面の仕組みの違い)。
 * - **本人の `sub` を一緒に置く**。読む時に今の本人(`getVerifiedUser()` の `sub`)と違えば捨てて null(同じタブで別の人がログインした時に、前の人の下書きが出ない)。
 *   ログアウトと退会の時の `discardCreateDraft` が先に消すが、消し損ねても本人の照らしが守る。`sub` は照らすためだけで、認可には使わない。
 * - 読む時は形を Zod で確かめ、違う物・壊れた物は捨てて null。置く時も形を確かめ、違えば置かない。
 * - 保存が使えない環境(例外)では置けず・読めないだけで、作る手順は普通に進む(下書きが残らないだけ)。
 * 相対 import・package import だけ(`@/`・`server-only` を持たない。node の検査が直接読む)。
 */
export const CREATE_DRAFT_KEY = 'harema:shared-list-draft'

/** 下書きの入れ物の形の版(`v`)。形を変えたら上げる(古い物は捨てられる)。 */
const CREATE_DRAFT_VERSION = 1

/** 下書きの中身の形(店・名前・日数・メモ)は shared の `createDraftSchema`(iPhone も同じ型を使う)。 */
const envelopeSchema = z.object({ v: z.literal(CREATE_DRAFT_VERSION), sub: z.string().min(1), draft: createDraftSchema })

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const defaultStorage: GetStorage = () => window.sessionStorage

/** 下書きを置く(同じ鍵を上書き)。`sub` は今の本人。形が違う・保存が使えない時は何もしない。 */
export function putCreateDraft(sub: string, draft: CreateDraft, getStorage: GetStorage = defaultStorage): void {
  const parsed = envelopeSchema.safeParse({ v: CREATE_DRAFT_VERSION, sub, draft })
  if (!parsed.success) return
  try {
    getStorage().setItem(CREATE_DRAFT_KEY, JSON.stringify(parsed.data))
  } catch {
    // 保存が使えない環境。下書きが残らないだけで、作る手順は普通に進む。
  }
}

/** 保存してある下書きの生の文字(無ければ null・保存が使えない環境も null)。画面が `useSyncExternalStore` で読む。 */
export function readCreateDraftRaw(getStorage: GetStorage = defaultStorage): string | null {
  try {
    return getStorage().getItem(CREATE_DRAFT_KEY)
  } catch {
    return null
  }
}

/**
 * 生の文字から下書きを取り出す(何も書き換えない純粋な関数)。置いた本人が `sub` と違う物・形が外れた物・壊れた物は null。
 * 画面の描画の中で使えるよう、捨てる処理は含めない(捨てるのは `readCreateDraft`)。
 */
export function parseCreateDraft(raw: string | null, sub: string): CreateDraft | null {
  if (raw === null) return null
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const parsed = envelopeSchema.safeParse(json)
  if (!parsed.success || parsed.data.sub !== sub) return null
  return parsed.data.draft
}

/**
 * 下書きを読む。**読んでも消さない**。置いた本人が `sub` と違う物・形が外れた物・壊れた物は、捨てて null。
 * 置いていなければ null。
 */
export function readCreateDraft(sub: string, getStorage: GetStorage = defaultStorage): CreateDraft | null {
  const raw = readCreateDraftRaw(getStorage)
  if (raw === null) return null
  const draft = parseCreateDraft(raw, sub)
  if (draft === null) discardCreateDraft(getStorage)
  return draft
}

/** 下書きを捨てる(作成が成功した時・取り消した時・ログアウトと退会の時)。無くても何も起きない。 */
export function discardCreateDraft(getStorage: GetStorage = defaultStorage): void {
  try {
    getStorage().removeItem(CREATE_DRAFT_KEY)
  } catch {
    // 消せない環境。読む時に本人と形を照らすので、残っても別の人には出ない。
  }
}
