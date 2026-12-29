/**
 * 文字数上限。DB CHECK(schema-contract.md §2.2 / §2.5)と鏡像で、アプリ層 Zod の
 * 二重チェック(spec §8)に使う。基準は char_length(コードポイント)。
 */
export const USERNAME_MIN_LENGTH = 1
export const USERNAME_MAX_LENGTH = 15
export const MEMO_MAX_LENGTH = 500
export const SOURCE_TEXT_MAX_LENGTH = 1000
export const SOURCE_TITLE_MAX_LENGTH = 200

/**
 * 本人の行に持つ店の名前・ジャンル・場所の字数の上限(harema#454)。DB CHECK(`saved_places` の `shop_name`・`genre`・`area`・
 * 38 本目 `20261231000001_saved_shop_fields.sql`)と鏡像。基準は char_length(コードポイント)。
 */
export const SHOP_NAME_MAX_LENGTH = 100
export const GENRE_MAX_LENGTH = 20
export const AREA_MAX_LENGTH = 40

/**
 * google_place_id の上限だけは DB CHECK に対応物が無い(places.google_place_id は text unique)。
 * クライアントから来る唯一の外部 ID を無制限に受けないための防御的上限で、Google の Place ID
 * (実測 27〜200 文字台)に対して十分な余裕を取った値。
 */
export const GOOGLE_PLACE_ID_MAX_LENGTH = 512

/**
 * 共有(他のアプリの「共有」)から検索欄に入れる文字の上限(コードポイント)。長い本文をそのまま検索に投げない。
 * 共有の中身の受け渡しの検証(`validations/share-handoff.ts`)と、共有の文の解析(mobile の `parse-shared.ts`)が
 * 同じ値を使う。
 */
export const SHARE_QUERY_MAX_LENGTH = 60

/**
 * リスト(`public.lists` / `public.list_places`・段 2a)の上限。
 * 名前とアイコンの長さは DB CHECK(`char_length(name) between 1 and 15`・`char_length(icon) between 1 and 32`)の鏡像。
 * 名前の上限は**所有者の決定(2026-11-26 00:56 JST・harema#152)**。22 本目は 30 で置き、28 本目(`20261128000001_list_name_15.sql`)が 15 に置き換えた。変えるときは新しい migration で制約を替え、この値と ja/en の説明の文も合わせる。
 * リストの数の上限(`LIST_MAX_PER_USER`)は**所有者の決定(2026-11-26 00:04 JST・harema#152。11-29 の公開の値。有料の段の数は料金の段と一緒に決める)**。DB のトリガー
 * (`private.enforce_list_limit`・SQLSTATE 54000)が同じ値を持つ。変えるときは新しい migration で関数を置き換え、この値も合わせる。
 */
export const LIST_NAME_MAX_LENGTH = 15
export const LIST_ICON_MAX_LENGTH = 32
export const LIST_MAX_PER_USER = 3

/**
 * 一覧の「選ぶ」と一括の出し入れで 1 回に扱う店の数の上限。**仮の上限(所有者の決定ではない)**。
 * 1 回の送信を限り、URL と応答を大きくしすぎないための値。
 */
export const LIST_BULK_MAX = 100

/**
 * 共有のリスト = 一時リスト(`public.shared_lists` / `shared_list_places` / `shared_list_votes`・29 本目 `20261215000001_shared_lists.sql`)の値。
 * 次の数は DB が同じ値を持つ(`tests`: `apps/web/src/lib/shared-lists/test/shared-list-contract.test.mjs` が migration の文字と照らす):
 * - `SHARED_LIST_MAX_PER_USER`: 1 人が同時に持てる数(期限の残る行。トリガー `private.shared_lists_before_insert`・SQLSTATE 54000・detail `max=2`)。
 *   所有者の決定(harema#152 のコメント 7556202986「別枠で２個だけにする。」)。
 * - `SHARED_LIST_PLACES_MAX`: 1 つに入れる店の数(`shared_list_places.position` の CHECK 0〜19)。
 * - `SHARED_LIST_DAYS_DEFAULT`・`_MIN`・`_MAX`: 期限の日数。既定 30 日(表の既定値)。作った時刻から 1〜90 日(表の CHECK・
 *   `create_shared_list`・`set_shared_list_expiry` の日数の確かめ)。所有者の決定(7556515808・7557212704)。
 * - `SHARED_LIST_VOTERS_MAX`: 1 つのリストに投票できる人の数(ニックネームの数。新しいニックネームの `shared_list_vote` の `cast` の上限・SQLSTATE 54000・detail `max=100`。
 *   上限でも投票先の変更と取り消しはできる)。所有者の決定(harema#152 のコメント 7694096626・7694579221)。
 * - `SHARED_LIST_NICKNAME_MAX_LENGTH`: 投票のニックネームの字数の上限(NFKC の後・前後の空白を除いた後のコードポイント数。`shared_list_votes.nickname` の CHECK)。
 *   下限は 1。承認済みの文「1〜15 文字で入力してください。」(計画 §5.2)。
 * 変えるときは新しい migration で置き換え、この値と ja/en の文も合わせる。
 * リンクの値(`token`)は 16 進 64 字(乱数 244 ビット)。DB の `shared_list_view` が同じ形でなければ 0 行を返す。
 * メモの文字数は `MEMO_MAX_LENGTH`(500。`shared_list_places.memo` の CHECK も同じ)。
 */
export const SHARED_LIST_MAX_PER_USER = 2
export const SHARED_LIST_PLACES_MAX = 20
export const SHARED_LIST_DAYS_DEFAULT = 30
export const SHARED_LIST_DAYS_MIN = 1
export const SHARED_LIST_DAYS_MAX = 90
export const SHARED_LIST_VOTERS_MAX = 100
export const SHARED_LIST_NICKNAME_MAX_LENGTH = 15
export const SHARED_LIST_TOKEN_LENGTH = 64

/**
 * Google マップの保存リストの取り込み(harema#119)の、端末の中で読む時の上限と、1 回にサーバへ送る店の数。
 * ファイルの上限は、圧縮爆弾や大きすぎるファイルで画面が固まらないための値(`packages/shared/place-import`)。
 * 1 日の件数と合計の上限はここに持たない(DB の `claim_place_import`・`place_import_state` だけが持つ)。
 * `PLACE_IMPORT_BATCH_MAX` は、選んだ全部を 1 回で送る数の上限。DB の 1 人 1 日の数(`place_import_state`・`claim_place_import` の
 * `c_user_day`)と、`save_imported_places` の店の数の上限と同じ値(`import-wiring.test.mjs` が 4 か所を照らす)。
 */
export const PLACE_IMPORT_FILE_MAX_BYTES = 20 * 1024 * 1024
export const PLACE_IMPORT_CSV_MAX_COUNT = 500
export const PLACE_IMPORT_CSV_MAX_BYTES = 5 * 1024 * 1024
export const PLACE_IMPORT_TOTAL_MAX_BYTES = 20 * 1024 * 1024
export const PLACE_IMPORT_MAX_ROWS = 5000
export const PLACE_IMPORT_BATCH_MAX = 15
