/**
 * 更新情報(LP の最新 3 件と /news の一覧)の 1 件のデータ。件の文はここの 1 か所だけ(LP と /news はここから読む)。
 * 運用: 使う人に見える変更を公開したら、`NEWS` の先頭に 1 件足す(docs/release-runbook.md R7「更新情報」)。
 * 置き方の約束: 相対 import・`@/`・`server-only` を持たない(node の検査から直接読む)。
 */
/** 対象の札。Android = Android の Chrome で使う web 版 */
export type NewsTarget = 'Web' | 'iPhone' | 'Android'

/** 改定の行(文書と番号)。`NoticeRevision`(shared)と同じ形。置き方の約束(相対 import を持たない)のため、ここに書く。 */
export type NoticeRevisionKey = { readonly doc: 'terms' | 'privacy'; readonly version: number }

export type NewsItem = {
  /** JST の公開日 `YYYY.MM.DD` */
  date: string
  /** 札。web の変更は ['Web', 'Android']、iPhone のアプリの変更は ['iPhone']、Android の Chrome だけの変更は ['Android'](所有者 2026-11-12)。web の公開(サーバ)だけで今の iPhone のアプリに効く変更は、['iPhone'] の別の件(題は「不具合の修正」、最後の文に「アプリを更新しなくても反映されます」)にする(所有者 2026-12-15 20:58) */
  targets: readonly NewsTarget[]
  /** 太字の 1 行(機能の名前) */
  title: string
  /** 説明の文(1 つの項目に 1 文。続けて読む補いの文があれば 2 文まで)。2 文以上は箇条書きで出る(所有者 2026-11-12「複数内容なら箇条書きにすべき」)。同じ日・同じ対象の組の変更は 1 件にまとめる(所有者 2026-11-12)。ただし iPhone は、版の件(「バージョン …」)とアプリの更新が不要な件を分ける(所有者 2026-12-15 20:58)。「/」は折ってよい位置の印(画面には出ない)。行を折るための「、」は入れない(所有者 2026-11-12「句読点がおかしい」) */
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
   * この件の文を、改定のお知らせ(地図・同意の取り直し)の枠に出す改定の行(文書と番号。DB の `agreement_state()` の `notice_doc`・`notice_version` と同じ。
   * 照合は legal-switch.test.mjs と `LEGAL_REVISIONS`)。1 つの件が複数の行(規約と、ポリシーの同じ日の改定)を知らせてよい。
   * 日付でなく改定の行で引くのは、iPhone を組む時に適用の日が決まっていなくても枠の件を引けるため(`noticeNewsItem`)。
   * お知らせは適用の後にしか出ないので、枠には適用の後の文を出す(`after` を持つ件は `after` の文・持たない件(`after` を文に畳んだ件)はそのままの文)。
   * 同じ行を持つ件は 1 つだけ。
   */
  notice?: readonly NoticeRevisionKey[]
  /**
   * この日時(UTC の ISO 文字列)より前は、件を LP と /news に出さない(任意)。機能の門が開く日時と同じ瞬間に、
   * デプロイなしで件が出る(先に公開しておく web の公開で、0 時の前に件が見えないようにする)。
   */
  from?: string
}

