// 一時リストの web の画面(見る画面・作る流れ・詳細)の配線のテスト(ソースの文字を読む。画面の描画そのものは W-6・W-7 とブラウザの確かめ)。
// 守る物: 見る画面の cookie・キャッシュ・検索・参照元・外のリンクの扱い(IMPL.md「画面の工程へのメモ」)・リンクの値(token)を一覧へ渡さない・
// 入口は門が開いている時だけ・Google を呼ぶ画面(作る・詳細)は W-3 の対象の外に置く。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const SRC = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path) => readFileSync(`${SRC}${path}`, 'utf8')

describe('見る画面(/s/[token])', () => {
  const page = read('app/(app)/s/[token]/page.tsx')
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

  it('地図の枠は referrerPolicy を渡し・鍵が無ければ枠を出さない(embedSrc が null)', () => {
    assert.match(screen, /referrerPolicy=\{EMBED_REFERRER_POLICY\}/)
    assert.match(page, /apiKey \? buildEmbedSrc\(/)
    assert.match(screen, /embedSrc !== null|place\.embedSrc/)
  })

  it('出典のリンクは rel に noopener noreferrer nofollow・名前とメモは bdi・メモは pre-wrap でリンクにしない', () => {
    assert.match(screen, /rel="noopener noreferrer nofollow"/)
    assert.match(screen, /<bdi>\{name\}<\/bdi>/)
    assert.match(screen, /<bdi>\{place\.memo\}<\/bdi>/)
    assert.match(screen, /whiteSpace: 'pre-wrap'/)
  })
})

describe('作る流れ・詳細は Google を呼ぶので app/lists/shared に置く(W-3 の対象の外)', () => {
  it('作成した後の見出しは辞書の配列(頭・末尾)の間に名前を入れ、3 つの塊の間でだけ折る(V-7-done)', () => {
    const sheet = read('app/lists/shared/create-sheet.tsx')
    assert.match(sheet, /asLines\(t\.raw\('done\.title'\)\)/)
    assert.doesNotMatch(sheet, /t\('done\.title'\)/)
    assert.match(sheet, /titleContent=\{step === 'done' \? <DoneTitle /)
    const unit = sheet.slice(sheet.indexOf('const TITLE_UNIT'), sheet.indexOf('\n', sheet.indexOf('const TITLE_UNIT')))
    assert.match(unit, /display: 'inline-block'/)
    const component = sheet.slice(sheet.indexOf('function DoneTitle'), sheet.indexOf('export type CreateSheetOutcome'))
    assert.equal((component.match(/style=\{TITLE_UNIT\}/g) ?? []).length, 3)
    assert.match(component, /<bdi>\{name\}<\/bdi>/)
  })

  it('作った人の詳細: 店の行の 3 行目に投票者(0 票の店は出さない)。見る画面と同じ部品', () => {
    const detail = read('app/lists/shared/shared-detail-screen.tsx')
    assert.match(detail, /voters: readonly string\[\]/)
    assert.match(detail, /<VotersLine names=\{voters\.get\(place\.position\) \?\? \[\]\} \/>/)
    assert.match(detail, /\(voters\.get\(place\.position\) \?\? \[\]\)\.length > 0/)
    assert.match(read('app/shared-list/view-screen.tsx'), /<VotersLine names=\{place\.voters\} \/>/)
  })

  it('詳細・作るシートの店の名前は details-cache の読み(usePlaceNames)だけ', () => {
    assert.match(read('app/lists/shared/place-names.ts'), /getPlaceDetails\(library, googlePlaceId, \['displayName', 'formattedAddress', 'addressComponents'\]\)/)
    assert.match(read('app/lists/shared/shared-detail-screen.tsx'), /usePlaceNames\(/)
  })

  it('詳細の頁は期限の残る自分の行だけを読み、無ければ 404・読みの失敗は投げる', () => {
    const page = read('app/(app)/lists/shared/[id]/page.tsx')
    assert.match(page, /sharedListIdSchema\.safeParse/)
    assert.match(page, /read\.detail === null\) notFound\(\)/)
    assert.match(page, /if \(!read\.ok\) throw/)
    assert.match(page, /readSharedListsOpen\(supabase\)/)
  })

  it('リンクの値(token)は詳細の画面だけが受ける。一覧・入れるシートの型は token を持たない', () => {
    const summary = read('lib/shared-lists/summary.ts')
    assert.doesNotMatch(summary.slice(summary.indexOf('export type SharedListSummary'), summary.indexOf('/** 入口の状態')), /token/)
    assert.doesNotMatch(read('app/lists/lists-screen.tsx'), /token/)
    assert.doesNotMatch(read('app/lists/list-sheet.tsx'), /token/)
  })
})

describe('入口の出し方', () => {
  it('帯のボタンは門が開いている時だけ(onShare を門の状態で渡す)', () => {
    assert.match(read('app/saved/saved-list-screen.tsx'), /onShare=\{sharedLists\.open \? startSharedCreate : undefined\}/)
    assert.match(read('app/lists/bulk-bar.tsx'), /onShare !== undefined|onShare &&|\{onShare/)
  })

  it('一覧の頁は門が閉じている・読みが失敗した時に入口を出さない(readSharedListsState)', () => {
    assert.match(read('app/(app)/saved/page.tsx'), /readSharedListsState\(supabase, listsOpen\)/)
    assert.match(read('app/(app)/lists/page.tsx'), /readSharedListsState\(supabase, true\)/)
  })

  it('ログインの後の戻り先(/s/<token>)を地図が読んで消す', () => {
    assert.match(read('app/map/map-screen.tsx'), /takePendingSharedListReturn\(\)/)
  })

  it('S-4 「共有の前に」の窓は 1 つのファイルだけに在り、作るシートと取り込みの画面が使う', () => {
    const app = new URL('../../../app/', import.meta.url)
    const files = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))
    const has = (text) => files.filter((f) => readFileSync(new URL(f, app), 'utf8').includes(text)).sort()
    assert.deepEqual(has("'consent.submit'"), ['lists/shared/share-consent-window.tsx'])
    assert.deepEqual(has('<ShareConsentWindow'), ['import/import-screen.tsx', 'lists/shared/create-sheet.tsx'])
  })

  it('作るシートと詳細は admin・service role・Supabase client を直接作らない(Server Action だけを呼ぶ)', () => {
    for (const file of ['app/lists/shared/create-sheet.tsx', 'app/lists/shared/shared-detail-screen.tsx']) {
      assert.doesNotMatch(read(file), /service_role|admin|createClient/)
    }
  })
})
