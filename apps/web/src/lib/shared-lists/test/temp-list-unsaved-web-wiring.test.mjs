// 前の画面に残る「一時リストに入れる」の配線(保存した店の一覧・共有から開いた保存のシート)と、下書きを捨てる所(ソースの文字を読む)。
// 作る・足す・送る画面は、メモのアプリの `src/app/memo/temp/` に在る(テストは `src/app/memo/temp/test/`)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(`../../../app/${p}`, import.meta.url), 'utf8'))
const readLib = (p) => stripComments(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))

const savedScreen = read('saved/saved-list-screen.tsx')
const listSheet = read('lists/list-sheet.tsx')
const saveSheet = read('map/save-sheet.tsx')
const mapScreen = read('map/map-screen.tsx')
const mapPage = read('(app)/map/page.tsx')
const logout = read('account/use-logout.ts')
const consentDialog = read('map/consent-notice-dialog.tsx')
const withdraw = read('account/withdraw-dialog.tsx')

/** `needle` の最初の位置(無ければ失敗)。順の照合に使う。 */
function at(src, needle) {
  const index = typeof needle === 'string' ? src.indexOf(needle) : src.search(needle)
  assert.ok(index >= 0, `見つからない: ${needle}`)
  return index
}

describe('T-W11 下書きは本人の sub で照らして読み、ログアウト・退会・「同意しないでログアウト」で捨てる', () => {
  it('地図の頁は、検証済みの本人(user.id)を保存のシートへ渡す', () => {
    assert.match(mapPage, /userId=\{user\.id\}/)
    assert.match(mapPage, /getVerifiedUser\(\)/)
  })
  it('create-draft.ts の読みは、置いた sub が今の本人と違えば捨てる(B21: この比較を外すと落ちる)', () => {
    const lib = readLib('create-draft.ts')
    assert.match(lib, /parsed\.data\.sub !== sub/)
    assert.match(lib, /if \(draft === null\) discardCreateDraft\(getStorage\)/)
  })
  it('ログアウト(use-logout)は印を置く直後に discardCreateDraft()', () => {
    assert.match(logout, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(logout, /markLpNotice\('logout'\)[\s\S]{0,200}?discardCreateDraft\(\)/)
  })
  it('「同意しないでログアウト」(consent-notice-dialog)も discardCreateDraft()', () => {
    assert.match(consentDialog, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(consentDialog, /markLpNotice\('logout'\)[\s\S]{0,200}?discardCreateDraft\(\)/)
  })
  it('退会(withdraw-dialog)は done の枝で discardCreateDraft()(トップページへ移る前)', () => {
    assert.match(withdraw, /import \{ discardCreateDraft \} from '@\/lib\/shared-lists\/create-draft'/)
    assert.match(withdraw, /outcome\.kind === 'done'\) \{[\s\S]*?discardCreateDraft\(\)\s*leaveToTop\(\)\s*return/)
    assert.equal(withdraw.split('discardCreateDraft()').length - 1, 1)
  })
})

describe('保存した店の一覧の「リストに入れる」: 作った一時リストに、保存した店だけを入れる', () => {
  it('保存した店の形(items の saved)で入れ、店の名前を送らない。お知らせは足さない', () => {
    const add = savedScreen.slice(at(savedScreen, 'const addCheckedToSharedList'), at(savedScreen, 'const applySharedAdd'))
    assert.match(add, /items: checkedIds\.map\(\(savedPlaceId\) => \(\{ kind: 'saved' as const, savedPlaceId \}\)\)/)
    assert.doesNotMatch(add, /savedPlaceIds|shopName|ConsentNotice/)
  })
  it('一時リストの行は、門が開いている時だけ渡す', () => {
    assert.match(savedScreen, /sharedLists=\{sharedLists\.open \? sharedLists\.lists : \[\]\}/)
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
  it('作る行: 2 個ある時は shared-count-limit の知らせ。そうでなければこの店(保存していない店)を持った下書きで、メモのアプリの送る前の確かめへ', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const startSharedCreate = () => {'), at(saveSheet, 'const handleSave'))
    assert.match(fn, /isTempCountFull\(sharedEntry\.lists\.length\)\) \{\s*sharedToast\.show\('shared-count-limit'\)\s*return/)
    assert.match(fn, /newTempDraft\(null, \[tempItemFromGoogle\(context\.googlePlaceId, null\)\]\)/)
    assert.match(fn, /putCreateDraft\(sharedEntry\.userId, draft\)\s*router\.push\(sendHref\(\)\)/)
  })
  it('作る行: 同じタブに作る途中の下書きが在れば、上書きせずにこの店を足す。20 店なら shared-places-limit の知らせで止まる', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const startSharedCreate = () => {'), at(saveSheet, 'const handleSave'))
    assert.match(fn, /const \{ draft, result \} = joinTempDraft\(\s*readCreateDraft\(sharedEntry\.userId\),\s*newTempDraft\(/)
    assert.match(fn, /if \(result === 'limit'\) \{\s*sharedToast\.show\('shared-places-limit'\)\s*return\s*\}\s*putCreateDraft\(/)
  })
})

describe('T-W12b 一時リストの行を押す: 保存せずに入れ、2 つのシートを閉じ、地図で shared-added の知らせ', () => {
  it('入れるのは addSharedListPlaces の items に unsaved の 1 店(saved_places に書かない・savePlace を呼ばない)', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const addToSharedList = async'), at(saveSheet, 'const startSharedCreate'))
    assert.match(fn, /addSharedListPlaces\(\{\s*sharedListId: list\.id,\s*items: \[\{ kind: 'unsaved', googlePlaceId: context\.googlePlaceId \}\],\s*\}\)/)
    assert.doesNotMatch(fn, /savePlace\(/)
  })
  it('成功したら outcome を shared にして閉じる(beginClose)・未ログインは leaveToLogin()・失敗は知らせ', () => {
    const fn = saveSheet.slice(at(saveSheet, 'const addToSharedList = async'), at(saveSheet, 'const startSharedCreate'))
    assert.match(fn, /outcomeRef\.current = 'shared'\s*beginClose\(\)/)
    assert.match(fn, /leaveToLogin\(\)/)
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
