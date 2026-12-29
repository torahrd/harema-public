import type { SavedPlaceStatus } from '../constants'
import { memoJa } from './memo'

/**
 * 日本語リソース(辞書の正本)。`en.ts` は同じ形(`Messages`)で英語を持つ。
 * `savedPlaceStatus` は web と mobile が共有する。`web` は web のアプリの画面の文言で、
 * 同じ文は同じ鍵にする(`common`)。配列は「1 行 1 文」「句の並び」など、折る位置を文言の側が持つ所。
 * `{name}` のような差し込みの鍵と `<terms>…</terms>` のような目印は、ja と en で同じにする(i18n-dictionary のテスト)。
 */
export const ja = {
  savedPlaceStatus: {
    want_to_go: '行きたい',
    visit_again: 'また行きたい',
    no_thanks: 'もういい',
  },
  // メモの画面(一覧・地図・店・書く所)。web と iPhone で共有する。画面ごとに `memo/*.ts` に分ける。
  memo: memoJa,
  web: {
    site: {
      // 検索とリンクのカードの文(画面には出ない)。所有者の決定 2026-11-14(harema#150・Q3 の A)で「日本語」を外した。
      description: 'レストランをブックマークするアプリ',
    },
    common: {
      cancel: 'キャンセル',
      close: '閉じる',
      menu: 'メニュー',
      // 所有者の決定 2026-11-22 00:12 JST・harema#150: 言語の切り替えの名前(メニューの行の字と読み上げ名)。
      language: '言語',
      backToTop: 'トップへ戻る',
      retry: '再試行',
      actionError: 'うまくいきませんでした。もう一度お試しください。',
      invisibleCharError: ['見えない文字（制御文字）が含まれています。', '除いて、もう一度お試しください。'],
      errorTryLater: ['エラーが発生しました。', '少し待って、もう一度お試しください。'],
    },
    sso: {
      apple: 'Appleで続ける',
      google: 'Google で続ける',
    },
    drawer: {
      closeLabel: 'メニューを閉じる',
      itemSaved: '保存した店',
      itemUsername: 'ユーザー名変更',
      itemAddHome: 'ホーム画面に追加',
      itemWithdraw: '退会',
      itemLogout: 'ログアウト',
      linkTerms: '利用規約',
      linkPrivacy: 'プライバシーポリシー',
      irreversibleNotice: '取り消せません',
      usernameDialogTitle: 'ユーザー名変更',
      currentLabel: '現在',
      usernameNewLabel: '新しいユーザー名',
      usernamePlaceholder: '1〜15 文字',
      usernameSubmit: '更新する',
      itemDisplay: '表示の設定',
      withdrawTitle: '退会しますか？',
      withdrawBody: ['アカウントを削除します。', '保存した店・メモ・履歴は、すべて消え、元に戻せません。'],
      withdrawReauth: 'ログインした {name} で、確認すると、そのまま退会します。',
      withdrawReauthUnknown: 'ログインしたアカウントで、確認すると、そのまま退会します。',
      logoutError: ['ログアウトできませんでした。', '少し待って、もう一度お試しください。'],
    },
    // 表示の設定(ピンの色とリストの分け方・pin-color 単位。所有者に出した比較画像 Q2 の文。「行きたい」「また行きたい」は `savedPlaceStatus`・「キャンセル」は `common.cancel`・「更新する」は `drawer.usernameSubmit`・失敗の文は `common.actionError`)。
    displaySettings: {
      title: '表示の設定',
      pinColorSection: 'ピンの色',
      resetColors: '既定の色に戻す',
      listModeSection: 'リストの分け方',
      modeIcon: 'アイコン',
      modeColor: '色',
      // リストの編集のシートの色の欄(色のモードの時、アイコンの欄の代わり)
      listColor: 'リストの色',
      // 見本の色の名前(読み上げだけ。画面には出さない)。キーは `PIN_SWATCHES` の値の `#` を除いた物。名前は、色の語の一般の意味と系統色名(JIS Z 8102)の形(明るい・濃い + 色相)で Main が決めた(2026-12-22。意味と前に付けた語が食い違う「明るい紺」「濃い水色」などを直した)。広辞苑の本文では確かめていない。
      swatchNames: {
        'EC8594': '明るい赤',
        'DB9265': '明るい橙',
        'C8984D': '金',
        'A4A859': '明るい黄緑',
        '76B171': '明るい緑',
        '3DB695': '明るい青緑',
        'C56373': '赤',
        'B57145': '橙',
        'A37A39': '黄',
        '818639': '黄緑',
        '548E51': '緑',
        '099274': '青緑',
        'A04153': '濃い赤',
        '905027': '濃い橙',
        '7F5A19': '濃い黄',
        '5F6519': '濃い黄緑',
        '336D32': '濃い緑',
        '006E56': '濃い青緑',
        '00B5BC': '明るい緑みの青',
        '08B1DC': '明るい空色',
        '5CA8EE': '明るい青',
        '89A0EC': '明るい青紫',
        'C291D7': '明るい紫',
        'E087B8': '明るい赤紫',
        '009095': '緑みの青',
        '028CAF': '空色',
        '2F86C9': '青',
        '657FC7': '青紫',
        '9E6FB3': '紫',
        'BB6595': '赤紫',
        '016C70': '濃い緑みの青',
        '006984': '濃い空色',
        '00659F': '濃い青',
        '1D4063': '藍',
        '7B4F90': '濃い紫',
        '974473': '濃い赤紫',
      },
    },
    error: {
      notFound: {
        heading: ['ページが', '見つかりません'],
        lede: 'アドレスが変わったか、なくなった可能性があります。',
        action: 'トップへ戻る',
      },
      failed: {
        heading: ['画面を', '開けませんでした。'],
        lede: '少し待って、もう一度お試しください。',
      },
    },
    login: {
      noteMark: '※',
      heading: ['ログイン・登録'],
      lede: ['Apple か Google の', 'アカウントで続けます。'],
      // `<ph>` は折らない塊の句(幅の狭い所では句の切れ目で折れる)
      consentTerms: '<ph><terms>利用規約</terms>と</ph><ph><privacy>プライバシーポリシー</privacy>に同意</ph>',
      consentForeign: '海外の事業者への、個人情報の提供に同意する。(プライバシーポリシー第 7 条)',
      notes: [
        ['はじめての方も、', 'ここから登録できます。'],
        ['登録の有無は', 'ログインの後に分かるため、', '登録済みの方も、', 'ログインのたびに', '同意が要ります。'],
      ],
      // ログインが無効と分かってログイン画面に着いた時の知らせ(所有者 2026-11-11 21:18 の決定)。web は `MapToast` の `session-ended`、iOS は同じ鍵を `login-copy.ts` が読む。
      sessionExpired: 'ログアウトされました。',
    },
    // 改定のお知らせ(地図を開いた時・同意の記録が今のバージョンに無い人だけ。web と iOS で同じ鍵)。本文(段落)は辞書に持たず、DB の `private.legal_revisions` の `notice_ja`・`notice_en` から `agreement_state()` が返す({date} は適用の日 = `notice_effective_on`)。
    // 同意の行はログイン画面の `login.consentTerms`、記録の失敗は `common.errorTryLater`、ログアウトの失敗は `drawer.logoutError` を使う。
    consentNotice: {
      title: '改定のお知らせ',
      continue: '続ける',
      declineLogout: '同意しないでログアウト',
    },
    homeScreen: {
      title: 'ホーム画面に追加',
      body1: 'ホーム画面に追加すると、ほかのアプリの共有から保存できます。',
      body2: '「設定」からも、あとで追加できます。',
      never: 'もう表示しない',
      add: '追加する',
    },
    saveSheet: {
      toastCreated: '保存しました。',
      toastUpdated: '更新しました。',
      sourceTitleUnreadable: 'タイトルは読み取れませんでしたが、このまま保存できます。',
      statusRevertNote: '評価済みから「行きたい」へは戻せません。',
      statusLabel: '状態',
      memoLabel: 'メモ',
      sourceLabel: '出典',
      memoPlaceholder: '気になったこと、行きたい理由など（任意）',
      sourcePlaceholder: 'URL またはテキスト（任意）',
      sourceHelper: 'URL を貼ると、タイトルを自動で読み取ります（OGP）。',
      ctaCreate: '保存する',
      ctaEdit: '更新する',
      deleteConfirmTitle: '削除しますか？',
      deleteConfirmBody: '「{name}」を、保存した店から削除します。メモ・状態・出典も消え、元に戻せません。',
      deleteConfirmBodyNoName: 'この店を、保存した店から削除します。メモ・状態・出典も消え、元に戻せません。',
      deleteLabel: '削除する',
    },
    placeDetail: {
      backLabel: '一覧へ戻る',
      statusCaption: '状態',
      memoCaption: 'メモ',
      sourceCaption: '出典',
      rowLabel: '詳細情報（営業時間・電話・website）',
      editLabel: '編集する',
      mapsLabel: 'Google マップで開く',
      fetchFail1: '店の名前と住所を読み込めませんでした。',
      fetchFail2: '少し待って、もう一度開いてください。',
      panelHours: '営業時間',
      panelPhone: '電話',
      panelWebsite: 'website',
      enterpriseFetchFail: '詳細情報を読み込めませんでした。',
    },
    // 英語の画面の日本語の店名の札と、押した後の文(所有者の決定 2026-11-25 15:47・15:53・harema#219)。
    // ja の値は画面に出ない(日本語の画面は札を置かない)。型 `Messages = typeof ja` が鍵を ja に要求するので、en の文の訳を置く。
    japaneseName: {
      show: '日本語の店名を表示',
      none: '日本語の店名はありません。',
      same: '上の店名と同じです。',
      failed: '日本語の店名を読み込めませんでした。',
    },
    savedList: {
      title: '保存した店',
      backToMap: '地図へ戻る',
      empty: '保存した店は、まだありません。',
      detailsUnavailable: '店舗の情報を読み込めませんでした。',
    },
    // Google マップの保存リストの取り込み(web。harema#119)。文の出どころは、所有者が 2026-12-27 02:24 JST に採った 5 画面・同 13:10 JST に採った 14 場面(記録のフォルダの DESIGN.md 12 章)と、
    // 入口の答え(2026-12-26 01:06 JST)。ここに無い文は今の鍵を使う: 「すべて」= `lists.filterAll`・「名前」= `lists.nameLabel`・「アイコン」= `lists.iconLabel`・
    // 期限の欄 = `sharedList.create.expiry*`・「リンクをコピーする」= `sharedList.link.copy`・圏外 = `map.offline`・始められない = `common.errorTryLater`・「行きたい」= `savedPlaceStatus.want_to_go`。
    placeImport: {
      // メニューの行・保存が 1 件も無い人の一覧の文字・取り込み中と取り込んだ後の頭。
      title: 'Google マップから取り込む',
      steps: { file: 'ファイル', places: '店', target: '追加先' },
      // ファイルを選ぶ
      start: {
        heading: 'Google マップの店を取り込む',
        // 絵の中の、Google マップのリストの名前の例。
        exampleLists: ['行ってみたい', 'お気に入り'],
        from: 'Google マップ',
        to: '(web とアプリ)',
        noFile: 'ファイルを持っていない時',
        guide: {
          open: { title: 'Google データ エクスポートを開く', notes: ['Google マップと同じアカウントでログインします。'] },
          choose: { title: '「保存済み」だけを選ぶ', notes: ['ほかのサービスは、チェックを外します。'] },
          create: { title: '「次のステップ」を押し、.zip を選ぶ', notes: ['最後に、「エクスポートを作成」を押します。'] },
          download: {
            title: 'メールのリンクからダウンロードする',
            notes: ['届くまで、数分から数日かかります。', '待つ間は、この画面を閉じてかまいません。', 'ダウンロードの期限は 7 日ほどです。'],
          },
          choice: { title: 'ダウンロードしたファイルを選ぶ', notes: ['この画面に戻り、下のボタンを押します。'] },
        },
        starred: '「スター付き」の場所は取り込めません。',
        choose: 'Google マップのファイルを選ぶ',
        // ファイルを読めない時
        errors: {
          unsupported: '.zip か .csv のファイルを選んでください。',
          tgz: '.tgz のファイルは読み込めません。形式を .zip にして、もう一度作成してください。',
          tooLarge: 'ファイルか中身が大きすぎて、読み込めません。「保存済み」だけを選んで作成したか、確かめてください。',
          tooMany: 'ファイルの中のリストか店が多すぎます。.zip を展開して、.csv のファイルを選んでください。',
          noLists: 'Google マップのリストが見つかりません。「保存済み」のファイルか、確かめてください。',
          broken: 'ファイルを読み込めませんでした。もう一度ダウンロードして、お試しください。',
        },
      },
      // 上限に達した時(ファイルを選ぶ前・店を選ぶ所・取り込めなかった店の理由)
      limit: {
        day: '1 日の上限に達しました。',
        all: '利用者全員の 1 日の上限に達しました。',
        total: '合計の上限に達しました。',
        capacity: 'hareMa 全体の上限に達しました。',
        now: '今は、これ以上取り込めません。',
        again: '次は、{date} から取り込めます。',
        sameFile: '{date} から、同じファイルを選ぶと取り込めます。',
        manual: '地図からは、これまでどおり保存できます。',
      },
      // 店を選ぶ
      pick: {
        heading: '取り込む店を選ぶ',
        lists: 'Google マップのリスト',
        count: '{n} 件',
        countPicked: '{n} 件中 {k} 件を選択',
        // 上の 2 つに続けて出す。
        countSaved: '(保存済み {n} 件)',
        saved: '保存済み',
        // 選んだ数(大きい字)に続けて出す。
        max: '/ {n} 件',
        room: 'あと {n} 件選べます',
        full: '上限まで選びました',
        dayMax: '1 日に取り込めるのは、{n} 件までです。',
        dayUsed: '1 日の上限 {n} 件のうち、{u} 件を使いました。',
        allUsers: '利用者全員の 1 日の上限のため、今回は、{n} 件までです。',
        totalMax: '合計の上限のため、あと {n} 件までです。',
        others: 'ほかの店は、{date} から、同じファイルを選ぶと取り込めます。',
        // 選んだ数が、選べる数を超えた時({n} = 超えた数)
        over: '{n} 件を外してください',
        overlap: '同じ店が 2 つ以上のリストにある時は、1 件と数えます。',
        cannot: 'ほかに、取り込めない店が {n} 件あります。',
        next: '次へ',
      },
      // 追加先を選ぶ
      target: {
        heading: 'リストに追加しますか？',
        none: '追加しない',
        list: 'リスト',
        shared: '一時リスト',
        saves: '「行きたい」に保存します。',
        savesNot: '「行きたい」には保存しません。',
        listNote: '自分だけが見る、期限の無いリストです。',
        sharedNote: 'リンクで人に見せられる、期限つきのリストです。',
        expire: '期限を過ぎると、リストも店も消えます。',
        noMemo: 'Google マップのメモは、追加しません。',
        newShared: '新しい一時リスト',
        // 今ある一時リストに入りきらない時(1 つ・全部)
        sharedOver: '「{name}」は、店が {n} 件あり、20 件を超えます。',
        sharedAllOver: '2 個まで作成できます。どれも、20 件を超えます。',
        begin: '取り込みを始める',
      },
      // 取り込み中と、取り込んだ後
      run: {
        running: '{n} 件を取り込んでいます',
        closing: '画面を閉じても、取り込みは続きます。',
        ended: '{n} 件を取り込みました',
        endedPart: '{t} 件のうち、{n} 件を取り込みました',
        finished: '取り込みが終わりました',
        memoCut: '{n} 件のメモは、500 字までを保存しました。',
        listGone: '削除されたため、リストには、{n} 件を追加していません。',
        sharedGone: '期限が過ぎたか削除されたため、一時リストには、{n} 件を追加していません。',
        listLimit: 'リストは 3 個までのため、作成していません。',
        listNotMade: 'リストは作成していません。',
        sharedNotMade: '一時リストは作成していません。',
        listNotAdded: 'リストには、{n} 件を追加していません。',
        savedTo: '保存先',
        addedTo: '追加先',
        toMap: '地図で見る',
        toShared: '一時リストを見る',
      },
      // 取り込めなかった店の段
      missed: {
        notFood: '飲食店以外の場所',
        notFoodNote: '取り込めるのは、飲食店だけです。',
        notFound: '見つからなかった店',
        notFoundNote: 'Google マップで確かめられませんでした。',
        failed: '取り込めなかった店',
        failedNote: '読み取れないか、途中でエラーが発生しました。',
        searchNote: '地図で検索して保存できる場合があります。',
      },
      // 送った後に、応答だけが切れた時
      lost: {
        heading: '接続が切れました',
        notes: ['取り込みは、続いていることがあります。', '少し待って、下のボタンから確かめてください。'],
        // {mark} = 店を選ぶ所で、取り込めた店に付く印
        mark: '取り込めた店には、「{mark}」と表示されます。',
        back: '店を選ぶ画面に戻る',
        // `map.offline.title` は題で句点が無いので、文として別に持つ。続く文は `map.offline.body`
        offline: 'ネットワークに接続できません。',
      },
    },
    // リストの画面(仮の決定・所有者の再確認待ち・harema#152)。文言の出どころ: 単位 lists-web の DESIGN.md の 5。
    lists: {
      filterAll: 'すべて',
      filterLabel: 'リストで絞る',
      empty: '当てはまる店はありません。',
      select: '選ぶ',
      selectedCount: '{count} 件を選択中',
      // 「選ぶ」で上限(LIST_BULK_MAX)まで選んだ後に、もう 1 件を押した時の知らせ(失敗の知らせの器)。
      bulkLimit: '一度に選べるのは {count} 件までです。',
      bulkAdd: 'リストに入れる',
      bulkRemove: 'リストから外す',
      pickAddTitle: '入れるリストを選ぶ',
      bulkStatus: '状態を変える',
      statusPickTitle: '状態を選ぶ',
      statusCurrent: '今の状態',
      bulkDeleteConfirmTitle: '削除しますか？',
      bulkDeleteConfirmBody: '選んだ {count} 件の店を、保存した店から削除します。メモ・状態・出典も消え、元に戻せません。',
      toastAdded: 'リストに入れました。',
      toastRemoved: 'リストから外しました。',
      toastErrorBody: 'リストを変更できませんでした。',
      toastErrorTail: '少し待って、もう一度お試しください。',
      label: 'リスト',
      // 行の右に、入っているリストの名前をつなぐ区切り。
      nameSeparator: '、',
      pickTitle: 'リストを選ぶ',
      pickConfirm: '決定する',
      newList: '新しいリスト',
      editTitle: 'リストを編集',
      nameLabel: '名前',
      namePlaceholder: '例: ラーメン',
      nameHelp: '1〜15字。前後の空白は除かれます。',
      iconLabel: 'アイコン',
      iconHelp: '1字。絵文字・漢字・かな・英字・数字が使えます。',
      iconError: '1字だけ入れてください。',
      create: '作成する',
      deleteConfirmTitle: 'リストを削除しますか？',
      deleteConfirmBody: '「{name}」を削除します。元に戻せません。入れていた店は消えず、保存した店に残ります。',
      limit: 'リストは 3 個までです。',
    },
    // 一時リスト(リンクで共有するリスト・ベータ。画面の名前は仮で「一時リスト」。所有者の決定 2026-12-10・harema#152 のコメント 7588587779)。
    // 文言の出どころ: 所有者が承認した画像 `share-link/design/r3/` の G-1・G-1b・G-1c・G-2・G-2b・G-3・G-4+5 の表の「日本語(直した案)」の列
    // (決定: 2026-12-11・harema#152 のコメント 7622553015・7623702527・7624360921。上限の知らせは 7622380423)。
    // web の画面と iPhone の画面が同じ鍵を読む(`web.sharedList`)。画像で「今ある」の文は、今の鍵を使うので、ここには置かない:
    // 「リストに入れる」= `lists.bulkAdd`・名前の欄の名前と補足 = `lists.nameLabel`・`lists.nameHelp`・「作成する」= `lists.create`・
    // 失敗の 2 行目 = `lists.toastErrorTail`・メモの見出し = `placeDetail.memoCaption`・「Google マップで開く」= `placeDetail.mapsLabel`・
    // 「更新する」= `saveSheet.ctaEdit`・「更新しました。」= `saveSheet.toastUpdated`・「削除する」= `saveSheet.deleteLabel`・
    // 「キャンセル」= `common.cancel`・「利用規約と…に同意」= `login.consentTerms`・「プライバシーポリシー」= `drawer.linkPrivacy`・
    // 「エラーが発生しました。/ 少し待って…」= `common.errorTryLater`。
    // 配列は 1 行 1 文(差し込みを含まない文だけ)。`{date}` は画面が整える日時、`{n}` は件数・票の数。
    sharedList: {
      // 「リスト」の画面の段の見出しと、「リストに入れる」のシートの段の見出し(同じ文)。
      title: '一時リスト',
      // 行の 2 段目(店の数と期限)。「リスト」の画面・「リストに入れる」のシート・見る画面の名前の下。
      meta: '{n} 件・{date} まで',
      // 作る流れ(一覧の「選ぶ」の帯のボタン・作成するシートの題・上限の知らせ・期限・店ごとのメモ)。
      create: {
        button: '一時リストを作成する',
        namePlaceholder: '例: 忘年会',
        expiryLabel: '期限',
        expiryUnit: '日',
        expiryUntil: '→ {date} まで',
        expiryHelp: '1〜90 日で設定できます。作成日時から数えます。作成後も変更できます。',
        memoLabel: '店ごとのメモ',
        memoHelp: 'この一時リストだけのメモです。リンクを開いた人に表示されます。500 字まで入力できます。',
        memoPlaceholder: 'メモ(任意)',
        savedMemo: '保存した店のメモ: {memo}',
        useSavedMemo: 'このメモを使う',
        info: [
          'リンクを開いた人に、店の情報の出典が表示されます。',
          '状態と保存した店のメモは表示されません。',
          '一時リストは 2 個まで作成できます。',
        ],
        // 21 件以上を選んで帯のボタンを押した時・入れると 20 件を超える時の失敗の知らせ(今の「一度に選べるのは {count} 件までです。」と同じ器)。
        placesLimit: '一時リストの店は 20 件までです。',
        // 2 個ある時に帯のボタンを押した時の失敗の知らせ(作成するシートは開かない。所有者 2026-12-11 22:42)。
        // 所有者 2026-12-15 16:34 JST の決定カード「1 不要な一時リストを削除」で、2 文が 1 行ずつ(知らせが 2 行)に入る文にした。
        countLimit: ['一時リストは 2 個まで作成できます。', '不要な一時リストを削除してください。'],
        // 作成するシートと詳細の店の後の 2 行(保存していない店を入れる入口。単位 temp-list-unsaved・A2・harema#418)。行の頭の「+ 」は画面が付ける。
        pickSaved: '保存した店から選ぶ',
        // 「店を検索して入れる」のシートの題も同じ文(A4)。
        searchAdd: '店を検索して入れる',
      },
      // 保存した店の一覧の選ぶ形の帯のボタン(1 つだけ・A3)。`{n}` はチェックの数。
      pick: {
        // 作る途中で、何も選んでいない時(押せる)。
        createEmpty: '追加せずに一時リストを作成する',
        // 作る途中で、n 件選んだ時。
        createWithCount: '{n} 件を追加して一時リストを作成する',
        // 作った一時リストに足す途中。共有から開いた保存のシートのボタンも同じ文(A6)。
        addToList: '一時リストに入れる',
      },
      // 共有から開いた保存のシート(A6)。ボタンの下の注記(ボタンのすぐ下・保存の失敗の行と同じ字と色)。
      share: {
        notSaved: '※保存した店には入りません。',
      },
      // 作成する前の確かめの窓(作成するたびに出す。決定 2026-12-11・7623702527)。「利用規約と…に同意」は `login.consentTerms`・「キャンセル」は `common.cancel`。
      consent: {
        title: '共有の前に',
        body: 'リンクを開いた人は、ログインせずにこの一時リストを見て、投票できます。',
        expiry: '期限を過ぎると、一時リストは自動で削除されます。',
        submit: '同意して作成する',
      },
      // 作成した後のシート。見出しは 3 つの塊(頭・リストの名前・末尾)で、語の途中で折らず塊の間だけで折る(V-7-done・所有者 2026-12-14 19:01・
      // harema#152 のコメント 7694765195)。配列は [頭, 末尾] の 2 つで、名前(作成するシートで入れた 1〜15 字)は画面が間に入れる。web と iPhone が同じ鍵を読む。
      done: {
        title: ['一時リスト：', 'を作成しました'],
        linkLabel: 'リンク',
        until: '{date} まで閲覧できます。',
        note: '期限の変更や削除は「設定」の「一時リスト」からできます。',
      },
      link: {
        copy: 'リンクをコピーする',
        copied: 'リンクをコピーしました。',
        // 2 行目は `lists.toastErrorTail`。
        copyFailed: 'リンクをコピーできませんでした。',
        open: 'リンクを開く',
      },
      // 作成した後に、今の「リストに入れる」のシートの一時リストの段から店を入れる。
      add: {
        added: '一時リストに入れました。',
      },
      // 詳細から店を外す(メモのシートの外すボタンと確かめ)。「キャンセル」は `common.cancel`。
      remove: {
        button: 'この一時リストから外す',
        confirmTitle: '一時リストから外しますか？',
        confirmBody: 'この一時リストから、「{name}」を外します。この店の投票数とメモも消えますが、保存した店には残ります。',
        // 保存していない店(検索・共有から入れた店)を外す時(A9)。
        confirmBodyUnsaved: 'この一時リストから、「{name}」を外します。この店の投票数とメモも消えます。',
        confirm: '外す',
        removed: '一時リストから外しました。',
      },
      // リンクを開いた人が見る画面(web の同じ画面。iPhone は Safari で開く)。メモの見出しは `placeDetail.memoCaption`・
      // 地図のリンクは `placeDetail.mapsLabel`・プライバシーポリシーのリンクは `drawer.linkPrivacy`。
      view: {
        header: 'hareMa の一時リスト',
        saveAll: 'まとめて保存する',
        saveAllCount: '{n} 件を自分の「行きたい」にまとめて保存します。',
        saveAllLogin: 'ログインが必要です。一時リストのメモは保存されません。',
        // 頭の「投票する」(リストに 1 つ)。ニックネームのシートの見出しと、店を選ぶ帯の右のボタンも同じ文(承認済み V-6-1・V-6-2・V-6-3)。
        vote: '投票する',
        // 頭のボタンの下の説明。続けて `drawer.linkPrivacy` のリンクを置く(V-6-1 の 2・V-6-w の 1)。
        voteNote: '店を 1 つ選んで投票できます。ログインは不要です。',
        votes: '{n} 票',
        // 店ごとの投票者(投票した順)。`{names}` は画面が `lists.nameSeparator` でつなぐ。作った人の詳細の店の行の 3 行目も同じ文(E16・V-2 の B の 4)。
        voters: '投票者: {names}',
      },
      // 投票(ログインなし・ニックネームで 1 人 1 票)。承認済みの画面 V-6-1〜V-6-7・V-6-w の文(所有者 2026-12-13 22:15 の Gemini の直し・
      // harema#152 のコメント 7672883354〜7694579221)。「投票する」は `view.vote`・「キャンセル」は `common.cancel`・プライバシーポリシーのリンクは `drawer.linkPrivacy`。
      vote: {
        // ニックネームのシート(V-6-2・V-6-w の 2)。補足は配列(1 行 1 文・画面が行ごとに出す)。
        nicknameLabel: 'ニックネーム',
        nicknamePlaceholder: '例: たなか',
        nicknameHelp: ['1〜15 文字で入力してください。', '前後の空白は削除されます。'],
        info: 'ニックネームと投票した店は、リンクを開いた人と一時リストの作成者に表示されます。以前と同じニックネームを入力すると、投票先の変更や取り消しができます。',
        next: '次へ',
        // 通信などの失敗(ボタンの上・選んだまま残る)。投票の画面では共通の `common.errorTryLater` でなく、この 1 文を使う(V-6-w の 5)。
        failed: 'エラーが発生しました。もう一度お試しください。',
        // 店を選ぶ(V-6-3)。
        pickHint: '投票する店を 1 つ選んでください。',
        voted: '投票しました。',
        // 前に投票した名前(V-6-4)。`{n}` は画面の通し番号。
        used: '「{name}」はすでに {n} 番の店に投票しています。ご本人の場合は、投票先の変更や取り消しができます。別の方の場合は、異なるニックネームを入力してください。',
        toChange: '投票先を変更する',
        undo: '投票を取り消す',
        // 投票先を変更する(V-6-5・本文は番号を入れない案 B)。
        changeHint: '変更先の店を 1 つ選んでください。',
        changeConfirmTitle: '投票先を変更しますか？',
        changeConfirmBody: '「{name}」の投票先を選択した店に変更します。',
        changeConfirm: '変更する',
        changed: '投票先を変更しました。',
        // 取り消す(V-6-6)。
        cancelConfirmTitle: '投票を取り消しますか？',
        cancelConfirmBody: '「{name}」の投票を取り消します。',
        cancelConfirm: '取り消す',
        cancelled: '投票を取り消しました。',
        // 上限の 100 人(V-6-7)。`full` は「次へ」で上限と分かった時にボタンの上へ出す文・`fullToast` は押した時に上限だった時の短い知らせ。
        full: 'このリストの投票人数が上限の 100 人に達したため、新しいニックネームでは投票できません。すでに投票したニックネームであれば、投票先の変更や取り消しができます。',
        fullToast: '投票人数が上限の 100 人に達したため、投票できませんでした。',
      },
      // 作った人の詳細(「リスト」の画面の一時リストの行を押した先)とメモのシート。
      detail: {
        expiryChange: '変更する',
        expiryNote: '作成日時({created})から数えて最長 90 日です。{days} 日経過しているため、{min}〜90 日の範囲で設定できます。',
        placesHeading: '店・投票数・メモ',
        noMemo: 'メモなし',
        deleteButton: '一時リストを削除する',
        memoSheetLabel: 'この一時リストのメモ',
        memoSheetHelp: 'リンクを開いた人に表示されます。500 字まで入力できます。',
        deleteConfirmTitle: '一時リストを削除しますか？',
        deleteConfirmBody:
          '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。入れていた店は消えず、保存した店に残ります。',
        // 保存した店と保存していない店の両方を含むリスト(A9)。
        deleteConfirmBodyMixed:
          '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。入れていた店のうち、保存した店は消えずに残ります。',
        // 保存していない店だけのリスト(A9)。
        deleteConfirmBodyUnsavedOnly: '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。',
      },
      // 見られないリンクの頁・失敗と成功の知らせ。
      notice: {
        unavailableTitle: ['この一時リストは', '見られません'],
        unavailableBody: '期限が過ぎたか、削除された可能性があります。',
        // 開いた後に見られなくなった時(投票・まとめて保存で同じ文)。
        gone: 'この一時リストは見られなくなりました。',
        expiryRange: '{min}〜90 の数値を入力してください。',
        importSaved: '{n} 件を「行きたい」に保存しました。',
        // 既にある店が 1 件以上の時だけ、`importSaved` に続けて出す。
        importAlready: '保存済みの {m} 件は変更していません。',
        importAllSaved: 'すべて保存済みの店です。',
        expiryChanged: '期限を変更しました。',
        // 作った人が変更しようとした時に、期限が過ぎていた・削除されていた(1 行目と薄い字の 2 行目)。
        changeFailed: '変更できませんでした。',
        changeFailedGone: 'この一時リストは期限が過ぎたか、削除されています。',
      },
    },
    map: {
      searchPlaceholder: '店名・場所で検索',
      searchClear: '検索をクリア',
      currentLocation: '現在地に戻る',
      searchSwitch: '飲食店以外を検索結果に含める',
      locationNote: '※マップが移動します。保存はできません。',
      toast: {
        suggestionsBody: '候補を探せませんでした。',
        suggestionsTail: '少し待って、もう一度検索してください。',
        detailsBody: 'この場所を開けませんでした。',
        detailsTail: '少し待って、もう一度お選びください。',
      },
      mapsLoadFail: {
        title: '地図を表示できませんでした',
        body: '少し待って、もう一度読み込んでください。',
      },
      offline: {
        title: 'ネットワークに接続できません',
        body: '接続を確認して、もう一度お試しください。',
      },
      locationBanner: {
        denied: ['位置情報がオフです。', '現在地の表示には、', '端末の設定から許可が必要です。'],
        retry: '許可したら、もう一度試す',
        reloadHint: ['変わらないときは、', 'ページを再読み込みしてください。'],
      },
    },
    onboarding: {
      heading: 'ユーザー名の入力',
      lede: ['あなたにだけ見える名前です。', 'あとから、いつでも変えられます。'],
      placeholder: '例: そら',
      help: '1〜15字。日本語・英数・記号・絵文字が使えます。前後の空白は除かれます。',
      submit: '登録する',
      abortLabel: '登録を中止する',
      abortNote: '中止すると登録は行われません。',
      abortError: ['中止できませんでした。', '少し待って、もう一度お試しください。'],
    },
  },
  // iOS のアプリの文言。web と同じ文は `web` の鍵を読み、ここには iOS にだけある文を置く(apps/mobile/src/i18n)。
  mobile: {
    drawer: {
      // 所有者の決定 2026-11-22 00:12 JST・harema#150: iOS のメニューの言語の行。どちらの言語の画面でも同じ字(押すと知らせを出す)。
      itemLanguage: '言語 / Language',
      // 言語の行を押すと出す知らせ(harema#150)。文は仮(所有者の決定カードの答え待ち)。副ボタンは `web.common.cancel`。
      languageDialogTitle: '言語を変える',
      languageDialogBody: ['「設定」で言語を変えると、hareMa は一度終了します。', 'もう一度開くと、選んだ言語で表示されます。'],
      languageDialogOpen: '設定を開く',
    },
    login: {
      // 本人のログアウト・退会が済んだ後のログイン画面の知らせ(iPhone)。web の LP の知らせ(`apps/web/src/app/_public/lp-notice-copy.ts`・所有者の決定 2026-11-04 01:30 の案 C)と ±0。配列は web と同じ文の区切り(mobile はつないで 1 文にし、`KeepAllText` が文の間で折る)。
      logoutDone: ['ログアウトしました。'],
      withdrawDone: ['退会しました。', 'ご利用ありがとうございました。'],
    },
    map: {
      // 位置情報の帯の次の一手の 2 節目。1 節目は web と同じ(`web.map.locationBanner.reloadHint[0]`)。
      retryHintSettings: '端末の設定を確認してください。',
    },
    // 13 歳未満と分かった人のアプリを止める画面(iPhone・harema#451)。文は所有者が承認した(2026-12-27 13:20 JST)。年齢の情報を変えるよう促す文は書かない。
    ageStop: {
      heading: ['13 歳未満の方は', '利用できません。'],
      body: 'Apple から受け取った年齢の区分が、13 歳未満でした。',
      recheck: 'もう一度確かめる',
    },
    // Apple の「大きな変更の知らせ」の画面に渡す文の 2 行目(iPhone・harema#451)。1 行目は DB の改定のお知らせの段落。見出しとボタンは Apple が決める。文は所有者が承認した(2026-12-28・harema#451 のコメント 8138425865)。改定が変わっても古くならないよう、日付・番号・改定の中身は書かない。
    updateNotice: {
      body: '改定の内容は、各ページの冒頭に掲載しています。続けて利用するには、改定後の内容への同意が必要です。',
    },
    // 共有の拡張(Share Extension)の文言。所有者が確かめた物(2026-11-03・2026-11-05・harema#46)。
    share: {
      header: 'hareMa に保存',
      loginHeading: 'ログインが必要です。',
      loginBody: ['hareMa を開いてログインすると、', 'この共有の続きから保存できます。'],
      loginOpen: 'hareMa を開く',
      onboardingHeading: '登録が済んでいません。',
      onboardingBody: ['hareMa を開いて登録を終えると、', 'この共有の続きから保存できます。'],
      // 規約 3・ポリシー 6 に同意していない人が、共有の拡張で一時リストの行を押した時(今のログインが要る画面の部品。A8・所有者 2026-12-16 17:37 JST 決定カード「案 A」)。
      consentHeading: '同意が必要です。',
      consentBody: ['利用規約とプライバシーポリシーを改定しました。', 'hareMa を開いて同意すると、', 'この共有の続きから一時リストに入れられます。'],
    },
  },
} satisfies { savedPlaceStatus: Record<SavedPlaceStatus, string>; memo: object; web: object; mobile: object }
