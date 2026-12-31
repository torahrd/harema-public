// 一時リストの web の画面(受け取った人の画面・入口)の配線のテスト(ソースの文字を読む。画面の描画そのものは W-6・W-7 とブラウザの確かめ)。
// 守る物: 見る画面の cookie・キャッシュ・検索・参照元・外のリンクの扱い(IMPL.md「画面の工程へのメモ」)・リンクの値(token)を一覧へ渡さない・
// 前の画面への参照が残っていない・入口は門が開いている時だけ。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const SRC = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path) => readFileSync(`${SRC}${path}`, 'utf8')

describe('見る画面(/s/[token])', () => {
  const page = read('app/(app)/s/[token]/page.tsx')
  const list = read('app/shared-list/guest-list.tsx')
  const shop = read('app/shared-list/guest-shop.tsx')
  const screen = read('app/shared-list/view-screen.tsx')

  it('要求ごとの描画・noindex・参照元は同じサイトだけ・メモと票を og に入れない', () => {
    assert.match(page, /export const dynamic = 'force-dynamic'/)
    assert.match(page, /robots = \{ index: false, follow: false, nocache: true \}/)
    assert.match(page, /referrer: 'same-origin'/)
    const meta = page.slice(page.indexOf('export async function generateMetadata'), page.indexOf('export default'))
    assert.doesNotMatch(meta, /\.memo|votes/)
  })

  it('cookie を読まない・書かない(`cookies` を import しない)。harema_session も読まない。読みは anon の client で token だけ', () => {
    const code = page.replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(code, /next\/headers|cookies\(|voter-cookie|readVoterFromStore|harema_voter/)
    assert.doesNotMatch(code, /harema_session|getVerifiedUser|createUserSupabase/)
    assert.match(code, /readSharedListView\(createAnonSupabase\(\), token\)/)
  })

  it('投票者(voters)を画面へ渡す。投票済みの印(voted)は渡さない', () => {
    assert.match(page, /voters: place\.voters/)
    assert.doesNotMatch(page, /place\.voted|voted:/)
  })

  it('地図の枠は、開いた 1 店だけに在り、referrerPolicy を渡す。鍵が無い・指せる物が無い時は枠を出さない', () => {
    assert.match(shop, /place\.embedSrc !== null && \(\s*<iframe [^>]*referrerPolicy=\{EMBED_REFERRER_POLICY\}/)
    assert.match(page, /apiKey && mapsHref !== null\s*\? buildEmbedSrc\(/)
    assert.doesNotMatch(list + screen, /<iframe|embedSrc=/)
    assert.equal(screen.split('<GuestShop').length - 1, 1)
    assert.match(screen, /\{opened !== undefined && \(\s*<section key=\{opened\.rowId\}/)
  })

  it('出典のリンクは http(s) だけ・rel に noopener noreferrer nofollow。名前・ジャンル・場所・メモ・投票者は bdi で、メモはリンクにしない', () => {
    assert.match(page, /source: place\.sourceUrl === null \? null : memoSourceLink\(place\.sourceUrl\)/)
    assert.match(shop, /href=\{source\.url\} target="_blank" rel="noopener noreferrer nofollow"/)
    for (const [source, text] of [
      [list, '<bdi>{name}</bdi>'],
      [list, '<bdi className="memo-name">{name}</bdi>'],
      [list, '<bdi className="memo-name">{place.genre}</bdi>'],
      [list, '<bdi className="memo-place-text">{area}</bdi>'],
      [list, '<bdi className="mt-memo">{memo}</bdi>'],
      [list, '<bdi className="mt-votes">'],
      [shop, '<bdi>{name}</bdi>'],
      [shop, '<bdi>{place.memo}</bdi>'],
    ]) {
      assert.ok(source.includes(text), text)
    }
    assert.doesNotMatch(list + shop + screen, /dangerouslySetInnerHTML/)
  })

  it('ニックネームの窓に、プライバシーポリシーへのリンクが在る。プライバシーポリシーから /licenses に届く(ja・en)', () => {
    assert.match(read('app/shared-list/vote-sheet.tsx'), /href=\{legalPath\(locale, 'privacy'\)\} target="_blank"/)
    const files = readdirSync(`${SRC}app/_public`, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
    assert.ok(files.some((f) => /licenses/.test(readFileSync(`${SRC}app/_public/${f}`, 'utf8'))), '公開の頁の枠に /licenses が在る')
  })
})

describe('前の画面が残っていない(T-10)', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/(^|\/)test\//.test(f))
  it('作成するシート・詳細・選ぶ形・前の知らせの合図への参照が 0 件', () => {
    const gone =
      /create-sheet|shared-detail-screen|search-place-sheet|place-add-rows|\/memo-field|vote-select-bar|voters-line|added-notice|use-create-draft|PickBar|pickHref|parsePickParam|sheetReturnHref|hasSheetMark/
    for (const file of files) assert.doesNotMatch(read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), gone, file)
  })
  it('前の道 /lists/shared/<id> は、形を確かめてから /memo?temp=<id> へ送るだけ', () => {
    const page = read('app/(app)/lists/shared/[id]/page.tsx')
    assert.match(page, /sharedListIdSchema\.safeParse/)
    assert.match(page, /if \(!parsed\.success\) notFound\(\)\s*redirect\(detailHref\(parsed\.data\)\)/)
    assert.doesNotMatch(page, /Supabase|token/)
    const linked = files.filter((file) => /['"`]\/lists\/shared\//.test(read(file).replace(/\/\*[\s\S]*?\*\//g, '')))
    assert.deepEqual(linked, [])
  })
  it('「保存した店」と「リスト」の画面に、一時リストの段と選ぶ形が無い(一括の「リストに入れる」の中の段は残る)', () => {
    assert.doesNotMatch(read('app/lists/lists-screen.tsx'), /sharedLists|shared-create-row/)
    assert.doesNotMatch(read('app/lists/bulk-bar.tsx'), /onShare/)
    assert.match(read('app/saved/saved-list-screen.tsx'), /onApplyShared/)
  })
  it('リンクの値(token)は、開いた所(送る・開く・コピー)だけが受ける。一覧と「リストに入れる」の型は token を持たない', () => {
    const summary = read('lib/shared-lists/summary.ts')
    assert.doesNotMatch(summary.slice(summary.indexOf('export type SharedListSummary'), summary.indexOf('/** 入口の状態')), /token/)
    assert.doesNotMatch(read('app/lists/list-sheet.tsx') + read('app/memo/temp/temp-lists.tsx'), /token/)
  })
})

describe('入口の出し方', () => {
  it('メモのアプリの入口(長押し・設定の行・画面)は、門が開いている時だけ。読めない時も閉じる側', () => {
    const page = read('app/(app)/memo/page.tsx')
    assert.match(page, /readTempListsState\(supabase, agreement\.listsOpen\)/)
    const app = read('app/memo/memo-app.tsx')
    assert.match(app, /const longPress = temp\.open && tempPick === undefined && writing === undefined \? onLongPress : undefined/)
    assert.match(app, /const startTemp = async \([^)]*\) => \{\s*if \(!temp\.open\) return/)
    assert.match(app, /onTemps=\{temp\.open \? \(\) => push\(\{ kind: 'temps' \}\) : undefined\}/)
  })
  it('「保存した店」の一括の「リストに入れる」も、門が閉じている時は一時リストを出さない', () => {
    assert.match(read('app/(app)/saved/page.tsx'), /readSharedListsState\(supabase, listsOpen\)/)
  })

  it('ログインの後の戻り先(/s/<token>)を地図が読んで消す', () => {
    assert.match(read('app/map/map-screen.tsx'), /takePendingSharedListReturn\(\)/)
  })

  it('「共有の前に」の窓は 1 つのファイルだけに在り、取り込みの画面だけが使う', () => {
    const app = new URL('../../../app/', import.meta.url)
    const files = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))
    const has = (text) => files.filter((f) => readFileSync(new URL(f, app), 'utf8').includes(text)).sort()
    assert.deepEqual(has("'consent.submit'"), ['lists/shared/share-consent-window.tsx'])
    assert.deepEqual(has('<ShareConsentWindow'), ['import/import-screen.tsx'])
  })

  it('作る・開く・足すは admin・service role・Supabase client を直接作らない(Server Action だけを呼ぶ)', () => {
    for (const file of readdirSync(`${SRC}app/memo/temp`).filter((f) => /\.tsx?$/.test(f))) {
      assert.doesNotMatch(read(`app/memo/temp/${file}`), /service_role|lib\/supabase|createClient|createUserSupabase/, file)
    }
  })
})
