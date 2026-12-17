import { SHARED_LIST_DAYS_DEFAULT, SHARED_LIST_MAX_PER_USER, SHARED_LIST_PLACES_MAX } from '@harema/shared/constants'
import { createDraftItemKey, type CreateDraft, type CreateDraftItem } from '@harema/shared/validations'

/**
 * 一時リストの下書きを持ち回る流れ(web・単位 temp-list-unsaved・PLAN 1.1〜1.3)の、画面に依らない決まり。
 * 「リスト」の画面・保存した店の一覧の選ぶ形・作成するシート・詳細・共有から開いた保存のシートが、同じ関数を使う。
 * react・DB・Next・`@/` を import しない純粋な部品(node のテストが直接読む)。
 */

/** 保存した店の一覧の選ぶ形へ入る印(`/saved?pick=create|add`)。 */
export const PICK_PARAM = 'pick'
/** 「リスト」の画面で作成するシートを開く印(`/lists?sheet=create`)。**帯が付ける**。無い時は下書きが在ってもシートを開かない。 */
export const SHEET_PARAM = 'sheet'

export type PickMode = 'create' | 'add'

/** 選ぶ形の印を読む。`create`・`add` 以外は null(印が無い物と同じ)。 */
export function parsePickParam(value: string | string[] | null | undefined): PickMode | null {
  return value === 'create' || value === 'add' ? value : null
}

/** 作成するシートを開く印があるか。 */
export function hasSheetMark(value: string | string[] | null | undefined): boolean {
  return value === 'create'
}

/** 保存した店の一覧の選ぶ形へ行く道。 */
export function pickHref(mode: PickMode): string {
  return `/saved?${PICK_PARAM}=${mode}`
}

/** 選ぶ形の帯から、作成するシートへ戻る道(「リスト」の画面が印を見てシートを開く)。 */
export function sheetReturnHref(): string {
  return `/lists?${SHEET_PARAM}=create`
}

/** 足す途中が終わった後に戻る詳細の道。 */
export function detailHref(sharedListId: string): string {
  return `/lists/shared/${sharedListId}`
}

/** 新しく作る途中の下書き(前の下書きは呼ぶ側が捨てる)。 */
export function newCreateDraft(items: readonly CreateDraftItem[] = []): CreateDraft {
  return { mode: 'create', name: '', days: SHARED_LIST_DAYS_DEFAULT, items: [...items], memos: {} }
}

/** 作った一時リストに足す途中の下書き(店は持たない。保存した店の一覧のチェックだけが入れる店)。 */
export function newAddDraft(sharedListId: string): CreateDraft {
  return { mode: 'add', sharedListId, name: '', days: SHARED_LIST_DAYS_DEFAULT, items: [], memos: {} }
}

/** 「+ 一時リストを作成する」を押した時の扱い。今ある一時リストが上限(2 個)なら、シートを開かず知らせを出す。 */
export function startCreateOutcome(existingCount: number): 'limit' | 'open' {
  return existingCount >= SHARED_LIST_MAX_PER_USER ? 'limit' : 'open'
}

/** 選ぶ形の帯のボタン(1 つだけ)。文の鍵と、押せるか。作る途中は 0 件でも押せる・足す途中は 0 件では押せない。 */
export type PickBarButton = { key: 'createEmpty' | 'createWithCount' | 'addToList'; n?: number; enabled: boolean }

export function pickBarButton(mode: PickMode, checkedCount: number): PickBarButton {
  if (mode === 'add') return { key: 'addToList', enabled: checkedCount > 0 }
  if (checkedCount === 0) return { key: 'createEmpty', enabled: true }
  return { key: 'createWithCount', n: checkedCount, enabled: true }
}

/** 選ぶ形に入る時に付けておくチェック(下書きの保存した店のうち、一覧に在る行)。 */
export function initialCheckedIds(draft: CreateDraft | null, rowIds: ReadonlySet<string>): string[] {
  if (draft === null) return []
  return draft.items.flatMap((item) => (item.kind === 'saved' && rowIds.has(item.savedPlaceId) ? [item.savedPlaceId] : []))
}

