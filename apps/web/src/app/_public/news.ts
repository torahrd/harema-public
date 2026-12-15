/**
 * 更新情報(LP の最新 3 件と /news の一覧)の 1 件のデータ。件の文はここの 1 か所だけ(LP と /news はここから読む)。
 * 運用: 使う人に見える変更を公開したら、`NEWS` の先頭に 1 件足す(docs/release-runbook.md R7「更新情報」)。
 * 置き方の約束: 相対 import・`@/`・`server-only` を持たない(node の検査から直接読む)。
 */
/** 対象の札。Android = Android の Chrome で使う web 版 */
export type NewsTarget = 'Web' | 'iPhone' | 'Android'

export type NewsItem = {
  /** JST の公開日 `YYYY.MM.DD` */
  date: string
  /** 札。web の変更は ['Web', 'Android']、iPhone のアプリの変更は ['iPhone']、Android の Chrome だけの変更は ['Android'](所有者 2026-11-12)。web の公開(サーバ)だけで今の iPhone のアプリに効く変更は、['iPhone'] の別の件(題は「不具合の修正」、最後の文に「アプリを更新しなくても反映されます」)にする(所有者 2026-12-15 20:58) */
  targets: readonly NewsTarget[]
  /** 太字の 1 行(機能の名前) */
  title: string
  /** 説明の文(1 文ずつ)。2 文以上は箇条書きで出る(所有者 2026-11-12「複数内容なら箇条書きにすべき」)。同じ日・同じ対象の組の変更は 1 件にまとめる(所有者 2026-11-12)。ただし iPhone は、版の件(「バージョン …」)とアプリの更新が不要な件を分ける(所有者 2026-12-15 20:58)。「/」は折ってよい位置の印(画面には出ない)。行を折るための「、」は入れない(所有者 2026-11-12「句読点がおかしい」) */
  texts: readonly string[]
  /** 英語の更新情報(/en と /en/news)。題と文の数は日本語と同じ。日本語と同じ事実だけを書き、新機能と不具合の修正を書き分ける。英語の文には「/」の印を入れない(英語は語の間で折れる)。 */
  en: { title: string; texts: readonly string[] }
  /**
   * 適用の日時から差し替える文(任意)。`at`(UTC の ISO 文字列)以後は、`texts`・`en.texts` の代わりにこの文を出す
   * (掲示の件を、適用の後に「本文に反映しています」へ直す。0 時ちょうどに、デプロイなしで切り替わる)。
   * `at` はその改定の適用の日時(`LEGAL_REVISIONS` の行・DB の行と同じ瞬間。照合は legal-switch.test.mjs)。文の数は元と同じ。
   * 置き方の約束(相対 import を持たない)のため、`at` は値で書く。
   */
  after?: { at: string; texts: readonly string[]; en: { texts: readonly string[] } }
  /**
   * この件の文を、改定のお知らせ(地図・同意の取り直し)の枠に出す改定の適用の日(`YYYY.MM.DD`。DB の `notice_effective_on` と同じ。
   * 照合は legal-switch.test.mjs)。お知らせは適用の後にしか出ないので、枠には適用の後の文を出す(`after` を持つ件は `after` の文・
   * 持たない件(`after` を文に畳んだ件)はそのままの文)。同じ値を持つ件は 1 つだけ。
   */
  notice?: string
  /**
   * この日時(UTC の ISO 文字列)より前は、件を LP と /news に出さない(任意)。機能の門が開く日時と同じ瞬間に、
   * デプロイなしで件が出る(先に公開しておく web の公開で、0 時の前に件が見えないようにする)。
   */
  from?: string
}