/** 新しい順。 */
export const NEWS: readonly NewsItem[] = [
  // 一時リストの作り直し(harema#509)の Web と Android の件。機能の門は改定の適用の日時と同じ瞬間に開くので、それより前は出さない。
  { date: '2026.12.31', targets: ['Web', 'Android'], title: '一時リストの画面と使い方の変更', texts: [
    '一覧で/店を長押しすると、/一時リストに/入れる店を/選択できます。',
    '店を選び、/名前を入力して/「送る」を押すと、/一時リストが/作成され、/リンクを/送れます。',
    'リンクを開いた人の/画面に、/店の名前・ジャンル・場所が/表示されます。',
    '候補にない店も、/入力した名前のまま/一時リストに/入れられます。',
    '投票は、/店を選んでから/ニックネームを/入力する順に/変わりました。',
    '「まとめて保存する」を/押すと、/保存する前に/確認の画面が/表示されます。',
  ],
    en: { title: 'New screens and steps for temporary lists', texts: [
      'Press and hold a place in the list to select the places for a temporary list.',
      'Select places, enter a name, and tap “Send” to create the temporary list and send its link.',
      'People who open the link now see the names, genres, and areas of the places.',
      'You can also add a place that isn’t in the suggestions, using the name you typed.',
      'To vote, you now choose a place first and then enter a nickname.',
      '“Save all” now shows a confirmation screen before saving.',
    ] },
    from: '2026-12-30T15:00:00Z' },
  // 規約 5・ポリシー 9 の改定の件(harema#509)。改定のお知らせの枠は notice の行で引く(日付で引かない)。
  // 日付と from は、LEGAL_REVISIONS・改定の行の migration・docs の最終改定日と同じ適用の日時(2026-12-31 00:00 JST)。公開の日が変われば一緒に直す。
  // 題と文に適用の日を書かない(お知らせの枠は日付を出さないため)。after は持たない(適用の後の文を最初から出す。事前の掲示をしない改定)。
  { date: '2026.12.31', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーなどの改定', texts: [
    '利用規約と/プライバシーポリシーを/改定しました。',
    '一時リストの/リンクを開いた人に/表示する内容に、/店の名前・ジャンル・場所を/加えました。',
    '改定後の内容は、/ご同意いただいた時から/適用します。',
    '改定の前に/作成した一時リストにも、/ご同意いただいた時から/適用します。',
    '改定の内容は、/利用規約とプライバシーポリシーの/各ページの冒頭に/掲載しています。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Terms of Use and the Privacy Policy were revised.',
      'The names, genres, and areas of places have been added to what is shown to people who open a temporary list’s link.',
      'The revised terms apply from the time you consent.',
      'They also apply to temporary lists created before the revision, from the time you consent.',
      'The details of the revisions are posted at the top of the Terms of Use and Privacy Policy pages.',
    ] },
    notice: [{ doc: 'terms', version: 5 }, { doc: 'privacy', version: 9 }],
    // 適用の日時より前は出さない(DB の行・LEGAL_REVISIONS の最新の行と同じ瞬間)。
    from: '2026-12-30T15:00:00Z' },
  // ログインとエラーの画面(harema#513)・更新情報や規約のページ(harema#490)の見た目と、同意のチェックの直し(harema#487)の Web と Android の件。
  { date: '2026.12.30', targets: ['Web', 'Android'], title: 'デザインの変更と不具合の修正', texts: [
    'ログイン・登録の画面と、/更新情報・/利用規約・/プライバシーポリシーなどの/ページのデザインを/新しくしました。',
    'ログイン・登録の画面などで、/同意のチェックが/付いているように/見えても、/ボタンが/押せないことがある/不具合を/修正しました。',
  ],
    en: { title: 'New design and a bug fix', texts: [
      'The login and sign-up screens, and pages such as the updates, the Terms of Use, and the Privacy Policy, have a new design.',
      'Fixed an issue on screens such as the login and sign-up screen where the buttons sometimes could not be pressed even though the consent checkboxes looked checked.',
    ] } },
  // メモ型のアプリ(harema#454)と、表示の設定の直し(harema#438・#447)と、トップページの見た目(harema#459)の Web と Android の件。同じ日と同じ札の件は 1 件にまとめる(所有者 2026-11-12)。
  { date: '2026.12.29', targets: ['Web', 'Android'], title: '画面構成の変更と機能の改善', texts: [
    'アプリを開くと、/保存した店の一覧が/最初に表示されます。',
    '店の名前を/入力すると/候補が表示され、/選ぶと保存できます。',
    '候補に無い店も、/入力した名前のまま/保存できます。',
    '一覧は、/新しい順・/古い順・/近い順・/場所ごと・/ジャンルごとに/並べ替えられます。/ジャンルを選んで/絞り込むことも/できます。',
    '店の名前・/ジャンル・/場所・/メモは、/店の画面で/その文字を押すと/編集できます。',
    '地図では、/歩いて 15 分以内の/店だけを/表示できます。',
    '店の画面の/「シェア」から、/店の名前と/ Google マップの/リンクを/送れます。',
    'これまでに/保存した店にも、/公開されている/店のデータから、/名前・ジャンル・場所を/順に付けます。/見つからない店は、/これまでどおり/ Google の店名を/表示します。',
    'パソコンなどの/広い画面では、/一覧・店の画面・地図が/横に並びます。',
    '「設定」で、/外観を/「端末と同じ」/「明るい」/「暗い」から/選べます。',
    '「表示の設定」の/「既定の色に戻す」で、/「行きたい」と/「また行きたい」のうち、/選んでいる方の/ピンの色だけが/戻るようにしました。',
    'パソコンなどの/広い画面で、/「表示の設定」と/「ユーザー名変更」の画面が/横に広がりすぎないように/しました。',
    '暗い外観のとき、/「表示の設定」などの/切り替えで、/選んでいる項目を/見分けやすくしました。',
    'トップページのデザインを/新しくしました。',
  ],
    en: { title: 'New layout and improvements', texts: [
      'The app now opens to the list of places you saved.',
      'Type a place name to see suggestions, then choose one to save it.',
      'You can also save a place that isn’t in the suggestions, using the name you typed.',
      'Sort the list by newest, oldest, distance, area, or genre. You can also filter by genre.',
      'On a place’s screen, tap its name, genre, area, or notes to edit them.',
      'On the map, you can show only places within a 15-minute walk.',
      'From “Share” on a place’s screen, you can send the place’s name and its Google Maps link.',
      'Places you saved earlier also get a name, genre, and area, added gradually from published place data. If a place isn’t found, its name from Google is shown as before.',
      'On wide screens such as computers, the list, the place, and the map appear side by side.',
      'In “Settings”, choose the appearance: “Same as device”, “Light”, or “Dark”.',
      '“Reset to default colors” in “Display settings” now resets only the pin color you have selected, “Want to go” or “Would go back”.',
      'On wide screens such as computers, the “Display settings” and “Change username” screens no longer stretch too wide.',
      'In dark appearance, the selected option is now easier to see in switches such as those in “Display settings”.',
      'The home page has a new design.',
    ] } },
  // iPhone 3.0.0 の件(harema#454・#451)。文は、App Store の「このバージョンの最新情報」(3.0.0)と同じ。
  // 3.0.0(16)は 2026-12-29 23:29 JST に配信された(App Store の公開の情報。2026-12-30 09:00 JST に確かめた)ので、「審査中」の件を「公開」の件に書き換えた(runbook R7「更新情報」)。
  { date: '2026.12.29', targets: ['iPhone'], title: 'バージョン 3.0.0 を公開', texts: [
    '画面を/新しくしました。',
    'アプリを開くと、/保存した店の一覧が/最初に表示されます。',
    '店の名前を/入力すると/候補が表示され、/選ぶと保存できます。',
    '候補に無い店も、/入力した名前のまま/保存できます。',
    '一覧は、/新しい順・/古い順・/近い順・/場所ごと・/ジャンルごとに/並べ替えられます。/ジャンルを選んで/絞り込むことも/できます。',
    '店の名前・/ジャンル・/場所・/メモは、/店の画面で/その文字を押すと/編集できます。',
    '地図では、/歩いて 15 分以内の/店だけを/表示できます。',
    '店の画面の/「シェア」から、/店の名前と/ Google マップの/リンクを/送れます。',
    'これまでに/保存した店にも、/公開されている/店のデータから、/名前・ジャンル・場所を/順に付けます。/見つからない店は、/これまでどおり/ Google の店名を/表示します。',
    '法令が求める場合に、/年齢の区分を確認し、/13 歳未満の方の利用を/止めるようにしました。',
    '「設定」で、/外観を/「端末と同じ」/「明るい」/「暗い」から/選べます。',
    '「表示の設定」の/「既定の色に戻す」で、/「行きたい」と/「また行きたい」のうち、/選んでいる方の/ピンの色だけが/戻るようにしました。',
    '暗い外観のとき、/「表示の設定」などの/切り替えで、/選んでいる項目を/見分けやすくしました。',
  ],
    en: { title: 'Version 3.0.0 released', texts: [
      'The app has a new design.',
      'The app now opens to the list of places you saved.',
      'Type a place name to see suggestions, then choose one to save it.',
      'You can also save a place that isn’t in the suggestions, using the name you typed.',
      'Sort the list by newest, oldest, distance, area, or genre. You can also filter by genre.',
      'On a place’s screen, tap its name, genre, area, or notes to edit them.',
      'On the map, you can show only places within a 15-minute walk.',
      'From “Share” on a place’s screen, you can send the place’s name and its Google Maps link.',
      'Places you saved earlier also get a name, genre, and area, added gradually from published place data. If a place isn’t found, its name from Google is shown as before.',
      'Where required by law, the app now checks your age range and stops people under 13 from using it.',
      'In “Settings”, choose the appearance: “Same as device”, “Light”, or “Dark”.',
      '“Reset to default colors” in “Display settings” now resets only the pin color you have selected, “Want to go” or “Would go back”.',
      'In dark appearance, the selected option is now easier to see in switches such as those in “Display settings”.',
    ] } },
  // 規約 4・ポリシー 8 の改定の件(harema#451)。改定のお知らせの枠は notice の行で引く(日付で引かない)。
  // 文は所有者が承認した(2026-12-28・harema#451 のコメント 8138425865)。日付と from は公開の予定の日で、LEGAL_REVISIONS・migration 41 本目・docs の最終改定日と同じ適用の日時(2026-12-29 00:00 JST)。公開が日をまたぐ時は、41 本目を当てる前に一緒に直す。
  // 題と文に適用の日を書かない(お知らせの枠は日付を出さないため)。after は持たない(適用の後の文を最初から出す。事前の掲示をしない改定)。
  // 8 文目は、規約とポリシーの頁の冒頭のお知らせを次の改定(規約 5・ポリシー 9)で外したので、その改定の web の公開から「本文に反映しています」の形に畳んだ(2026.12.22 の件と同じ形)。
  // 4 文目(保存した店の名前など)は harema#454 の分で、所有者が 2026-12-29 09:45 JST に承認した(harema#454 のコメント 8169531652)。6・7 文目は、5 文目(同意の時から適用)の例外。ポリシーの冒頭のお知らせの「ただし」「また」の文と同じ事実。押した回数の件は harema#452。
  { date: '2026.12.29', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーなどの改定', texts: [
    '利用規約と/プライバシーポリシーを/改定しました。',
    '利用者の年齢の確認を求める/法令に対応するため、/その対象となる場合に/ iPhone のアプリで/年齢の区分を確認し、/13 歳未満の方の/アプリの利用を/止めることについて/定めました。',
    '公開ページの/ボタンやリンクを/押した回数を/数えることについても/定めました。',
    '保存した/店の名前などの記録、/店の検索に/入力した文字列の/取り扱い、/現在地の使い方についても/定めました。',
    '改定後の内容は、/ご同意いただいた時から/適用します。',
    'ログインしていない方の/年齢の区分は、/法令が求める場合に、/ご同意の前でも/確認します。',
    'ログインしていない方が、/ログインの画面へ進む/ボタンやリンクを/押した回数は、/改定した日から/数えます。',
    '改定後の内容は/利用規約とプライバシーポリシーの/本文に反映しています。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Terms of Use and the Privacy Policy were revised.',
      'To comply with laws that require confirmation of users’ ages, we set out that, where required by law, the iPhone app checks the user’s age range and stops people under 13 from using the app.',
      'We also set out that we count how many times buttons and links on public pages are pressed.',
      'We also set out how we keep records such as the names of the places you save, how we handle the text you type to search for places, and how we use your current location.',
      'The revised terms apply from the time you consent.',
      'For users who are not logged in, the age range is checked where required by law, even before they consent.',
      'For users who are not logged in, we count presses of buttons and links that lead to the login screen from the date of the revision.',
      'The revised content is reflected in the body of the Terms of Use and the Privacy Policy.',
    ] },
    notice: [{ doc: 'terms', version: 4 }, { doc: 'privacy', version: 8 }],
    // 適用の日時より前は出さない(DB の行・LEGAL_REVISIONS の最新の行と同じ瞬間)。
    from: '2026-12-28T15:00:00Z' },
  // ピンの色とリストの色分け(harema#438)の Web と Android の件。iPhone の件(バージョン 2.4.0 を公開)は下の 1 件。
  // 機能の門(ピンの色の設定・リストの色)は、プライバシーポリシー 7 の適用の日時(2026-12-22 00:00 JST)と同じ瞬間に開く(35 本目を当てた瞬間。docs/specification.md)。from は適用の日時と同じ瞬間にする。公開が 0 時の後なので、件は web の公開の時から出て、門は 35 本目を当てた時に開く。web の公開の直後に 35 本目を当て、件が先に出る間を短くする。
  // 文は所有者 2026-12-21 22:03 JST 決定カード「この文で出す(推す)」(harema#438 のコメント 7912897873)と、Gemini の直しを入れた 22:21 JST 決定カード「直した文で出す(推す)」。App Store の 2.4.0 の最新情報も同じ 4 行。
  // 「表示の設定」は、アプリのメニューの行の名前(packages/shared/i18n の drawer.itemDisplay。英語は 'Display settings')。
  { date: '2026.12.22', targets: ['Web', 'Android'], title: '機能の追加', texts: [
    '「行きたい」と/「また行きたい」の/ピンの色を、/36 色の見本から/選べるようにしました。',
    'リストを、/アイコンの代わりに/色で分けられるようにしました。',
    '色で分けると、/リストに入れた店は/地図のピンに/リストの色が付きます。',
    'ピンの色と/リストの分け方は、/メニューの/「表示の設定」から/変更できます。',
  ],
    en: { title: 'New features', texts: [
      'You can now choose the color of the “Want to go” and “Would go back” pins from 36 colors.',
      'You can now tell lists apart by color instead of by icon.',
      'In color mode, the map pins of places in a list show the list’s color.',
      'Change the pin colors and “How to group lists” in “Display settings” in the menu.',
    ] },
    from: '2026-12-21T15:00:00Z' },
  // iPhone 2.4.0 の件(harema#438)。文は、App Store の「このバージョンの最新情報」(2.4.0)と同じ 4 行(所有者 2026-12-21 22:03 JST 決定カード「この文で出す(推す)」・22:21 JST「直した文で出す(推す)」の画像の印 2 と印 4)。
  // 英語は同じ 4 行の英語。
  // 2.4.0(15)は 2026-12-22 に審査を通り配信された(所有者 2026-12-22 18:13 JST「iosリリースされた」)ので、「審査中」の件を「公開」の件に書き換えた(runbook R7「更新情報」)。
  { date: '2026.12.22', targets: ['iPhone'], title: 'バージョン 2.4.0 を公開', texts: [
    '「行きたい」と/「また行きたい」の/ピンの色を、/36 色の見本から/選べるようにしました。',
    'リストを、/アイコンの代わりに/色で分けられるようにしました。',
    '色で分けると、/リストに入れた店は/地図のピンに/リストの色が付きます。',
    'ピンの色と/リストの分け方は、/メニューの/「表示の設定」から/変更できます。',
  ],
    en: { title: 'Version 2.4.0 released', texts: [
      'You can now choose the color of the “Want to go” and “Would go back” pins from 36 colors.',
      'You can now tell lists apart by color instead of by icon.',
      'In color mode, the map pins of places in a list show the list’s color.',
      'Change the pin colors and “How to group lists” in “Display settings” in the menu.',
    ] } },
  // プライバシーポリシー 7 の改定の件(harema#438)。規約は改定しないので、notice はポリシー 7 だけ。改定のお知らせの枠は notice の行で引く(日付で引かない)。
  // 題と文に適用の日を書かない(お知らせの枠は日付を出さないため)。after は持たない(適用の後の文を最初から出す。事前の掲示をしない改定)。
  // 4 文目は、ポリシーの頁の冒頭のお知らせを次の改定(ポリシー 8)で外したので、その改定の web の公開から「本文に反映しています」の形に畳んだ(2026.12.18 の件と同じ形)。
  // date と from は、LEGAL_REVISIONS・migration 35 本目・docs の最終改定日と同じ適用の日時(2026-12-22 00:00 JST)。お知らせの枠は DB が notice_due を返した時(35 本目を当てた後)だけ出る。
  { date: '2026.12.22', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーの改定', texts: [
    'プライバシーポリシーを/改定しました。',
    'ピンの色と/リストの色を/選べるようにするため、/地図の表示の設定と/リストの色の記録について/定めました。',
    '改定後の内容は、/ご同意いただいた時から/適用します。',
    '改定後の内容は/プライバシーポリシーの/本文に反映しています。',
  ],
    en: { title: 'Privacy Policy update', texts: [
      'The Privacy Policy was revised.',
      'So that you can choose pin colors and list colors, we set out how your map display settings and list colors are recorded.',
      'The revised policy applies from the time you consent.',
      'The revised content is reflected in the body of the Privacy Policy.',
    ] },
    notice: [{ doc: 'privacy', version: 7 }],
    // 適用の日時より前は出さない(DB の行・LEGAL_REVISIONS の最新の行と同じ瞬間)。
    from: '2026-12-21T15:00:00Z' },
  // iPhone 2.3.0 の件(審査中の件は #429・配信後の書き換えは #437)。文は App Store の「このバージョンの最新情報」(2.3.0・所有者 2026-12-17 18:45 JST の決定カード「この 3 行で出す」・harema#418 のコメント 7801889019)の
  // 日本語の 3 行と同じ。英語は同じ 3 行の英語。
  // 2.3.0(14)は 2026-12-18 に審査を通り配信された(所有者 2026-12-18 09:41 JST「ios審査完了でリリース済み」)ので、「審査中」の件を「公開」の件に書き換えた(runbook R7「更新情報」)。
  // from は改定の適用の日時(既に過ぎている)。
  { date: '2026.12.18', targets: ['iPhone'], title: 'バージョン 2.3.0 を公開', texts: [
    '「リスト」の画面から、/一時リストを/作成できるようにしました。',
    '保存していない店も、/検索して/一時リストに/入れられるようにしました。',
    '他のアプリから共有した店を、/保存せずに/一時リストに/入れられるようにしました。',
  ],
    en: { title: 'Version 2.3.0 released', texts: [
      'You can now create a temporary list from the “List” screen.',
      'You can now search for places you haven’t saved and add them to a temporary list.',
      'You can now add places shared from other apps to a temporary list without saving them.',
    ] },
    from: '2026-12-17T15:00:00Z' },
  // 保存していない店を一時リストに入れる機能(#423)の Web と Android の件。iPhone 2.3.0 を審査に出す回に、改定と web の公開を一緒に出し、
  // web と Android はその時から使える(所有者 2026-12-17 23:59 JST「審査を出した時点でデプロイしているのだからwebとAndroidは先に触れるはず。」・harema#418 コメント 7810097289)。
  // iPhone は 2.3.0 の件(2026-12-18 に配信)。from は改定の適用の日時と同じ(既に過ぎているので、web の公開の時から出る。機能の門は 33 本目を当てた瞬間に開くので、公開の 1 通は web の公開 → 33 本目 → 点検 → 2.3.0 の提出を間を空けずに続けて行う)。
  // 文は、App Store の「このバージョンの最新情報」(2.3.0・所有者 2026-12-17 18:45 JST 決定カード「この 3 行で出す」)の 3 行と同じ(所有者 2026-12-17 23:59 JST「内容はこれでいい。」)。
  // 3 行目(他のアプリからの共有)は、web では Android の Chrome の共有(/share)の道(保存のシートの「一時リストに入れる」・save-sheet.tsx の showSharedEntry)。
  // web と iPhone で書き分ける決定は無い(所有者 2026-12-17 23:38 JST「共有から入れられるようになったことは？」)。
  { date: '2026.12.18', targets: ['Web', 'Android'], title: '機能の追加', texts: [
    '「リスト」の画面から、/一時リストを/作成できるようにしました。',
    '保存していない店も、/検索して/一時リストに/入れられるようにしました。',
    '他のアプリから共有した店を、/保存せずに/一時リストに/入れられるようにしました。',
  ],
    en: { title: 'New features', texts: [
      'You can now create a temporary list from the “List” screen.',
      'You can now search for places you haven’t saved and add them to a temporary list.',
      'You can now add places shared from other apps to a temporary list without saving them.',
    ] },
    from: '2026-12-17T15:00:00Z' },
  // 規約 3・ポリシー 6 の改定の件(harema#418)。iPhone 2.3.0 を組む前に入れ、改定のお知らせの枠は notice の行で引く(日付で引かない)。
  // 題と文に適用の日を書かない(お知らせの枠は日付を出さないため)。after は持たない(適用の後の文を最初から出す)。
  // 4 文目は、ポリシーの頁の冒頭のお知らせを次の改定(ポリシー 7)で外したので、その改定の web の公開から「本文に反映しています」の形に畳んだ(2026.12.15 の件と同じ形)。
  // date と from は、LEGAL_REVISIONS・migration 33 本目・docs の最終改定日と同じ適用の日時(2026-12-18 00:00 JST)。お知らせの枠は DB が notice_due を返した時(33 本目を当てた後)だけ出る。
  { date: '2026.12.18', targets: ['Web', 'Android', 'iPhone'], title: 'プライバシーポリシーなどの改定', texts: [
    '利用規約と/プライバシーポリシーを/改定しました。',
    '保存していない店も、/検索や地図で選んで/一時リストに入れられるようにするため、/一時リストに入れる店の記録、/その店が実在するか/確かめるための/Google への送信、/他のアプリから共有して/一時リストに入れる時の/端末での扱いについて/定めました。',
    '改定後の内容は、/ご同意いただいた時から/適用します。',
    '改定後の内容は/利用規約とプライバシーポリシーの/本文に反映しています。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Terms of Use and the Privacy Policy were revised.',
      'So that you can also put places you have not saved into a temporary list by choosing them in search or on the map, we set out how places in a temporary list are recorded, what is sent to Google to check that a place exists, and how your device handles places shared from other apps into a temporary list.',
      'The revised terms apply from the time you consent.',
      'The revised content is reflected in the body of the Terms of Use and the Privacy Policy.',
    ] },
    notice: [{ doc: 'terms', version: 3 }, { doc: 'privacy', version: 6 }],
    // 適用の日時より前は出さない(DB の行・LEGAL_REVISIONS の最新の行と同じ瞬間)。
    from: '2026-12-17T15:00:00Z' },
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
    '改定後の内容は/利用規約とプライバシーポリシーの/本文に反映しています。',
  ],
    en: { title: 'Privacy Policy and Terms update', texts: [
      'The Terms of Use and the Privacy Policy were revised on 2026.12.15.',
      'To let you create a temporary list from your saved places, share it with others by link, and receive votes, we added temporary lists and vote records to the information we store.',
      'When a change to the Terms of Use or the Privacy Policy alters users’ rights and obligations or the handling of their information, it now applies from the time the user consents.',
      'The revised content is reflected in the body of the Terms of Use and the Privacy Policy.',
    ] },
    // 改定のお知らせ(地図)の枠に出す件。値は 5 回目の改定の行(規約 2・ポリシー 5。適用の日 2026.12.15)。after は持たない。
    // 4 文目は、頁の冒頭のお知らせを次の改定(規約 3・ポリシー 6)で外したので、その改定の web の公開から「本文に反映しています」の形に畳んだ(ポリシー 4 の件と同じ形)。
    notice: [{ doc: 'terms', version: 2 }, { doc: 'privacy', version: 5 }],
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
    // 改定のお知らせ(地図)の枠に出す件。値は 4 回目の改定の行(ポリシー 4。適用の日 2026.11.29)。適用の後の文だけを持つ(適用の日時は過ぎ、掲示の文は役目を終えた)。
    notice: [{ doc: 'privacy', version: 4 }] },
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

/**
 * 改定のお知らせの枠に出す件(`notice` に同じ文書と同じ番号の行を持つ件)。`revision` は `agreement_state()` が選んだ改定の行
 * (`notice.revision`)。行が無い(null)・どの件も持たない行は null(枠を出さず、お知らせの本文だけ出す)。文書だけ・番号だけでは引かない。
 * web の地図のお知らせと iPhone のお知らせが同じ関数で引く。
 */
export function noticeNewsItem(revision: NoticeRevisionKey | null | undefined): NewsItem | null {
  if (revision === null || revision === undefined) return null
  return (
    NEWS.find((item) => item.notice?.some((row) => row.doc === revision.doc && row.version === revision.version) === true) ?? null
  )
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
