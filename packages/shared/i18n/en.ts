import type { Messages } from './index'

/**
 * 英語リソース。形は `ja.ts` と同じ(`satisfies Messages`)。米語・短く・UI の標準の語。
 * 3 つの状態と同意 2 つは所有者の決定済み(harema#150)。
 * ログインの見出し「Log in or sign up」は所有者の決定(2026-11-15 15:35 の決定カード・harema#150)。
 * リードは 2026-11-15 の仮の決定を再確認で確定した(所有者の決定 2026-11-22 00:12 JST・harema#150)。
 */
export const en = {
  savedPlaceStatus: {
    // 所有者の決定 2026-11-15(harema#150)
    want_to_go: 'Want to go',
    visit_again: 'Would go back',
    no_thanks: 'Not for me',
  },
  web: {
    site: {
      description: 'An app for bookmarking restaurants',
    },
    common: {
      cancel: 'Cancel',
      close: 'Close',
      menu: 'Menu',
      // 所有者の決定 2026-11-22 00:12 JST・harema#150: 言語の切り替えの名前(メニューの行の字と読み上げ名)。
      language: 'Language',
      backToTop: 'Back to home',
      retry: 'Try again',
      actionError: 'Something went wrong. Please try again.',
      invisibleCharError: ['Your text has invisible characters.', 'Remove them and try again.'],
      errorTryLater: ['Something went wrong.', 'Please wait a moment and try again.'],
    },
    sso: {
      apple: 'Continue with Apple',
      google: 'Continue with Google',
    },
    drawer: {
      closeLabel: 'Close menu',
      itemSaved: 'Saved places',
      itemUsername: 'Change username',
      itemAddHome: 'Add to Home Screen',
      itemWithdraw: 'Delete account',
      itemLogout: 'Log out',
      linkTerms: 'Terms of Use',
      linkPrivacy: 'Privacy Policy',
      irreversibleNotice: 'Cannot be undone',
      usernameDialogTitle: 'Change username',
      currentLabel: 'Current',
      usernameNewLabel: 'New username',
      usernamePlaceholder: '1–15 characters',
      usernameSubmit: 'Update',
      itemDisplay: 'Display settings',
      withdrawTitle: 'Delete your account?',
      // つないで 1 つの文として描く(withdraw-dialog)ので、1 つ目の終わりに空白を持つ。
      withdrawBody: ['Your account will be deleted. ', 'Saved places, notes, and history will be erased for good.'],
      withdrawReauth: 'Confirm with the {name} account you signed in with, and your hareMa account will be deleted right away.',
      withdrawReauthUnknown: 'Confirm with the account you signed in with, and your hareMa account will be deleted right away.',
      logoutError: ['Couldn’t log out.', 'Please wait a moment and try again.'],
    },
    // Display settings (pin-color unit). English text is provisional (Main decides the final wording).
    displaySettings: {
      title: 'Display settings',
      pinColorSection: 'Pin colors',
      resetColors: 'Reset to default colors',
      listModeSection: 'How to group lists',
      modeIcon: 'Icon',
      modeColor: 'Color',
      listColor: 'List color',
      // 見本の色の名前(読み上げだけ。画面には出さない)。キーは `PIN_SWATCHES` の値の `#` を除いた物。名前は、日本語の名前(ja.ts)の色相と明るさに合わせて Main が決めた(2026-12-22)。36 の名前は重ならない(テスト S-7 で照らす)。
      swatchNames: {
        'EC8594': 'Light red',
        'DB9265': 'Light orange',
        'C8984D': 'Gold',
        'A4A859': 'Light yellow-green',
        '76B171': 'Light green',
        '3DB695': 'Light teal',
        'C56373': 'Red',
        'B57145': 'Orange',
        'A37A39': 'Yellow',
        '818639': 'Yellow-green',
        '548E51': 'Green',
        '099274': 'Teal',
        'A04153': 'Dark red',
        '905027': 'Dark orange',
        '7F5A19': 'Dark yellow',
        '5F6519': 'Dark yellow-green',
        '336D32': 'Dark green',
        '006E56': 'Dark teal',
        '00B5BC': 'Light greenish blue',
        '08B1DC': 'Light sky blue',
        '5CA8EE': 'Light blue',
        '89A0EC': 'Light blue-violet',
        'C291D7': 'Light purple',
        'E087B8': 'Light magenta',
        '009095': 'Greenish blue',
        '028CAF': 'Sky blue',
        '2F86C9': 'Blue',
        '657FC7': 'Blue-violet',
        '9E6FB3': 'Purple',
        'BB6595': 'Magenta',
        '016C70': 'Dark greenish blue',
        '006984': 'Dark sky blue',
        '00659F': 'Dark blue',
        '1D4063': 'Indigo',
        '7B4F90': 'Dark purple',
        '974473': 'Dark magenta',
      },
    },
    error: {
      notFound: {
        heading: ['Page', 'not found'],
        lede: 'The address may have changed, or the page may be gone.',
        action: 'Back to home',
      },
      failed: {
        heading: ['We couldn’t ', 'open this screen.'],
        lede: 'Please wait a moment and try again.',
      },
    },
    login: {
      noteMark: '*',
      // 所有者の決定(2026-11-15 15:35 の決定カード・harema#150)
      heading: ['Log in or ', 'sign up'],
      // 所有者の決定 2026-11-22 00:12 JST・harema#150
      lede: ['Continue with your Apple or Google account.'],
      // 所有者の決定(harema#150): 今の案 A のまま
      consentTerms: '<ph>I agree to the <terms>Terms of Use</terms> and <privacy>Privacy Policy</privacy></ph>',
      // 所有者の決定(harema#150): 今の案 A のまま
      consentForeign:
        'I agree to my personal information being provided to overseas service providers. (Privacy Policy, Article 7)',
      notes: [
        ['New here? ', 'You can sign up from here.'],
        [
          'We can’t tell if you’re registered ',
          'until after you log in, ',
          'so even if you are, ',
          'you need to agree ',
          'each time you log in.',
        ],
      ],
      sessionExpired: 'You were logged out.',
    },
    // 所有者が 2026-11-21 23:48 JST に承認した文(consent-version)。本文(段落)は辞書に持たず、DB の `notice_en` から `agreement_state()` が返す。
    consentNotice: {
      title: 'Policy update',
      continue: 'Continue',
      declineLogout: 'Log out without agreeing',
    },
    homeScreen: {
      title: 'Add to Home Screen',
      body1: 'Add hareMa to your Home Screen to save places shared from other apps.',
      body2: 'You can also add it later from the menu on the right.',
      never: 'Don’t show again',
      add: 'Add',
    },
    saveSheet: {
      toastCreated: 'Saved.',
      toastUpdated: 'Updated.',
      sourceTitleUnreadable: 'Couldn’t read the title, but you can still save.',
      // 3 つの状態の名前(savedPlaceStatus.want_to_go)を含む。名前が決まったら合わせる。
      statusRevertNote: 'A rated place can’t go back to “Want to go”.',
      statusLabel: 'Status',
      memoLabel: 'Notes',
      sourceLabel: 'Source',
      memoPlaceholder: 'What caught your eye, why you want to go, etc. (optional)',
      sourcePlaceholder: 'URL or text (optional)',
      sourceHelper: 'Paste a URL and the title is read automatically (OGP).',
      ctaCreate: 'Save',
      ctaEdit: 'Update',
      deleteConfirmTitle: 'Delete this place?',
      deleteConfirmBody:
        '“{name}” will be removed from your saved places. Notes, status, and source will be erased and can’t be restored.',
      deleteConfirmBodyNoName:
        'This place will be removed from your saved places. Notes, status, and source will be erased and can’t be restored.',
      deleteLabel: 'Delete',
    },
    placeDetail: {
      backLabel: 'Back to list',
      statusCaption: 'Status',
      memoCaption: 'Notes',
      sourceCaption: 'Source',
      rowLabel: 'Details (hours, phone, website)',
      editLabel: 'Edit',
      mapsLabel: 'Open in Google Maps',
      fetchFail1: 'Couldn’t load the name and address.',
      fetchFail2: 'Please wait a moment and open it again.',
      panelHours: 'Hours',
      panelPhone: 'Phone',
      panelWebsite: 'Website',
      enterpriseFetchFail: 'Couldn’t load the details.',
    },
    // 英語の画面の日本語の店名の札と、押した後の文(所有者の決定 2026-11-25 15:47・15:53・harema#219)。
    japaneseName: {
      show: 'Show name in Japanese',
      none: 'No Japanese name.',
      same: 'Same as the name above.',
      failed: 'Couldn’t load the Japanese name.',
    },
    savedList: {
      title: 'Saved places',
      backToMap: 'Back to map',
      empty: 'No saved places yet.',
      detailsUnavailable: 'Couldn’t load this place’s info.',
    },
    // リストの画面(仮の決定・所有者の再確認待ち・harema#152)。
    lists: {
      filterAll: 'All',
      filterLabel: 'Filter by list',
      empty: 'No matching places.',
      select: 'Select',
      selectedCount: '{count} selected',
      // 「選ぶ」で上限(LIST_BULK_MAX)まで選んだ後に、もう 1 件を押した時の知らせ(失敗の知らせの器)。文言は案(所有者の文言の問いで確定する)。
      bulkLimit: 'You can select up to {count} places at a time.',
      bulkAdd: 'Add to list',
      bulkRemove: 'Remove from list',
      pickAddTitle: 'Add to which list?',
      bulkStatus: 'Change status',
      statusPickTitle: 'Choose a status',
      statusCurrent: 'Current',
      bulkDeleteConfirmTitle: 'Delete selected places?',
      bulkDeleteConfirmBody: 'Selected places ({count}) will be removed from your saved places. Notes, status, and source will be erased and can’t be restored.',
      toastAdded: 'Added to list.',
      toastRemoved: 'Removed from list.',
      toastErrorBody: 'Couldn’t update the list.',
      toastErrorTail: 'Please wait a moment and try again.',
      label: 'List',
      nameSeparator: ', ',
      pickTitle: 'Choose lists',
      pickConfirm: 'Done',
      newList: 'New list',
      editTitle: 'Edit lists',
      nameLabel: 'Name',
      namePlaceholder: 'e.g. Ramen',
      nameHelp: '1–15 characters. Spaces at the start and end are removed.',
      iconLabel: 'Icon',
      iconHelp: 'One character. Emoji, letters, and numbers are allowed.',
      iconError: 'Enter one character.',
      create: 'Create',
      deleteConfirmTitle: 'Delete this list?',
      deleteConfirmBody: '“{name}” will be deleted and can’t be restored. The places in it stay in your saved places.',
      limit: 'You can have up to 3 lists.',
    },
    // 一時リスト(ja の `web.sharedList` と同じ鍵。英語は Claude が決める・計画 G-6)。出どころは承認済みの画像の英語の列(`share-link/design/r3/`)。
    // 「今ある」の文は今の鍵を使うので置かない(鍵の一覧は ja の同じ所の注)。
    sharedList: {
      title: 'Temporary lists',
      meta: 'Places: {n} · until {date}',
      create: {
        button: 'Create a temporary list',
        namePlaceholder: 'e.g. Year-end party',
        expiryLabel: 'Expires in',
        expiryUnit: 'days',
        expiryUntil: '→ until {date}',
        expiryHelp: 'Choose from 1–90 days. Counted from the date and time you create it. You can change it after creating it.',
        memoLabel: 'Notes for each place',
        memoHelp: 'These notes are used only for this list. Anyone who opens the link can see them. You can write up to 500 characters.',
        memoPlaceholder: 'Note (optional)',
        savedMemo: 'Note on your saved place: {memo}',
        useSavedMemo: 'Add this note',
        info: [
          'Anyone who opens the link can see where each place’s information comes from.',
          'Statuses and the notes on your saved places aren’t shown.',
          'You can create up to 2 temporary lists.',
        ],
        placesLimit: 'You can add up to 20 places to a temporary list.',
        countLimit: [
          'You can have up to 2 temporary lists.',
          'Delete a temporary list you no longer need.',
        ],
        pickSaved: 'Choose from saved places',
        searchAdd: 'Search for a place to add',
      },
      pick: {
        createEmpty: 'Create the temporary list without adding',
        createWithCount: 'Add selected ({n}) and create the temporary list',
        addToList: 'Add to temporary list',
      },
      share: {
        notSaved: '* This won’t be added to your saved places.',
      },
      consent: {
        title: 'Before sharing',
        body: 'Anyone who opens the link can view this list and vote without logging in.',
        expiry: 'When it expires, the temporary list is deleted.',
        submit: 'Agree and create',
      },
      // The heading is 3 chunks (head, list name, tail); the screen puts the list name between the two strings. Same keys on web and iPhone.
      done: {
        title: ['Temporary list: ', ' created'],
        linkLabel: 'Link',
        until: 'Viewable until {date}.',
        note: 'You can change the expiry or delete it from Lists in the menu.',
      },
      link: {
        copy: 'Copy link',
        copied: 'Link copied.',
        copyFailed: 'Couldn’t copy the link.',
        open: 'Open link',
      },
      add: {
        added: 'Added to the temporary list.',
      },
      remove: {
        button: 'Remove from this temporary list',
        confirmTitle: 'Remove from this temporary list?',
        confirmBody:
          '“{name}” will be removed from this temporary list. Its vote count and note will be deleted too. It stays in your saved places.',
        confirmBodyUnsaved: '“{name}” will be removed from this temporary list. Its vote count and note will be deleted too.',
        confirm: 'Remove',
        removed: 'Removed from the temporary list.',
      },
      view: {
        header: 'Temporary list on hareMa',
        saveAll: 'Save all',
        saveAllCount: 'Saves all places ({n}) to your “Want to go”.',
        saveAllLogin: 'You need to log in. This list’s notes aren’t saved.',
        vote: 'Vote',
        voteNote: 'Choose one place to vote for. You don’t need to log in.',
        // Count-neutral so it reads right for 1 and for more (web uses next-intl, iPhone uses a plain fill; no ICU plural on iPhone). harema#405
        votes: 'Votes: {n}',
        voters: 'Voters: {names}',
      },
      // Voting (no login; one vote per nickname). Same keys as ja. “Vote” is view.vote; “Cancel” is common.cancel.
      vote: {
        nicknameLabel: 'Nickname',
        nicknamePlaceholder: 'e.g. Sam',
        nicknameHelp: ['Enter 1–15 characters.', 'Leading and trailing spaces are removed.'],
        info: 'Your nickname and the place you voted for are shown to anyone who opens the link and to the creator of the temporary list. Enter the same nickname as before to change or withdraw your vote.',
        next: 'Next',
        failed: 'Something went wrong. Please try again.',
        pickHint: 'Choose one place to vote for.',
        voted: 'Vote recorded.',
        used: '“{name}” has already voted for place {n}. If that’s you, you can change or withdraw your vote. If it’s someone else, enter a different nickname.',
        toChange: 'Change my vote',
        undo: 'Withdraw my vote',
        changeHint: 'Choose the new place you want to vote for.',
        changeConfirmTitle: 'Change your vote?',
        changeConfirmBody: 'This changes the vote for “{name}” to the place you selected.',
        changeConfirm: 'Change',
        changed: 'Vote changed.',
        cancelConfirmTitle: 'Withdraw your vote?',
        cancelConfirmBody: 'This withdraws the vote for “{name}”.',
        cancelConfirm: 'Withdraw',
        cancelled: 'Vote withdrawn.',
        full: 'This list has reached its limit of 100 voters, so new nicknames can’t vote. A nickname that has already voted can change or withdraw its vote.',
        fullToast: 'Couldn’t vote because the list has reached its limit of 100 voters.',
      },
      detail: {
        expiryChange: 'Change',
        expiryNote:
          'Counted from the date and time you created it ({created}), up to 90 days. Days since you created it: {days}. So you can choose {min}–90 days.',
        placesHeading: 'Places, votes, and notes',
        noMemo: 'No note',
        deleteButton: 'Delete temporary list',
        memoSheetLabel: 'Note for this list',
        memoSheetHelp: 'Anyone who opens the link can see it. You can write up to 500 characters.',
        deleteConfirmTitle: 'Delete this temporary list?',
        deleteConfirmBody:
          '“{name}” will be deleted. Anyone who opens the link won’t be able to see it, and its vote counts will be deleted too. This can’t be undone. The places in it won’t be deleted and stay in your saved places.',
        deleteConfirmBodyMixed:
          '“{name}” will be deleted. Anyone who opens the link won’t be able to see it, and its vote counts will be deleted too. This can’t be undone. The places from your saved places won’t be deleted and stay in your saved places.',
        deleteConfirmBodyUnsavedOnly:
          '“{name}” will be deleted. Anyone who opens the link won’t be able to see it, and its vote counts will be deleted too. This can’t be undone.',
      },
      notice: {
        unavailableTitle: ['This list', 'isn’t available'],
        unavailableBody: 'It may have expired, or the person who created it may have deleted it.',
        gone: 'This list is no longer available.',
        expiryRange: 'Enter a number from {min} to 90.',
        importSaved: 'Saved to “Want to go”: {n}.',
        importAlready: 'Already saved, left as they are: {m}.',
        importAllSaved: 'All of these places are already saved.',
        expiryChanged: 'Expiry changed.',
        changeFailed: 'Couldn’t make the change.',
        changeFailedGone: 'This temporary list has expired or been deleted.',
      },
    },
    map: {
      searchPlaceholder: 'Search by name or area',
      searchClear: 'Clear search',
      currentLocation: 'Back to current location',
      searchSwitch: 'Include non-restaurant places',
      locationNote: '* The map will move. Saving isn’t available.',
      toast: {
        suggestionsBody: 'Couldn’t load suggestions.',
        suggestionsTail: 'Please wait a moment and search again.',
        detailsBody: 'Couldn’t open this place.',
        detailsTail: 'Please wait a moment and select it again.',
      },
      mapsLoadFail: {
        title: 'Couldn’t display the map',
        body: 'Please wait a moment and reload.',
      },
      offline: {
        title: 'No network connection',
        body: 'Check your connection and try again.',
      },
      locationBanner: {
        // 句は inline-block の span で描くので、行末の通常の空白は捨てられる。句の間の空白は U+00A0 にしてある
        denied: ['Location is off.', 'To show where you are, ', 'allow it in your device settings.'],
        retry: 'Allowed it? Try again',
        reloadHint: ['If nothing changes, ', 'reload the page.'],
      },
    },
    onboarding: {
      heading: 'Choose a username',
      lede: ['Only you can see this name.', 'You can change it anytime.'],
      placeholder: 'e.g. Sora',
      help: '1–15 characters. Letters, numbers, symbols, and emoji are OK. Spaces at the start and end are removed.',
      submit: 'Sign up',
      abortLabel: 'Cancel sign-up',
      abortNote: 'If you cancel, you won’t be registered.',
      abortError: ['Couldn’t cancel.', 'Please wait a moment and try again.'],
    },
  },
  mobile: {
    drawer: {
      // 所有者の決定 2026-11-22 00:12 JST・harema#150: ja と同じ「言語 / Language」(どちらの言語の画面でも同じ字)。日本語の字が入るので、辞書のテストの除外に名指ししてある。
      itemLanguage: '言語 / Language',
      // 言語の行を押すと出す知らせ(harema#150)。文は仮(所有者の決定カードの答え待ち)。副ボタンは `web.common.cancel`。
      languageDialogTitle: 'Change language',
      languageDialogBody: ['When you change the language in Settings, hareMa closes.', 'Open it again to see the new language.'],
      languageDialogOpen: 'Open Settings',
    },
    login: {
      // 本人のログアウト・退会が済んだ後のログイン画面の知らせ(ja の注釈のとおり web の LP の知らせと同じ文の区切り)。英語は web の LP に無いので、この画面の言い回し(「Log out」「Delete account」)に合わせた。1 つ目の末尾の空白は `withdrawBody` と同じつなぎ方。
      logoutDone: ['You have logged out.'],
      withdrawDone: ['Your account has been deleted. ', 'Thank you for using hareMa.'],
    },
    map: {
      // 前に `web.map.locationBanner.reloadHint[0]`(「If nothing changes, 」)が付くので小文字で始める。
      retryHintSettings: 'check your device settings.',
    },
    share: {
      header: 'Save to hareMa',
      loginHeading: 'Log in to continue.',
      loginBody: ['Open hareMa and log in,', 'and you can finish saving this share.'],
      loginOpen: 'Open hareMa',
      onboardingHeading: 'Sign-up isn’t finished.',
      onboardingBody: ['Open hareMa and finish signing up,', 'and you can finish saving this share.'],
      consentHeading: 'Agree to continue.',
      consentBody: [
        'We’ve updated our Terms and Privacy Policy.',
        'Open hareMa and agree,',
        'and you can finish adding this place to your temporary list.',
      ],
    },
  },
} satisfies Messages
