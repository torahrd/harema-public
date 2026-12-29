// 公開ページの日本語の文(正本)。印の意味は index.ts の RICH_MARKS。文言・折れ方は main の LP・公開 3 頁と同じ(変えない)。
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
    h1: '散らばる店を、|ひとつの地図に。',
    lead: [
      '⟦「行きたい」⟧|⟦「また行きたい」⟧',
      'あなたが|訪れるべき|お店だけを|表示する',
      'あなた専用の|地図が|作れる|アプリです。',
    ],
    cta: 'はじめる',
    actNote: '⟦Apple または Google のアカウントで、⟧|⟦ブラウザのまま始められます。⟧',
    actFree: '無料で使えます。',
    appStoreAlt: 'App Store からダウンロード',
    shotMapAlt: 'hareMa の地図の画面。検索欄、保存した店のピン(行きたい 16・また行きたい 8)が地図に並ぶ。',
    shotNearbyAlt: 'hareMa の地図の画面。現在地のドットと、近くに保存した店のピン(行きたい 16・また行きたい 8)が並ぶ。',
    useHeading: '使い方は、3 つだけ。',
    steps: [
      { no: '01', name: '保存する', text: '気になった店を、|その場で保存。' },
      { no: '02', name: '地図で見る', text: '今いる場所の近くの|⟦行きたい店が、⟧|⟦ピンで分かる。⟧' },
      { no: '03', name: '評価する', text: '行ったら、|⟨「また行きたい」か|⟦「もういい」を付ける。⟧⟩⟨「もういい」は地図から消える。⟩' },
    ],
    diffHeading: 'もう、スクショやメモを|⟮探し回らなくていい。⟯',
    diffBody: [
      '⟦SNS で⟧保存したお店は、|地図に出ません。|地図アプリに保存し直しても、|見つけたリンクや理由は残りません。',
      '出先や ⟦2 軒目を⟧探すときは、|二つのアプリを行き来して探し直します。',
      '行ったあとも、|お店は残ったままです。|もう行かないお店を一覧から外すには、|二つとも消し直す手間がかかります。',
      '⟦hareMa では、⟧お店を保存するときに、|見つけたリンクと理由のメモも残せます。|⟦「行きたい」と⟧⟦「また行きたい」の⟧⟦お店は、⟧|地図に出るので、|近くのお店が分かります。',
      '行ったら⟦「もういい」に⟧分けるだけで、|そのお店は地図からすぐに消えます。|ほかの人の点数やおすすめは出しません。|地図に残るのは、|行くべきお店だけです。',
    ],
    beforeHeading: '始める前に',
    facts: {
      login: { name: 'ログイン', text: '⟦Apple/Google のアカウントで行います。⟧|⟦hareMa は⟧パスワードを持たず、|ユーザー名を除き、|メールアドレスや氏名も、|データベースに保存しません。' },
      data: { name: 'データ', text: '保存した店は、|ほかの利用者には公開されません。⟨ただし、|一時リストを作成すると、|選んだ店・|出典・|一時リストのメモ・|投票は、|リンクを開いた人に|見られます|⟦(状態と保存した店のメモは⟧|公開されません)。⟩⟨退会すると、|アカウントと保存した店を削除します。⟩' },
      operator: { name: '運営', text: 'hareMa 運営者。|⟪⟦お問い合わせは、⟧|⟦{mail}⟧|⟦で受け付けています。⟧⟫|⟪⟦最新情報は、⟧|⟦運営者の {x} で出します。⟧⟫', mailLabel: 'harema.app.support@gmail.com', xLabel: 'X(@htoranosuke)↗' },
      app: {
        name: 'アプリ',
        text: '⟦iPhone のアプリなら、⟧|⟦ほかのアプリの共有から、⟧|⟦切り替えずに保存できます。⟧',
        storeLink: 'App Store で見る ↗',
        qrNote: '⟦iPhone のカメラで読み取ると、⟧|⟦App Store が開きます。⟧',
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