/** 新しい順。 */
export const NEWS: readonly NewsItem[] = [
  // App Store の「このバージョンの最新情報」(2.2.0・所有者 2026-12-15 17:57 JST の決定カード「この 7 行で出す」・harema#389 のコメント 7729319053)の
  // 日本語の 7 行と同じ文。英語は同じ 7 行の英語。8 行目は、ビルド 13 で出し直した時に足した行(harema#411・所有者 2026-12-15 20:57 JST の出し直しの決定)。
  // 2.2.0(13)は 2026-12-16 07:55 JST までに審査を通り配信された(所有者 2026-12-16 07:55 JST「ios審査完了」)ので、「審査中」の件を「公開」の件に書き換えた(runbook R7「更新情報」)。
  { date: '2026.12.16', targets: ['iPhone'], title: 'バージョン 2.2.0 を公開', texts: [
    '保存した店から/一時リストを作成し、/リンクで他の人と/共有できるようにしました。',
    'リンクを開いた人は、/ログインせずに/リストの店を見て、/ニックネームで/投票できるようにしました。',
    '地図の配色と/「行きたい」のピンの色を変更しました。',
    '地図を読み込めない時や/オフラインの時に、/お知らせを表示するようにしました。',
    'ログアウトや退会の後に、/完了のお知らせを/表示するようにしました。',
    '保存してから/日がたった店のピンが、/地図に表示されないことがある/不具合を修正しました。',
    '保存した店の一覧で、/お知らせの文字が/表示されないことがある/不具合を修正しました。',
    'Google マップから/店を共有した際に、/店名の前に住所が入り、/店が見つからないことがある/不具合を修正しました。',
  ],
    en: { title: 'Version 2.2.0 released', texts: [
      'You can now create a temporary list from your saved places and share it with others by link.',
      'People who open the link can see the places in the list and vote with a nickname, without logging in.',
      'Changed the colors of the map and the “Want to go” pins.',
      'A notice is now shown when the map can’t be loaded or when you are offline.',
      'A notice is now shown after you log out or delete your account.',
      'Fixed an issue where pins for places saved a while ago sometimes did not appear on the map.',
      'Fixed an issue where notices in the saved places list sometimes appeared without text.',
      'Fixed a bug where sharing a place from Google Maps sometimes put its address before the place name, so the place could not be found.',
    ] } },
  // web の公開(サーバ)で、アプリを更新しなくても今の iPhone のアプリに効く直し(harema#411)。審査を待つ版の件と書き分ける
  // (所有者 2026-12-15 20:58 JST「審査しなくても入るものとそうじゃないものを含め正しく書き分けるなりするべきだ」)。
  // 共有の直しのうちサーバで効く道(短い URL)は、今のアプリで届く形を実物で確かめていないので、この件に書かず、2.2.0 の 8 行目にだけ書く。
  { date: '2026.12.15', targets: ['iPhone'], title: '不具合の修正', texts: [
    '地図の検索で、/表示範囲の付近に/該当する店が無い場合に、/離れた地域の店が/候補に表示されない/不具合を修正しました。',
    'この修正は、/アプリを更新しなくても/反映されます。',
  ],
    en: { title: 'Bug fix', texts: [
      'Fixed a bug where places in other areas did not appear in search suggestions when no matching place was near the area shown on the map.',
      'This fix takes effect without updating the app.',
    ] } },
  // 共有の直し(web の /share)は、Android の Chrome の共有で「住所 店名」が届いた記録が無いので、この件に書かない(harema#411)。
  { date: '2026.12.15', targets: ['Web', 'Android'], title: '機能の追加・改善と不具合の修正', texts: [
    '保存した店から/一時リストを作成し、/リンクで他の人と/共有できるようにしました。',
    'リンクを開いた人は、/ログインせずに/リストの店を見て、/ニックネームで/投票できるようにしました。',
    '地図の配色と/「行きたい」のピンの色を変更しました。',
    '地図に地名や駅名などの文字が/表示されない不具合を修正しました。',
    '一時リストで、/作成者が店を入れ替える前から/開いていた画面で/投票や投票先の変更をすると、/別の店に票が入る/不具合を修正しました。',
    '英語の画面で、/一時リストの票や店の数、/作成からの日数が/ 1 の時に、/複数形で表示される/不具合を修正しました。',
    '地図の検索で、/表示範囲の付近に/該当する店が無い場合に、/離れた地域の店が/候補に表示されない/不具合を修正しました。',
  ],
    // 英語の題は幅 402 で 1 行に収まる長さにする(題は折らずに切れる。前の 'New features, improvements and bug fixes' は 398px で枠の 333px を超えて切れていた)。
    en: { title: 'Features, improvements and fixes', texts: [
      'You can now create a temporary list from your saved places and share it with others by link.',
      'People who open the link can see the places in the list and vote with a nickname, without logging in.',
      'Changed the colors of the map and the “Want to go” pins.',
      'Fixed a bug where text such as place names and station names was not shown on the map.',
      'Fixed a bug where a vote or vote change made on a temporary list page opened before the creator replaced places could be counted for a different place.',
      'Fixed a bug where English text for temporary lists used plural words such as “votes”, “places” and “days” for a count of one.',
      'Fixed a bug where places in other areas did not appear in search suggestions when no matching place was near the area shown on the map.',
    ] } },
  { date: '2026.12.15', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーなどの改定', texts: [
    '2026.12.15 に/利用規約と/プライバシーポリシーを/改定しました。',
    '保存した店から/一時リストを作成し、/リンクで他の人と共有して/投票を受けられるようにするため、/保存する情報に/一時リストと投票の記録を/追加しました。',
    '利用規約や/プライバシーポリシーの変更により、/利用者の権利義務や/情報の取り扱いが変わる場合は、/その利用者の同意を得た時から/適用するように改めました。',
    '改定の内容は、/利用規約とプライバシーポリシーの/各ページの冒頭に/掲載しています。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Terms of Use and the Privacy Policy were revised on 2026.12.15.',
      'To let you create a temporary list from your saved places, share it with others by link, and receive votes, we added temporary lists and vote records to the information we store.',
      'When a change to the Terms of Use or the Privacy Policy alters users’ rights and obligations or the handling of their information, it now applies from the time the user consents.',
      'The details of the revisions are posted at the top of the Terms of Use and Privacy Policy pages.',
    ] },
    // 改定のお知らせ(地図)の枠に出す件。値は 5 回目の改定の適用の日(DB の notice_effective_on)。after は持たない(適用の後の文と同じ文を最初から出す)。
    notice: '2026.12.15',
    // 適用の日時(2026-12-15 13:00 JST)より前は出さない(DB の行・LEGAL_REVISIONS の最新の行と同じ瞬間)。
    from: '2026-12-15T04:00:00Z' },
  { date: '2026.12.10', targets: ['Web', 'Android'], title: '機能の改善', texts: [
    'セキュリティを強化しました。',
    'ログインが切れたときに、/ログイン画面で/お知らせを表示するようにしました。',
  ],
    en: { title: 'Improvements', texts: [
      'Strengthened security.',
      'A notice is now shown on the login screen when your login has expired.',
    ] } },
  // リストの門が開く 2026-11-29 0 時(JST)から出す(DB の agreement_state の lists_open と同じ瞬間)。
  { date: '2026.11.29', targets: ['Web', 'Android'], title: '機能の追加', from: '2026-11-28T15:00:00Z', texts: [
    '保存した店を/リストに分けられるようにしました。',
    'リストは 3 個まで、/名前は 15 文字までです。',
    '地図と保存した店の一覧で、/リストを選んで/絞り込めるようにしました。',
    '一覧で複数の店を選び、/まとめてリストに入れる・外す・/状態を変える・削除が/できるようにしました。',
  ],
    en: { title: 'New features', texts: [
      'You can now sort saved places into lists.',
      'You can have up to 3 lists, with names up to 15 characters.',
      'On the map and in the saved list, you can now choose a list to filter places.',
      'In the saved list, you can now select several places and add them to or remove them from a list, change their status or delete them at once.',
    ] } },
  // App Store の「このバージョンの最新情報」(2.1.0・所有者が 2026-11-28 01:49 JST に提出)の日本語の 3 行と同じ文。英語は同じ 3 行の英語。
  { date: '2026.11.29', targets: ['iPhone'], title: 'バージョン 2.1.0 を公開', texts: [
    '保存した店を、/リストに分けられるようにしました。',
    '地図と保存した店の一覧を、/リストで絞れるようにしました。',
    '保存した店の一覧で/複数の店を選び、/まとめてリストに入れたり、/状態を変えたり、/削除したりできるようにしました。',
  ],
    en: { title: 'Version 2.1.0 released', texts: [
      'You can now sort your saved places into lists.',
      'You can now filter the map and your saved places by list.',
      'In your saved places, you can now select multiple places and add them to a list, change their status, or delete them all at once.',
    ] } },
  { date: '2026.11.25', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーなどの改定', texts: [
    '2026.11.29/ 午前 0 時(日本標準時)から/プライバシーポリシーを改定します。',
    '保存した店をリストに/分けられるようにするため、/リストと、リストに入れた店を/保存する情報に追加します。',
    '改定後の内容は/プライバシーポリシーの/本文に反映しています。',
    '問い合わせの窓口を/X のダイレクトメッセージから/メールに変えました。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Privacy Policy will be revised from 0:00 a.m. on 2026.11.29 (Japan Standard Time).',
      'To let you sort saved places into lists, we are adding lists and the places in them to the information we store.',
      'The revised content is reflected in the body of the Privacy Policy.',
      'We changed the contact point for inquiries from X direct messages to email.',
    ] },
    // 改定のお知らせ(地図)の枠に出す件。値は 4 回目の改定の適用の日(DB の notice_effective_on)。適用の後の文だけを持つ(適用の日時は過ぎ、掲示の文は役目を終えた)。
    notice: '2026.11.29' },
  { date: '2026.11.25', targets: ['iPhone'], title: 'バージョン 2.0.0 を公開', texts: [
    'iPhone の言語を英語にすると/アプリも英語で表示するようにしました。',
    'メニューに/言語の行を追加し/ iPhone の設定を開けるようにしました。',
    '利用規約やプライバシーポリシーを/改定したときに/お知らせを表示して/同意をお願いするようにしました。',
  ],
    en: { title: 'Version 2.0.0 released', texts: [
      'When your iPhone is set to English, the app is now shown in English.',
      'The menu now has a language row that lets you open your iPhone’s Settings.',
      'When the Terms of Use or the Privacy Policy is revised, the app now shows a notice and asks for your consent.',
    ] } },
  { date: '2026.11.22', targets: ['Web', 'Android'], title: '機能の追加', texts: [
    'アプリの表示を/英語に切り替えられるようにしました。',
    'トップページ・更新情報・利用規約・/プライバシーポリシーに/英語のページを追加しました。',
    '利用規約やプライバシーポリシーを/改定したときに、/改定のお知らせを表示して/同意をお願いするようにしました。',
  ],
    en: { title: 'New features', texts: [
      'You can now switch the app display to English.',
      'Added English pages for the top page, Updates, the Terms of Use and the Privacy Policy.',
      'When the Terms of Use or the Privacy Policy is revised, we now show a notice of the revision and ask for your agreement.',
    ] } },
  { date: '2026.11.22', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーの改定', texts: [
    '同意の記録と/言語の Cookie の説明を、/実際の取り扱いに合わせて/改めました。',
  ],
    en: { title: 'Privacy Policy update', texts: [
      'We revised the explanations of the record of agreement and the language cookie to match how they are actually handled.',
    ] } },
  { date: '2026.11.16', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーの改定', texts: [
    '2026.11.20 午前 0 時(日本標準時)から/プライバシーポリシーを改定します。',
    '表示する言語を選べるようにするため、/選んだ言語を保存する Cookie の説明を/追加します。',
    '同意を記録する項目に/利用規約の最終改定日を/追加します。',
    '改定後の内容は/プライバシーポリシーの/本文に反映しています。',
  ],
    en: { title: 'Privacy Policy update', texts: [
      'The Privacy Policy will be revised from 0:00 a.m. on 2026.11.20 (Japan Standard Time).',
      'To let you choose the language displayed, we are adding an explanation of the cookie that stores the language you choose.',
      'We are adding the last revised date of the Terms of Use to the items in the record of agreement.',
      'The revised content is reflected in the body of the Privacy Policy.',
    ] } },
  { date: '2026.11.14', targets: ['Web', 'Android'], title: '不具合の修正', texts: ['パソコンなどの広い画面で/更新情報の日付が/崩れる不具合を修正しました。'],
    en: { title: 'Bug fix', texts: ['Fixed a bug where the dates in Updates were misaligned on wide screens such as computers.'] } },
  { date: '2026.11.13', targets: ['iPhone'], title: 'バージョン 1.0.1 を公開', texts: [
    'Google マップと/一部のウェブサイトからの共有に/お店の名前の自動入力を追加しました。',
    '地図のピンから開いた画面に/営業時間などの表示を追加しました。',
    '出典の欄を押して/元のページを開く機能を追加しました。',
    'ログインが切れた場合に/画面を開けない不具合を修正しました。',
  ],
    en: { title: 'Version 1.0.1 released', texts: [
      'Added automatic entry of the place name when sharing from Google Maps and some websites.',
      'Added opening hours and other details to the screen opened from a map pin.',
      'Added the ability to tap the source field to open the original page.',
      'Fixed a bug where a screen could not be opened when your login had expired.',
    ] } },
  { date: '2026.11.12', targets: ['Web', 'Android'], title: '不具合の修正', texts: ['ページのタイトルを取得できない出典が/リンクにならない不具合を修正しました。'],
    en: { title: 'Bug fix', texts: ['Fixed a bug where a source whose page title could not be retrieved did not become a link.'] } },
  { date: '2026.11.11', targets: ['Web', 'Android'], title: '機能の追加', texts: [
    '地図のピンから開いた画面に/営業時間などの表示を追加しました。',
    '出典の欄を押して/元のページを開く機能を追加しました。',
    'トップページに/更新情報の欄を追加しました。',
  ],
    en: { title: 'New features', texts: [
      'Added opening hours and other details to the screen opened from a map pin.',
      'Added the ability to tap the source field to open the original page.',
      'Added an Updates section to the top page.',
    ] } },
  { date: '2026.11.11', targets: ['Android'], title: 'Android 向けの機能の追加', texts: [
    'ほかのアプリの共有から/お店を保存する機能を追加しました。',
    'Chrome の「ホーム画面に追加」から/アプリと同様に開く機能を追加しました。',
  ],
    en: { title: 'New features for Android', texts: [
      'Added the ability to save a place from the share menu of other apps.',
      'Added the ability to open hareMa like an app from Chrome’s “Add to Home screen”.',
    ] } },
  { date: '2026.11.07', targets: ['iPhone'], title: 'iPhone のアプリを公開', texts: ['App Store で/ iPhone のアプリを公開しました。'],
    en: { title: 'iPhone app released', texts: ['The iPhone app is now available on the App Store.'] } },
  { date: '2026.11.07', targets: ['Web', 'Android'], title: 'App Store へのリンク', texts: ['トップページに/ App Store へのリンクを追加しました。'],
    en: { title: 'Link to the App Store', texts: ['Added a link to the App Store on the top page.'] } },
  { date: '2026.11.05', targets: ['Web', 'Android'], title: '機能の追加と不具合の修正', texts: [
    '地図のピンを押して/編集の画面を開く機能を追加しました。',
    '地図の検索に/飲食店以外を含める機能を追加しました。',
    'メニューに/利用規約などのリンクを追加しました。',
    '地図を読み込めない場合に/エラーになる不具合を修正しました。',
    'ログイン済みでも/ログインを求める不具合を修正しました。',
  ],
    en: { title: 'New features and bug fixes', texts: [
      'Added the ability to tap a map pin to open the edit screen.',
      'Added the option to include places other than restaurants in map search.',
      'Added links such as the Terms of Use to the menu.',
      'Fixed a bug that caused an error when the map could not be loaded.',
      'Fixed a bug that asked you to log in even when you were already logged in.',
    ] } },
  { date: '2026.11.04', targets: ['Web', 'Android'], title: 'ブラウザ版を公開', texts: [
    'harema.app で/ブラウザ版を公開しました。',
    'ログインの画面で/同意のチェックを 1 つにまとめました。',
  ],
    en: { title: 'Web version released', texts: [
      'The web version is now available at harema.app.',
      'Combined the consent checkboxes on the login screen into one.',
    ] } },
]