/**
 * 帯を押した時の下書きの店(iPhone の `withCheckedSaved` と同じ決まり)。チェックの保存した店を、チェックの順に先に置く(同じ `savedPlaceId` は 1 つ)。
 * 下書きの保存していない店は後ろに残すが、チェックの保存した店と同じ店(`googlePlaceId`)の物は除く(保存した店の方を残す)。
 * `checked` は一覧の全ての行から、チェックの付いた物(順は付けた順)。メモの絞りは呼ぶ側が `memosForItems` で行う。
 */
export function itemsAfterPick(
  draftItems: readonly CreateDraftItem[],
  checked: readonly { savedPlaceId: string; googlePlaceId: string }[],
): CreateDraftItem[] {
  const seen = new Set<string>()
  const saved: CreateDraftItem[] = []
  for (const row of checked) {
    if (seen.has(row.savedPlaceId)) continue
    seen.add(row.savedPlaceId)
    saved.push({ kind: 'saved', savedPlaceId: row.savedPlaceId, googlePlaceId: row.googlePlaceId })
  }
  const savedGoogle = new Set(saved.map((item) => item.googlePlaceId))
  const unsaved = draftItems.filter((item) => item.kind === 'unsaved' && !savedGoogle.has(item.googlePlaceId))
  return [...saved, ...unsaved]
}

/** 下書きのメモを、残る店(`items`)の鍵の分だけに絞る(iPhone の `withCheckedSaved` が下書きのメモに行う絞りと同じ)。 */
export function memosForItems(
  items: readonly CreateDraftItem[],
  memos: Readonly<Record<string, string>>,
): Record<string, string> {
  const keep = new Set(items.map(createDraftItemKey))
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(memos)) if (keep.has(key)) next[key] = value
  return next
}

/** 20 店を超えるか(今の選ぶ形と同じ `placesLimit` の知らせを出す)。 */
export function itemsOverLimit(items: readonly unknown[]): boolean {
  return items.length > SHARED_LIST_PLACES_MAX
}

/**
 * 検索で選んだ店を、保存していない店として下書きに足す。同じ店(`googlePlaceId` が同じ。保存した店でも)が既に在れば足さない(`added: false`)。
 * 既に保存した店を検索で選んでも、保存していない店として入れる(入れた道で決める・A7)。
 */
export function withUnsavedPlace(
  items: readonly CreateDraftItem[],
  googlePlaceId: string,
): { items: CreateDraftItem[]; added: boolean } {
  if (items.some((item) => item.googlePlaceId === googlePlaceId)) return { items: [...items], added: false }
  return { items: [...items, { kind: 'unsaved', googlePlaceId }], added: true }
}

/** 下書きの店のうち、保存していない店があるか(同意のお知らせ・Google のロゴの出し分け)。 */
export function hasUnsavedItem(items: readonly CreateDraftItem[]): boolean {
  return items.some((item) => item.kind === 'unsaved')
}

/** 作る入力の店(`createSharedList` の `items`)。メモは店の識別の鍵で引く(無ければ空)。 */
export function toCreateInputItems(
  items: readonly CreateDraftItem[],
  memos: Readonly<Record<string, string>>,
): ({ kind: 'saved'; savedPlaceId: string; memo: string } | { kind: 'unsaved'; googlePlaceId: string; memo: string })[] {
  return items.map((item) => {
    const memo = memos[createDraftItemKey(item)] ?? ''
    return item.kind === 'saved'
      ? { kind: 'saved', savedPlaceId: item.savedPlaceId, memo }
      : { kind: 'unsaved', googlePlaceId: item.googlePlaceId, memo }
  })
}

/**
 * 改定のお知らせ(同意の取り直し)を先に出すか。保存していない店を入れる・含めて作る時で、お知らせが要り(`notice`)、
 * この画面でまだ同意していない時だけ。保存した店だけの操作には出さない(今のまま)。
 */
export function needsConsentNotice(args: { hasUnsaved: boolean; noticeDue: boolean; agreed: boolean }): boolean {
  return args.hasUnsaved && args.noticeDue && !args.agreed
}
