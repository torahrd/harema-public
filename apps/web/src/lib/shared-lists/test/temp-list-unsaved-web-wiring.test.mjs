// T-W7〜T-W12・T-W8b・T-W9b・T-W9c・T-W12b: 一時リストに保存していない店を入れる web の画面の配線(単位 temp-list-unsaved・ソースの文字を読む)。
// 画面の描画そのものは、画面の検査(commands.screen)と Mac の確かめ。ここは「入口は searchOpen が真の時だけ」「Maps を import する画面を分ける」
// 「下書きは本人の sub で照らす・ログアウト・退会で捨てる」「入れる道は新しい items の形」を、文字で釘打ちする。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(`../../../app/${p}`, import.meta.url), 'utf8'))
const readLib = (p) => stripComments(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))

const listsScreen = read('lists/lists-screen.tsx')
const host = read('lists/shared/create-sheet-host.tsx')
const createSheet = read('lists/shared/create-sheet.tsx')
const addRows = read('lists/shared/place-add-rows.tsx')
const searchSheet = read('lists/shared/search-place-sheet.tsx')
const detail = read('lists/shared/shared-detail-screen.tsx')
const savedScreen = read('saved/saved-list-screen.tsx')
const bulkBar = read('lists/bulk-bar.tsx')
const listSheet = read('lists/list-sheet.tsx')
const saveSheet = read('map/save-sheet.tsx')
const mapScreen = read('map/map-screen.tsx')
const suggestions = read('map/search-suggestions.tsx')
const listsPage = read('(app)/lists/page.tsx')
const savedPage = read('(app)/saved/page.tsx')
const detailPage = read('(app)/lists/shared/[id]/page.tsx')
const mapPage = read('(app)/map/page.tsx')
const drawer = read('account/drawer.tsx')
const consentDialog = read('map/consent-notice-dialog.tsx')
const withdraw = read('account/withdraw-dialog.tsx')
const useDraft = readLib('use-create-draft.ts')

/** `needle` の最初の位置(無ければ失敗)。順の照合に使う。 */
function at(src, needle) {
  const index = typeof needle === 'string' ? src.indexOf(needle) : src.search(needle)
  assert.ok(index >= 0, `見つからない: ${needle}`)
  return index
}