/**
 * 件の題と文を言語で選ぶ(日本語は件の `title`・`texts`、英語は `en`)。`after` を持つ件は、`now`(`Date.now()` の値)が `after.at` 以後なら
 * `after` の文を出す(`>=`。適用の瞬間から)。呼ぶ側は `await connection()` の後に `Date.now()` を渡す(静的な頁では固まる)。
 */
export function newsText(item: NewsItem, locale: 'ja' | 'en', now: number): { title: string; texts: readonly string[] } {
  const switched = item.after !== undefined && now >= Date.parse(item.after.at)
  if (locale === 'en') return { title: item.en.title, texts: switched && item.after ? item.after.en.texts : item.en.texts }
  return { title: item.title, texts: switched && item.after ? item.after.texts : item.texts }
}

/** `now`(`Date.now()` の値)の時点で出す件(`from` が先の件を除く。`>=`。呼ぶ側は `await connection()` の後に渡す)。 */
export function visibleNews(now: number): readonly NewsItem[] {
  return NEWS.filter((item) => item.from === undefined || now >= Date.parse(item.from))
}

/** 改定のお知らせの枠に出す件(`notice` が適用の日と同じ件)。無ければ null(枠を出さない)。 */
export function noticeNewsItem(effectiveOn: string): NewsItem | null {
  return NEWS.find((item) => item.notice === effectiveOn) ?? null
}

/** LP に出す件数(先頭から)。 */
export const LP_NEWS_COUNT = 3

/** 説明の文を、折ってよい位置の印「/」で句に切る(印は画面に出ない。句の中では折らない)。 */
export function newsPhrases(text: string): string[] {
  return text.split('/')
}

/** 印「/」を除いた、画面に出る文。 */
export function newsPlain(text: string): string {
  return text.replaceAll('/', '')
}

/** `YYYY.MM.DD` → `YYYY-MM-DD`(`<time dateTime>` 用)。 */
export function newsDateTime(date: string): string {
  return date.replaceAll('.', '-')
}
