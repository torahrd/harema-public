// 公開ページの日本語の文(正本)。印の意味は index.ts の RICH_MARKS。文言・折れ方は、LP は harema#459 のラフ、公開 3 頁は main と同じ(変えない)。
export const ja = {
  lang: 'ja',
  /** 頭と足の文言(LP と公開 3 頁で共通) */
  nav: {
    pageLabel: 'ページ',
    about: 'このアプリについて',
    login: 'ログイン',
    footerLabel: 'フッター',
    contactMail: 'お問い合わせ',
    terms: '利用規約',
    privacy: 'プライバシーポリシー',
    backToTop: 'トップへ戻る',
    /** 切り替えの 2 つ並びのまとまりの読み上げ名(辞書 web.common.language と同じ語) */
    language: '言語',
  },
  home: {
    // 検索結果とリンクのカードに出る題。所有者の決定 2026-12-24(harema#439)。
    title: 'hareMa｜散らばる店を、ひとつの地図に。',
    description: 'hareMa は、行きたいお店や、また行きたいお店を地図に保存しておけるアプリです。お店を検索して保存し、「行きたい」「また行きたい」「もういい」に分けて、地図や一覧で見返せます。自分用のお店リストを作りたい人のためのアプリです。',
    h1: ['行きたい飲食店を、', 'メモのように記録して、', '地図のように読むアプリ。'],
    lead: ['地図より|記録しやすく、', 'メモより|引き出しやすい。'],
    cta: 'はじめる',
    appStoreAlt: 'App Store からダウンロード',
    /** トップの絵(lp/hero-picture.tsx) */
    hero: {
      from: '投稿の共有から',
      here: '今いる所',
      walk: '徒歩{n}分',
      areas: { shibuya: '渋谷', daikanyama: '代官山', ebisu: '恵比寿', nakameguro: '中目黒' },
    },
    writeHeading: ['地図より、', '記録しやすい。'],
    writeBody: ['⟪店の|名前を|途中まで|入力すると、⟫⟪候補が|出ます。⟫', '⟪候補から|選ぶと、⟫⟪地図にも|載ります。⟫'],
    suggest: { label: '候補', genre: 'カフェ', areas: { shibuya: '渋谷', nishiogi: '西荻窪', kamakura: '鎌倉' } },
    keptHeading: 'Instagram で見る',
    keptBody: '⟪見つけた投稿への|リンクが、⟫⟪店の記録と|一緒に|残ります。⟫',
    readHeading: ['メモより、', '引き出しやすい。'],
    readBody: ['⟪記録した|店の|一覧が、⟫⟪そのまま|地図に|なります。⟫', '⟪出かけた|先で、⟫⟪近い|店から|並びます。⟫'],
    /** 画面の画像の代わりの文 */
    shots: {
      shop: '店の画面。名前・場所・メモと、「Instagram で見る」のリンクが並ぶ',
      list: '一覧の画面。書いた店の名前と場所が並ぶ',
      map: '地図の画面。書いた店のピンと、近い順の一覧が並ぶ',
    },
    free: '無料で使えます。',
    actNote: '⟦Apple または Google のアカウントで、⟧|⟦ブラウザからそのまま始められます。⟧',
    storeLink: 'App Store で見る ↗',
    beforeHeading: '始める前に',
    facts: {
      login: { name: 'ログイン', text: '⟦Apple/Google のアカウントで行います。⟧|⟦hareMa は⟧パスワードを持たず、|ユーザー名を除き、|メールアドレスや氏名も、|データベースに保存しません。' },
      data: { name: 'データ', text: '保存した店は、|ほかの利用者には公開されません。⟨ただし、|一時リストを作成すると、|選んだ店・|出典・|一時リストのメモ・|投票は、|リンクを開いた人に|見られます|⟦(状態と保存した店のメモは⟧|公開されません)。⟩⟨退会すると、|アカウントと保存した店を削除します。⟩' },
      operator: { name: '運営', text: 'hareMa 運営者。|⟪⟦お問い合わせは、⟧|⟦{mail}⟧|⟦で受け付けています。⟧⟫|⟪⟦最新情報は、⟧|⟦運営者の {x} で出します。⟧⟫', mailLabel: 'harema.app.support@gmail.com', xLabel: 'X(@htoranosuke)↗' },
      app: {
        name: 'アプリ',
        text: '⟦iPhone のアプリなら、⟧|⟦ほかのアプリの共有から、⟧|⟦切り替えずに保存できます。⟧',
        android: '⟦Android は、⟧|⟦Chrome でホーム画面に追加すると、⟧|⟦ほかのアプリの共有から保存できます。⟧',
      },
    },
    newsHeading: '更新情報',
    newsAll: '更新情報をすべて見る',
    credit: '⟦Apple、Apple のロゴ、⟧|⟦App Store、iPhone は、⟧|⟦Apple Inc. の商標です。⟧',
  },
  news: {
    title: '更新情報 | hareMa',
    caption: 'UPDATES',
    heading: '更新情報',
  },
  terms: {
    title: '利用規約 | hareMa',
    caption: 'TERMS',
    revised: '最終改定日',
  },
  privacy: {
    title: 'プライバシーポリシー | hareMa',
    caption: 'PRIVACY',
    revised: '最終改定日',
  },
  // release と年度は tools/shop-data/data の manifest.json と同じ(tools/shop-data/load.test.mjs が照らす)。
  licenses: {
    title: 'データの出典とライセンス | hareMa',
    caption: 'LICENSES',
    heading: 'データの出典とライセンス',
    lead: 'hareMa は、店を探すときの候補と、店の名前・ジャンル・場所に、次の公開データを使っています。',
    places: {
      heading: '店のデータ',
      source: '店の名前・ジャンル・位置は、Overture Maps Foundation(https://overturemaps.org/)の Places のデータ(2026-12-16.0)をもとに作成しています。',
      providersLead: '元のデータの提供者とライセンスは、次のとおりです。',
      providers: [
        'Overture Maps Foundation、Meta、Microsoft、Uberall、PinMeTo: CDLA-Permissive-2.0(https://cdla.dev/permissive-2-0/)',
        'Foursquare: Apache License 2.0(https://www.apache.org/licenses/LICENSE-2.0)',
        'AllThePlaces: CC0 1.0(https://creativecommons.org/publicdomain/zero/1.0/legalcode)',
      ],
      changes: 'hareMa では、/日本の飲食店を取り出し、/営業を終えたと分かる店と/重複を除いています。/店の名前の表記を整え、/ジャンルと場所の名前を/付け直しています。',
    },
    notice: {
      heading: 'Foursquare の告知文',
      lead: 'Foursquare のデータに付いている告知文(NOTICE.txt)の全文です。',
    },
    stations: {
      heading: '駅の名前',
      source: '出典：国土交通省国土数値情報ダウンロードサイト(https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html)',
      note: '場所の名前は、「国土数値情報(鉄道データ)」(国土交通省・2025 年度)をもとに、hareMa の運営者が加工して作成しています。元のデータのライセンスは CC BY 4.0(https://creativecommons.org/licenses/by/4.0/legalcode)です。',
    },
    towns: {
      heading: '市区町村と町の名前',
      source: '出典：大字・町丁目位置参照情報 国土交通省(https://nlftp.mlit.go.jp/isj/)',
      note: '市区町村と町の名前は、「大字・町丁目位置参照情報」(国土交通省・2025 年・19.0b)をもとに、hareMa の運営者が加工して作成しています。',
    },
  },
}

/** LP の見本の店の名前(架空)。画面の画像と同じ店なので、英語の頁でも日本語のまま出す(`lang="ja"` を付ける)。typed は、書きかけの字。 */
export const SAMPLE_SHOPS = {
  typed: '喫茶',
  hazure: '喫茶 葉ずれ',
  mizunowa: '喫茶 水の環',
  yoihama: '喫茶 よい浜',
  tsuki: 'ビストロ 月の裏',
  yonaga: '夜長',
  mado: '窓あかり',
} as const
