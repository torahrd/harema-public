/**
 * 共有された文字の頭にある日本の住所を除く(純粋・ネットワークを使わない)。
 *
 * Google マップの共有は「住所 店名」の形で届くことがある(例「京都府京都市右京区… パンとエスプレッソと嵐山庭園」)。
 * 住所のまま検索すると候補が 0 件になるので、店名を読む所(`nameFromGoogleMapsUrl`・`queryFromText`)で先頭の住所を除く。
 *
 * 住所と見なす物(空白で区切った 1 語):
 *   - 任意の「日本、」と郵便番号「〒nnn-nnnn」(それぞれ別の語でも、「日本、」が語の頭に付いていてもよい)の後の、
 *   - 47 都道府県の名で始まり、その後に市区町村郡のどれかを含み、**さらにその後に数字(半角・全角)か「丁目」「番地」を含む** 1 語。
 *   番地の無い語(「北海道海鮮市場」「東京都庁」)は店名として残す。
 *   番地が次の 1 語に分かれた形(「…赤坂 ２丁目１４−８」)は、住所の 1 語が都道府県 + 市区町村郡までで、次の 1 語が番地だけ
 *   (数字・ハイフン・「丁目」「番地」「番」「号」「の」だけ)なら、2 語で住所と見なす。
 * 階の語(「3F」「３階」「B1F」「地下1階」など、1 語の全体が階の形の物)が住所の直後の 2 語までの中にあれば、その語までを除く
 * (間のビルの名も除く)。無ければ住所の 1 語だけを除く。
 *
 * 入れ子の繰り返しを使わない: 空白で語に分け、頭の数語だけを見る(入力の長さに比例して終わる)。
 */

/**
 * 47 都道府県の名(語の頭に当たる物)。日本語の文字列として直書きしない約束(面 A の日本語は辞書だけ・i18n-no-literal の検査)なので、
 * 1 つの正規表現にする(選択肢の列だけで、入れ子の繰り返しは無い)。
 */
const PREFECTURE_PREFIX =
  /^(?:北海道|青森県|岩手県|宮城県|秋田県|山形県|福島県|茨城県|栃木県|群馬県|埼玉県|千葉県|東京都|神奈川県|新潟県|富山県|石川県|福井県|山梨県|長野県|岐阜県|静岡県|愛知県|三重県|滋賀県|京都府|大阪府|兵庫県|奈良県|和歌山県|鳥取県|島根県|岡山県|広島県|山口県|徳島県|香川県|愛媛県|高知県|福岡県|佐賀県|長崎県|熊本県|大分県|宮崎県|鹿児島県|沖縄県)/u

/** 市区町村郡の字。 */
const MUNICIPALITY_CHAR = /[市区町村郡]/u
/** 市区町村郡の後に要る、番地の印(数字は半角・全角)。 */
const NUMBER_OR_BLOCK = /[0-9０-９]|丁目|番地/u
/** 郵便番号の 1 語(NFKC の後)。 */
const POSTAL_WORD = /^〒\d{3}-?\d{4}$/u
/** 階の 1 語(NFKC・小文字の後): 3F・3階・B1F・地下1階。 */
const FLOOR_WORD = /^(?:b\d{1,2}[f階]|地下\d{1,2}階|\d{1,3}[f階])$/u

/** 番地だけの 1 語(NFKC の後): 数字・ハイフン類・「丁目」「番地」「番」「号」「の」だけ。 */
const BLOCK_ONLY_WORD = /^(?:[0-9]|[-‐−－ー]|丁目|番地|番|号|の)+$/u

/** 階の語を探す範囲(住所の直後の語数)。 */
const FLOOR_SEARCH_WORDS = 2

const WHITESPACE = /\s+/u
const JAPAN_PREFIX = /^日本[、,]/u

function isAddressWord(word: string): boolean {
  const prefecture = PREFECTURE_PREFIX.exec(word)
  if (prefecture === null) return false
  const rest = word.slice(prefecture[0].length)
  const municipality = MUNICIPALITY_CHAR.exec(rest)
  if (municipality === null) return false
  return NUMBER_OR_BLOCK.test(rest.slice(municipality.index + 1))
}

/** 都道府県 + 市区町村郡までで番地が無い 1 語(次の 1 語が番地だけなら、2 語で住所と見なす)。 */
function isAddressHead(word: string): boolean {
  const prefecture = PREFECTURE_PREFIX.exec(word)
  if (prefecture === null) return false
  return MUNICIPALITY_CHAR.test(word.slice(prefecture[0].length))
}

function isFloorWord(word: string): boolean {
  return FLOOR_WORD.test(word.normalize('NFKC').toLowerCase())
}

/**
 * 先頭の日本の住所(と、直後の階の語まで)を除く。住所が頭に無ければ、入力をそのまま返す。
 * 空白は 1 つの半角空白にそろえて返す(住所を除いた時だけ)。
 */
export function stripLeadingJapaneseAddress(value: string): string {
  const words = value.trim().split(WHITESPACE)
  let index = 0

  // 「日本、」(語の頭に付くか、単独の語)
  const first = words[0] ?? ''
  if (JAPAN_PREFIX.test(first)) {
    const remainder = first.replace(JAPAN_PREFIX, '')
    if (remainder === '') {
      index = 1
    } else {
      words[0] = remainder
    }
  }
  // 郵便番号
  const postal = words[index]
  if (postal !== undefined && POSTAL_WORD.test(postal.normalize('NFKC'))) index += 1

  const address = words[index]
  if (address === undefined) return value
  if (isAddressWord(address)) {
    index += 1
  } else {
    const next = words[index + 1]
    if (!isAddressHead(address) || next === undefined || !BLOCK_ONLY_WORD.test(next.normalize('NFKC'))) return value
    index += 2
  }

  // 住所の直後の 2 語までに階の語があれば、その語まで除く
  for (let offset = 0; offset < FLOOR_SEARCH_WORDS; offset += 1) {
    const candidate = words[index + offset]
    if (candidate === undefined) break
    if (isFloorWord(candidate)) {
      index += offset + 1
      break
    }
  }
  return words.slice(index).join(' ')
}

/**
 * 地図の「ラベル」(`q=` や `/maps/place/<名前>` の値)から店名を読む。
 * 「店名, 住所」の形は今どおり最初の `,` の前を使い、「住所 店名」の形は先頭の住所を除く。
 * 住所だけなら空。空白は 1 つの半角空白にそろえる。
 */
export function shopNameFromLabel(value: string): string {
  const withoutCountry = value.trim().replace(/^日本[、,]\s*/u, '')
  const beforeComma = withoutCountry.split(',')[0] ?? ''
  const collapsed = beforeComma.replace(/\s+/gu, ' ').trim()
  return stripLeadingJapaneseAddress(collapsed).trim()
}
