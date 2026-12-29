import type { SavedPlaceStatus } from '@harema/shared/constants'

/**
 * 一覧の 1 行。client へ渡すのはこの 7 つだけ。座標(`position`)は一覧の地図のピンのためで、
 * 3 状態とも(自分の行だけ・RLS)。memo・source_* は**構造的に**渡さない
 * (spec §11.1 / 一覧は表示に要る値しか持たない)。`googlePlaceId` を渡すのは、店名を持たない行の
 * 表示用の Place Details をクライアント側で取るため(spec §4.3)と、一時リストに店を入れるため。
 */
export type SavedListRow = {
  id: string
  status: SavedPlaceStatus
  googlePlaceId: string
  position: { lat: number; lng: number } | null
  /** その店が入っているリストの id(絞りと行の絵に使う)。 */
  listIds: string[]
  /** 本人の行が持つ店名。在る行は、これと `area` を出し、Google の店の情報を取らない。null = 持っていない今までの店。 */
  shopName: string | null
  /** 本人の行が持つ場所。無ければ 2 行目は空。 */
  area: string | null
}

/**
 * 行に出す 2 値。店名を持たない行は Google から取った店名と住所(Pro 帯・spec §4.2)で、取得結果はセッション内の
 * 表示だけに使い、サーバ・DB へ送らない(Places API 規約:places に店名・住所を保存しない)。店名を持つ行は
 * 本人の行の `shopName` と `area`(無ければ空)。
 */
export type PlaceDisplay = {
  displayName: string
  formattedAddress: string
}

/** 3 タブの件数バッジ。出している行から数え、Places API は呼ばない(spec §4.2 に「件数」の行は無い)。 */
export type SavedListCounts = Record<SavedPlaceStatus, number>
