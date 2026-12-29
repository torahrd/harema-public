/**
 * メモの書く所の純粋な関数(web と iPhone で同じ物を使う)。画面・通信・保存を持たない。
 *
 * 保存の受け口に渡す形を `saveInputFromDraft` の 1 か所で作る。守る事は 2 つ。
 * - 店のデータの候補は番号(`shopDataId`)だけを渡す。名前・ジャンル・場所・緯度経度はサーバが店のデータから引く。
 * - Google の候補は place_id と、利用者が書いた字だけを渡す。Google が返した店名と住所は下書きにも入れない(Google の規約 3.2.3)。
 */
import type { SavedPlaceStatus } from '../constants'
import { hasForbiddenUsernameCharacter } from '../validations/username'

/** 書く所と「保存の前の詳細」が受け渡す下書き。 */
export type MemoDraft = {
  shopName: string
  genre: string | null
  area: string | null
  /** 店のデータの候補だけが持つ。保存の受け口には渡さない(画面の表示のため)。 */
  position: { lat: number; lng: number } | null
  shopDataId: string | null
  googlePlaceId: string | null
  listIds: string[]
  status: SavedPlaceStatus
}

/** 書き始めた所から決まる値(入れるリストと、押した所の行の状態)。 */
export type MemoWriteContext = { listIds: readonly string[]; status: SavedPlaceStatus }

/** 書いた字から分けた店の名前と場所(「ためしの店 中目黒」= ためしの店 + 中目黒)。候補の検索の返事の `typed`。 */
export type MemoTyped = { shopName: string; area: string | null }

/** 店のデータの候補の、下書きに使う項目。 */
export type MemoWriteShop = {
  shopDataId: string
  shopName: string
  genre: string | null
  area: string | null
  position: { lat: number; lng: number }
}

/** 店のデータの候補を引くまでの、最後の字からの待ち時間(ms)。Google の候補の `SEARCH_DEBOUNCE_MS` とは別。 */
export const SHOP_SEARCH_DEBOUNCE_MS = 200

/** 店の名前の字数の上限(コードポイント。DB の CHECK と同じ)。 */
export const MEMO_NAME_MAX_LENGTH = 100

/**
 * 見えない字を落とし、全角の空白を半角に、続く空白を 1 つにして、前後を落とす。
 * 見えない字(貼り付けた店名に混じる)は保存の受け口が拒むので、残すと何度押しても保存できない。判定は受け口と同じ物。
 */
export function cleanTyped(text: string): string {
  // U+FEFF は `\s` に入るので、空白に替わる前に落とす。
  const spaced = text.replace(/\uFEFF/g, '').replace(/[\s　]/g, ' ')
  const visible = Array.from(spaced).filter((char) => !hasForbiddenUsernameCharacter(char))
  return visible.join('').replace(/ +/g, ' ').trim()
}

/** 候補の検索の返事が無い時(まだ・失敗)の、書いた字の読み方。全部を店の名前とし、場所は無し。 */
export function typedFromText(text: string): MemoTyped {
  return { shopName: Array.from(cleanTyped(text)).slice(0, MEMO_NAME_MAX_LENGTH).join(''), area: null }
}

export function draftFromShop(shop: MemoWriteShop, context: MemoWriteContext): MemoDraft {
  return {
    shopName: shop.shopName,
    genre: shop.genre,
    area: shop.area,
    position: shop.position,
    shopDataId: shop.shopDataId,
    googlePlaceId: null,
    listIds: [...context.listIds],
    status: context.status,
  }
}

/** Google の候補。名前は利用者が書いた字にする。候補の店名と住所は受け取らない(渡せない形にしておく)。 */
export function draftFromGoogle(googlePlaceId: string, typed: MemoTyped, context: MemoWriteContext): MemoDraft {
  return { ...draftFromText(typed, context), googlePlaceId }
}

/** 候補を選ばずに、書いた字のまま。 */
export function draftFromText(typed: MemoTyped, context: MemoWriteContext): MemoDraft {
  return {
    shopName: typed.shopName,
    genre: null,
    area: typed.area,
    position: null,
    shopDataId: null,
    googlePlaceId: null,
    listIds: [...context.listIds],
    status: context.status,
  }
}

/** 札を押した時。入っていれば外し、無ければ足す。 */
export function toggleListId(listIds: readonly string[], id: string): string[] {
  return listIds.includes(id) ? listIds.filter((listId) => listId !== id) : [...listIds, id]
}

/** 「保存の前の詳細」で利用者が書き直した項目。触っていない項目は入れない。 */
export type MemoDraftEdits = {
  shopName?: string
  genre?: string | null
  area?: string | null
  memo?: string
  sourceText?: string
  sourceTitle?: string
}

/** 保存の受け口に渡す形(`saveMemoShop` の `SaveMemoShopInput`)。 */
export type MemoSaveInput = {
  shopDataId?: string
  googlePlaceId?: string
  shopName?: string
  genre?: string | null
  area?: string | null
  status: SavedPlaceStatus
  memo?: string
  sourceText?: string
  sourceTitle?: string
  listIds: string[]
}

/**
 * `shopFields: false` は、店の名前・ジャンル・場所の保存を足した改定に同意していない人(候補の検索が `consent_required` を返した時)。
 * その人には、今までの保存と同じ項目(place_id・状態・リスト・メモ・出典)だけを渡す。place_id の無い下書きは保存できないので null。
 */
export function saveInputFromDraft(
  draft: MemoDraft,
  edits: MemoDraftEdits | undefined,
  options: { shopFields: boolean },
): MemoSaveInput | null
export function saveInputFromDraft(draft: MemoDraft, edits?: MemoDraftEdits): MemoSaveInput
export function saveInputFromDraft(
  draft: MemoDraft,
  edits: MemoDraftEdits = {},
  { shopFields }: { shopFields: boolean } = { shopFields: true },
): MemoSaveInput | null {
  const common = { status: draft.status, listIds: [...draft.listIds] }
  if (!shopFields) {
    if (draft.googlePlaceId === null) return null
    const { shopName: _shopName, genre: _genre, area: _area, ...rest } = edits
    return { googlePlaceId: draft.googlePlaceId, ...common, ...rest }
  }
  if (draft.shopDataId !== null) return { shopDataId: draft.shopDataId, ...common, ...edits }
  const written = { shopName: draft.shopName, genre: draft.genre, area: draft.area }
  if (draft.googlePlaceId !== null) return { googlePlaceId: draft.googlePlaceId, ...written, ...common, ...edits }
  return { ...written, ...common, ...edits }
}