describe('T-W8 「リスト」の画面: 作る行は searchOpen が真の時だけ', () => {
  it('searchOpen は sharedLists.open かつ sharedLists.searchOpen', () => {
    assert.match(listsScreen, /const searchOpen = sharedLists\.open && sharedLists\.searchOpen/)
  })
  it('段は「門が真なら 0 個でも・偽なら 1 個以上の時だけ」(偽の 0 個は今の画面のまま段ごと出さない)', () => {
    assert.match(listsScreen, /\{sharedLists\.open && \(searchOpen \|\| sharedLists\.lists\.length > 0\) && \(/)
  })
  it('作る行(shared-create-row)は searchOpen の枝の中で、見出しの直下・一時リストの行の map より前', () => {
    assert.match(listsScreen, /\{searchOpen && \(\s*<button\s+type="button"\s+data-testid="shared-create-row"/)
    const title = at(listsScreen, "shared('title')")
    const row = at(listsScreen, 'data-testid="shared-create-row"')
    const rows = at(listsScreen, 'sharedLists.lists.map(')
    assert.ok(title < row && row < rows)
  })
  it('行の値は「+ 新しいリスト」の行と同じ ROW_STYLE・左に幅 28 の「+」・文は create.button', () => {
    const slice = listsScreen.slice(at(listsScreen, 'data-testid="shared-create-row"'), at(listsScreen, 'sharedLists.lists.map('))
    assert.match(slice, /\.\.\.ROW_STYLE/)
    assert.match(slice, /width: 28, textAlign: 'center'/)
    assert.match(slice, /\{shared\('create\.button'\)\}/)
  })
  it('押した時: 2 個ある時は startCreateOutcome が limit でシートを開かず shared-count-limit の知らせ。そうでなければ前の下書きを捨てて新しく置く', () => {
    const fn = listsScreen.slice(at(listsScreen, 'const startCreate = () => {'), at(listsScreen, 'return (\n    <FullViewportShell>'))
    assert.match(fn, /startCreateOutcome\(sharedLists\.lists\.length\) === 'limit'/)
    assert.match(fn, /toast\.show\('shared-count-limit'\)/)
    const limit = at(fn, "toast.show('shared-count-limit')")
    assert.ok(at(fn, 'discardCreateDraft()') > limit)
    assert.ok(at(fn, 'putCreateDraft(userId, newCreateDraft())') > at(fn, 'discardCreateDraft()'))
  })
})

describe('T-W8b 作るシートの置き場(create-sheet-host)と、Maps を import しない「リスト」の画面', () => {
  it('lists-screen.tsx は Maps・Places を import せず、置き場(CreateSheetHost)だけを呼ぶ', () => {
    assert.doesNotMatch(listsScreen, /APIProvider|useMapsLibrary|@vis\.gl|places\//)
    assert.match(listsScreen, /import \{ CreateSheetHost \} from '\.\/shared\/create-sheet-host'/)
  })
  it('置き場は、最初の描画の後・searchOpen が真・開く印がある時だけ描く', () => {
    assert.match(listsScreen, /\{isClient && searchOpen && createSheet !== null && \(\s*<CreateSheetHost/)
    assert.match(listsScreen, /const isClient = useIsClient\(\)/)
  })
  it('置き場は APIProvider を 1 つだけ持ち、言語は useLocale()・region は JP', () => {
    assert.equal((host.match(/<APIProvider\s/g) ?? []).length, 1)
    assert.match(host, /const locale = useLocale\(\)/)
    assert.match(host, /<APIProvider apiKey=\{clientEnv\.googleMapsApiKey\} language=\{locale\} region="JP">/)
  })
  it('置き場は本人の sub(userId)で下書きを読み、作った・閉じた時に捨てる。作る途中でなければ何も描かない', () => {
    assert.match(host, /readCreateDraft\(userId\)/)
    assert.match(host, /if \(draft === null \|\| draft\.mode !== 'create'\) return null/)
    assert.match(host, /discardCreateDraft\(\)\s*onClosed\(outcome\)/)
  })
  it('「保存した店から選ぶ」は入力を下書きに置いて /saved?pick=create へ行く。検索の 1 店は withUnsavedPlace で足す(20 店まで)', () => {
    assert.match(host, /putCreateDraft\(userId, \{ \.\.\.draft, name: fields\.name, days: fields\.days, memos: \{ \.\.\.fields\.memos \} \}\)\s*router\.push\(pickHref\('create'\)\)/)
    assert.match(host, /withUnsavedPlace\(draft\.items, googlePlaceId\)/)
    assert.match(host, /itemsOverLimit\(next\.items\)/)
    assert.match(host, /onToast\('shared-places-limit'\)/)
  })
})

describe('T-W11 作成するシートが開くのは、帯が付けた印がある時だけ', () => {
  it('lists の page は ?sheet の印(hasSheetMark)だけで openCreateSheet を決め、画面は印があれば初めから開く', () => {
    assert.match(listsPage, /openCreateSheet=\{hasSheetMark\(params\.sheet\)\}/)
    assert.match(listsScreen, /useState<\{ key: number \} \| null>\(openCreateSheet \? \{ key: 0 \} : null\)/)
  })
  it('印を付けるのは選ぶ形の帯(sheetReturnHref)だけ。置き場は下書きがあるだけでは開かない(画面の状態 createSheet が要る)', () => {
    assert.match(savedScreen, /router\.push\(sheetReturnHref\(\)\)/)
    assert.doesNotMatch(listsScreen, /readCreateDraft|useCreateDraft/)
  })
})

describe('T-W11 下書きは本人の sub で照らして読み、ログアウト・退会・「同意しないでログアウト」で捨てる', () => {
  it('置き場・選ぶ形の画面・詳細・保存のシートは、検証済みの本人(user.id)を渡して読み書きする', () => {
    for (const [name, page] of [
      ['lists', listsPage],
      ['saved', savedPage],
      ['detail', detailPage],
      ['map', mapPage],
    ]) {
      assert.match(page, /userId=\{user\.id\}/, `${name} の page が userId を渡す`)
      assert.match(page, /getVerifiedUser\(\)/, `${name} の page は検証済みの本人から取る`)
    }
    assert.match(host, /readCreateDraft\(userId\)/)
    assert.match(useDraft, /parseCreateDraft\(raw, userId\)/)
    assert.doesNotMatch(useDraft, /sessionStorage|JSON\.parse/, '照らしは create-draft.ts の parseCreateDraft に 1 つだけ置く')
  })
  it('create-draft.ts の読みは、置いた sub が今の本人と違えば捨てる(B21: この比較を外すと落ちる)', () => {
    const lib = readLib('create-draft.ts')
    assert.match(lib, /parsed\.data\.sub !== sub/)
    assert.match(lib, /if \(draft === null\) discardCreateDraft\(getStorage\)/)
  })
  it('ログアウト(drawer)は印を置く直後に discardCreateDraft()', () => {
    assert.match(drawer, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(drawer, /markLpNotice\('logout'\)[\s\S]{0,200}?discardCreateDraft\(\)/)
  })
  it('「同意しないでログアウト」(consent-notice-dialog)も discardCreateDraft()', () => {
    assert.match(consentDialog, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(consentDialog, /markLpNotice\('logout'\)[\s\S]{0,200}?discardCreateDraft\(\)/)
  })
  it('退会(withdraw-dialog)は done の枝で discardCreateDraft()(router.replace の後・return の前)', () => {
    assert.match(withdraw, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(withdraw, /outcome\.kind === 'done'\) \{[\s\S]*?router\.replace\('\/'\)\s*discardCreateDraft\(\)\s*return/)
    assert.equal(withdraw.split('discardCreateDraft()').length - 1, 1)
  })
})

describe('T-W9 作成するシート・詳細の 2 行は searchOpen(addRows)が真の時だけ', () => {
  it('2 行(PlaceAddRows)は pickSaved・searchAdd の 2 つで、ROW_STYLE・幅 28 の「+」・文は create.pickSaved / create.searchAdd', () => {
    assert.match(addRows, /testId: 'shared-add-pick-saved', label: t\('pickSaved'\)/)
    assert.match(addRows, /testId: 'shared-add-search', label: t\('searchAdd'\)/)
    assert.match(addRows, /\.\.\.ROW_STYLE/)
    assert.match(addRows, /width: 28, textAlign: 'center'/)
  })
  it('作成するシートは addRows を渡された時だけ 2 行を描く', () => {
    assert.match(createSheet, /\{addRows !== undefined && \(\s*<PlaceAddRows/)
  })
  it('作成するシートの呼び手: 「リスト」の画面の置き場は常に渡す(searchOpen の時だけ置き場が出る)。保存した店の一覧は searchOpen の時だけ渡す', () => {
    assert.match(host, /addRows=\{\{ onPickSaved: pickSaved, onSearch: \(\) => setSearching\(true\) \}\}/)
    assert.match(savedScreen, /addRows=\{\s*sharedLists\.searchOpen\s*\?/)
  })
  it('詳細は searchOpen が真の時だけ 2 行を描く。「保存した店から選ぶ」は前の下書きを捨てて足す途中の下書き(newAddDraft)を置き /saved?pick=add へ', () => {
    assert.match(detail, /\{searchOpen && <PlaceAddRows /)
    const fn = detail.slice(at(detail, 'const pickSaved = () => {'), at(detail, 'const addSearchedPlace'))
    assert.match(fn, /discardCreateDraft\(\)\s*putCreateDraft\(userId, newAddDraft\(detail\.id\)\)\s*router\.push\(pickHref\('add'\)\)/)
  })
  it('page は searchOpen を読み(門が偽・読みの失敗は偽)、詳細へ渡す', () => {
    assert.match(detailPage, /readSharedListsSearchOpen/)
    assert.match(detailPage, /searchOpen=\{/)
  })
})

describe('T-W9b 確かめの文は店の種類で決める(removeConfirmKey・deleteConfirmKey)', () => {
  it('詳細の削除の確かめは deleteConfirmKey(countPlaceKinds(店))・店を外す確かめは removeConfirmKey(店)', () => {
    assert.match(detail, /t\(deleteConfirmKey\(countPlaceKinds\(detail\.places\)\), \{ name: detail\.name \}\)/)
    assert.match(detail, /t\(removeConfirmKey\(place\), \{ name: title \}\)/)
  })
})

describe('T-W9c Google のロゴは保存していない店がある時だけ、店の段の後・2 行の前', () => {
  it('作成するシート: hasUnsaved の時だけ GoogleAttribution を、店の map の後・PlaceAddRows の前に置く', () => {
    assert.match(createSheet, /\{hasUnsaved && <GoogleAttribution \/>\}/)
    assert.ok(at(createSheet, 'createDraftItemKey(item)') < at(createSheet, '{hasUnsaved && <GoogleAttribution />}'))
    assert.ok(at(createSheet, '{hasUnsaved && <GoogleAttribution />}') < at(createSheet, '<PlaceAddRows'))
  })
  it('詳細: savedPlaceId が null の店(保存していない店)がある時だけ。2 行の前', () => {
    assert.match(detail, /const hasUnsaved = detail\.places\.some\(\(place\) => place\.savedPlaceId === null\)/)
    assert.match(detail, /\{hasUnsaved && <GoogleAttribution \/>\}/)
    assert.ok(at(detail, '{hasUnsaved && <GoogleAttribution />}') < at(detail, '{searchOpen && <PlaceAddRows'))
  })
})

describe('T-W10 「店を検索して入れる」のシート', () => {
  it('器は SheetFrame・題は create.searchAdd', () => {
    assert.match(searchSheet, /<SheetFrame zBase=\{zBase\} title=\{t\('searchAdd'\)\} holdBaseline onClosed=\{onClosed\}>/)
    assert.match(searchSheet, /useTranslations\('web\.sharedList\.create'\)/)
  })
  it('候補は飲食店だけ(mode="store"・onModeChange を渡さない = スイッチ無し)で、Google のロゴを候補の枠の最後の行(footer)に置く', () => {
    assert.match(searchSheet, /<SearchSuggestions\s+mode="store"/)
    assert.doesNotMatch(searchSheet, /onModeChange/)
    assert.match(searchSheet, /footer=\{<GoogleAttribution \/>\}/)
  })
  it('候補を選ぶと 1 店だけ渡して閉じる(セッションの札を捨ててから onSelect・api.close())。店の詳しい項目は取らない', () => {
    assert.match(searchSheet, /discardSessionToken\(\)\s*onSelect\(item\.placeId\)\s*api\.close\(\)/)
    assert.doesNotMatch(searchSheet, /fetchFields|fetchPlaceDetails|details-cache/)
  })
  it('範囲は web の既定の中心・失敗は onError(知らせは呼ぶ側)', () => {
    assert.match(searchSheet, /getLocationBias = useCallback\(\(\) => DEFAULT_MAP_CENTER, \[\]\)/)
    assert.match(searchSheet, /onError,\s*\}\)/)
  })
  it('候補の枠(SearchSuggestions)の footer は、行がある時だけ最後に出る', () => {
    assert.match(suggestions, /footer\?: React\.ReactNode/)
    assert.match(suggestions, /data-testid="suggestions-footer"/)
  })
})

describe('T-W11 保存した店の一覧の選ぶ形(帯・チェックの持ち回り・新しい入力の形)', () => {
  it('帯は選ぶ形(pickActive)なら PickBar 1 つ・そうでなければ今の BulkBar(listsOpen の時だけ)', () => {
    assert.match(savedScreen, /\{listsOpen && pickActive && pickMode !== null && \(\s*<PickBar/)
    assert.match(savedScreen, /\{listsOpen && selecting && \(\s*<BulkBar/)
  })
  it('PickBar のボタンは pickBarButton(mode, 件数)の鍵・押せるかで描く(1 つだけ)', () => {
    assert.match(bulkBar, /const button = pickBarButton\(mode, checkedCount\)/)
    assert.match(bulkBar, /shared\(button\.key, \{ n: button\.n \?\? 0 \}\)/)
    assert.match(bulkBar, /data-testid="pick-bar-button"/)
    assert.match(bulkBar, /const BAR_STYLE/)
    assert.equal((bulkBar.match(/style=\{BAR_STYLE\}/g) ?? []).length, 2, 'BulkBar と PickBar が同じ BAR_STYLE')
  })
  it('タブ・札を替えても、選ぶ形の間はチェックを外さない(それ以外は今のまま外す)', () => {
    assert.match(savedScreen, /if \(!pickActive\) setCheckedIds\(\[\]\)/)
    assert.equal((savedScreen.match(/if \(!pickActive\) setCheckedIds\(\[\]\)/g) ?? []).length, 2, 'selectStatus と selectList')
  })
  it('選ぶ形の印(?pick)は、読み込みの時だけ(page が parsePickParam・門が真の時だけ)。タブを替えても URL に残す', () => {
    assert.match(savedPage, /initialPick = sharedLists\.open && sharedLists\.searchOpen \? parsePickParam\(params\.pick\) : null/)
    assert.match(savedScreen, /const pickParam = new URLSearchParams\(window\.location\.search\)\.get\(PICK_PARAM\)/)
  })
  it('作る途中の帯: 上限を超えたら shared-places-limit・下書きに店を置いて、別の画面から来たなら /lists?sheet=create へ・この画面の中ならシートを開く', () => {
    const fn = savedScreen.slice(at(savedScreen, 'const pressPickBar = useCallback'), at(savedScreen, 'const cancelPick'))
    assert.match(fn, /itemsAfterPick\(draft\.items, checkedRows\)/)
    assert.match(fn, /const next = \{ \.\.\.draft, items, memos: memosForItems\(items, draft\.memos\) \}/)
    assert.match(fn, /itemsOverLimit\(items\)[\s\S]*?showToast\('shared-places-limit'\)/)
    assert.match(fn, /putCreateDraft\(userId, next\)/)
    assert.match(fn, /router\.push\(sheetReturnHref\(\)\)/)
    assert.match(fn, /setSharedSheet\(\{/)
  })
  it('足す途中の帯: チェックの保存した店を addSharedListPlaces で入れ、成功したら下書きを捨てて詳細へ戻る', () => {
    const fn = savedScreen.slice(at(savedScreen, 'const pressPickBar = useCallback'), at(savedScreen, 'const cancelPick'))
    assert.match(fn, /addCheckedToSharedList\(draft\.sharedListId\)[\s\S]*?discardCreateDraft\(\)\s*markSharedAddedNotice\(draft\.sharedListId\)\s*router\.push\(detailHref\(draft\.sharedListId\)\)/)
  })
  it('足す途中の帯: 入れた後に詳細で「一時リストに入れました。」(今の shared-added)を出す。合図は入れた時だけ置き、詳細が読んで出す(失敗・キャンセルでは置かない)', () => {
    const bar = savedScreen.slice(at(savedScreen, 'const pressPickBar = useCallback'), at(savedScreen, 'const cancelPick'))
    // 合図は、入れて成功した枝(addCheckedToSharedList が真)の中だけ。作る途中の枝・キャンセルには無い。
    assert.equal(bar.match(/markSharedAddedNotice\(/g)?.length, 1)
    assert.ok(at(bar, 'markSharedAddedNotice(') > at(bar, 'if (await addCheckedToSharedList(draft.sharedListId))'))
    const cancel = savedScreen.slice(at(savedScreen, 'const cancelPick'), at(savedScreen, 'const changeStatus'))
    assert.doesNotMatch(cancel, /markSharedAddedNotice/)
    // 詳細: 同じ一覧の ID の合図を読み、今の知らせの部品・今の変種(shared-added)で出す。新しい文・部品は足さない。
    assert.match(detail, /useEffect\(\(\) => \{\s*if \(takeSharedAddedNotice\(detail\.id\)\) show\('shared-added'\)\s*\}, \[detail\.id, show\]\)/)
    assert.match(detail, /<SharedToastSlot /)
  })
  it('キャンセルは下書きを捨て、詳細から来た時は詳細へ・「リスト」から来た時は /lists へ戻る', () => {
    const fn = savedScreen.slice(at(savedScreen, 'const cancelPick'), at(savedScreen, 'const changeStatus'))
    assert.match(fn, /discardCreateDraft\(\)/)
    assert.match(fn, /router\.push\(pickMode === 'add' && sharedListId !== undefined \? detailHref\(sharedListId\) : '\/lists'\)/)
  })
  it('古い入力の形(savedPlaceIds)は使わず、新しい items(saved)で入れる', () => {
    const add = savedScreen.slice(at(savedScreen, 'const addCheckedToSharedList'), at(savedScreen, 'const applySharedAdd'))
    assert.doesNotMatch(add, /savedPlaceIds/)
    assert.match(savedScreen, /items: checkedIds\.map\(\(savedPlaceId\) => \(\{ kind: 'saved' as const, savedPlaceId \}\)\)/)
    assert.match(createSheet, /createSharedList\(\{\s*name,\s*days,\s*items: toCreateInputItems\(items, memos\),\s*\}\)/)
    assert.match(createSheet, /items: toCreateInputItems\(items, memos\)/)
  })
  it('「作成する」は店が 0 件では押せない(canSubmit が items.length > 0 を要る)', () => {
    assert.match(createSheet, /const canSubmit = nameValid && days !== null && items\.length > 0 && !busy/)
  })
})

describe('T-W7 保存していない店を含めて作る・足す時は、お知らせ → 同意 → 作成の確かめの窓', () => {
  it('作成するシート: needsConsentNotice が真ならお知らせを先に出し、同意(onAgreed)の後に作成の確かめの窓(step consent)へ進む', () => {
    const fn = createSheet.slice(at(createSheet, 'const goToConsent = () => {'), at(createSheet, 'return (\n    <SheetFrame'))
    assert.match(fn, /needsConsentNotice\(\{ hasUnsaved, noticeDue: consentNotice !== null, agreed: noticeAgreed \}\)[\s\S]*?setNoticeOpen\(true\)\s*return/)
    assert.ok(at(fn, 'setNoticeOpen(true)') < at(fn, "setStep('consent')"))
    assert.match(createSheet, /<ConsentNoticeDialog\s+notice=\{consentNotice\}\s+onAgreed=\{\(\) => \{\s*setNoticeAgreed\(true\)\s*setNoticeOpen\(false\)\s*setChecked\(false\)\s*setStep\('consent'\)/)
  })
  it('作る時に同意が要ると返ったら(consent_required)、お知らせを出し直す', () => {
    assert.match(createSheet, /result\.reason === 'consent_required' && consentNotice !== null[\s\S]*?setNoticeAgreed\(false\)\s*setNoticeOpen\(true\)/)
  })
  it('お知らせは地図の今の部品(ConsentNoticeDialog)で、同意は agreeToCurrentRevision(部品の中)に 1 つ', () => {
    const dialog = read('map/consent-notice-dialog.tsx')
    assert.match(dialog, /agreeToCurrentRevision\(\)/)
    assert.doesNotMatch(createSheet + detail, /agreeToCurrentRevision/)
  })
  it('詳細の検索: 保存していない店を入れる前にお知らせ(pendingAdd)→ 同意の後にそのまま入れる。既に在る店は入れず閉じる', () => {
    const fn = detail.slice(at(detail, 'const selectSearchedPlace'), at(detail, 'const confirmDelete'))
    assert.match(fn, /detail\.places\.some\(\(place\) => place\.googlePlaceId === googlePlaceId\)\) return/)
    assert.match(fn, /needsConsentNotice\(\{ hasUnsaved: true, noticeDue: consentNotice !== null, agreed: noticeAgreed \}\)[\s\S]*?setPendingAdd\(googlePlaceId\)/)
    assert.match(detail, /setNoticeAgreed\(true\)\s*setPendingAdd\(null\)\s*void addSearchedPlace\(googlePlaceId\)/)
  })
  it('保存した店だけを入れる道(選ぶ形の帯・一括の入れる)にはお知らせを足さない(今のまま)', () => {
    assert.doesNotMatch(savedScreen.slice(at(savedScreen, 'const addCheckedToSharedList'), at(savedScreen, 'const applySharedAdd')), /ConsentNotice/)
  })
  it('お知らせの内容は page がサーバで作って渡す(buildConsentNoticeContent)', () => {
    for (const page of [listsPage, savedPage, detailPage]) {
      assert.match(page, /buildConsentNoticeContent\(/)
      assert.match(page, /consentNotice=\{/)
    }
  })
})

describe('T-W12 共有から開いた保存のシートの「一時リストに入れる」', () => {
  it('出るのは sharedEntry が渡され・共有から来た(initialSourceText)・新しい店(create)・解決済みの時だけ', () => {
    assert.match(saveSheet, /const showSharedEntry = sharedEntry !== undefined && initialSourceText != null && !resolving && mode === 'create'/)
  })
  it('ボタン(save-to-shared)は「保存する」の下・「削除する」の前、注記(save-to-shared-note)はそのすぐ下で share.notSaved', () => {
    const save = at(saveSheet, '</button>', ) // 先頭の確認ではなく順だけ見る
    assert.ok(save >= 0)
    const button = at(saveSheet, 'data-testid="save-to-shared"')
    const note = at(saveSheet, 'data-testid="save-to-shared-note"')
    const del = at(saveSheet, "{mode === 'edit' && (\n            <button")
    assert.ok(button < note && note < del)
    assert.match(saveSheet, /marginTop: 10/)
    assert.match(saveSheet, /margin: '7px 0 0', \.\.\.META, color: 'var\(--akane-text\)', paddingLeft: '1em'/)
    assert.match(saveSheet, /\{sharedT\('share\.notSaved'\)\}/)
    assert.match(saveSheet, /\{sharedT\('pick\.addToList'\)\}/)
  })
  it('地図の画面が sharedEntry を渡すのは、門が真(open かつ searchOpen)の時だけ。偽なら今のまま', () => {
    assert.match(mapScreen, /sharedLists\.open && sharedLists\.searchOpen\s*\? \{ lists: sharedLists\.lists, userId, onAdded: handleSharedAdded \}\s*: undefined/)
    assert.match(mapPage, /readSharedListsState\(supabase, listsOpen\)/)
  })
  it('入れる先を選ぶシートは一時リストだけ(sharedOnly)。「+ 一時リストを作成する」の行は onCreateShared', () => {
    assert.match(saveSheet, /sharedOnly\s+sharedLists=\{sharedEntry\.lists\}\s+onApplyShared=\{\(list\) => void addToSharedList\(list\)\}\s+onCreateShared=\{startSharedCreate\}/)
    assert.match(listSheet, /\{!sharedOnly && lists\.map\(/)
    assert.match(listSheet, /data-testid="shared-sheet-create-row"/)
  })
  it('作る行: 2 個ある時は shared-count-limit の知らせ。そうでなければこの店(保存していない店)を持った下書きで /saved?pick=create へ', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const startSharedCreate = () => {'), at(saveSheet, 'const handleSave'))
    assert.match(fn, /startCreateOutcome\(sharedEntry\.lists\.length\) === 'limit'[\s\S]*?sharedToast\.show\('shared-count-limit'\)\s*return/)
    assert.match(fn, /discardCreateDraft\(\)\s*putCreateDraft\(sharedEntry\.userId, newCreateDraft\(\[\{ kind: 'unsaved', googlePlaceId: context\.googlePlaceId \}\]\)\)\s*router\.push\(pickHref\('create'\)\)/)
  })
})

describe('T-W12b 一時リストの行を押す: 保存せずに入れ、2 つのシートを閉じ、地図で shared-added の知らせ', () => {
  it('入れるのは addSharedListPlaces の items に unsaved の 1 店(saved_places に書かない・savePlace を呼ばない)', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const addToSharedList = async'), at(saveSheet, 'const startSharedCreate'))
    assert.match(fn, /addSharedListPlaces\(\{\s*sharedListId: list\.id,\s*items: \[\{ kind: 'unsaved', googlePlaceId: context\.googlePlaceId \}\],\s*\}\)/)
    assert.doesNotMatch(fn, /savePlace\(/)
  })
  it('成功したら outcome を shared にして閉じる(beginClose)・未ログインは markSessionNotice の後に /login・失敗は知らせ', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const addToSharedList = async'), at(saveSheet, 'const startSharedCreate'))
    assert.match(fn, /outcomeRef\.current = 'shared'\s*beginClose\(\)/)
    assert.match(fn, /markSessionNotice\(\)\s*router\.replace\('\/login'\)/)
    assert.match(fn, /sharedToast\.show\(/)
  })
  it('consent_required は知らせを出さず router.refresh() で頁を読み直し(地図を開いた時のお知らせに任せる)、shared-error にしない', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const addToSharedList = async'), at(saveSheet, 'const startSharedCreate'))
    assert.match(fn, /result\.reason === 'consent_required'\) \{\s*router\.refresh\(\)\s*return\s*\}\s*sharedToast\.show\(/)
  })
  it('読み直しでお知らせが null → 有になった時、地図の画面が開き直す(useState の初期値だけに頼らない・effect で setState しない)', () => {
    assert.match(
      mapScreen,
      /const hasConsentNotice = consentNotice !== null\s*const \[prevHasConsentNotice, setPrevHasConsentNotice\] = useState\(hasConsentNotice\)\s*if \(hasConsentNotice !== prevHasConsentNotice\) \{\s*setPrevHasConsentNotice\(hasConsentNotice\)\s*if \(hasConsentNotice\) setConsentOpen\(true\)\s*\}/,
    )
  })
  it('閉じ終えたら onAdded を呼び、地図は shared-added の知らせを出す(保存していないので地図は描き直さない)', () => {
    assert.match(saveSheet, /onAddedRef\.current\?\.\(\)/)
    assert.match(mapScreen, /const handleSharedAdded = useCallback\(\(\) => \{\s*setSource\(sourceOnCloseSheet\)\s*setSheetContext\(null\)\s*showToast\('shared-added'\)/)
  })
  it('知らせの部品(SharedToast)を地図の知らせの枠に出す', () => {
    assert.match(mapScreen, /isSharedToastVariant\(toast\.variant\) \? \(\s*<SharedToast variant=\{toast\.variant\}/)
  })
})
