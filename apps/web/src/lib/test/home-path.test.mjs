// 最初の画面を /memo にした切り替え(harema#454 T8)と、ログインを挟んだ続き。実行: `pnpm --filter web test`
// 頁と画面は next・react を import するので、node では動かさずソースの形を見る。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import { DEFAULT_NEXT_PATH as SERVER_NEXT } from '../auth/core.ts'
import { DEFAULT_NEXT_PATH as CLIENT_NEXT } from '../auth/browser-flow.ts'
import { HOME_MAP_PATH, HOME_PATH, SHARE_MAP_PATH, isShareMap } from '../home-path.ts'
import { takeHomeResume } from '../home-resume.ts'
import { handoffFromParsed, putPendingShare, takePendingShare } from '../share-pending.ts'
import { putPendingSharedListReturn } from '../shared-lists/pending-return.ts'
import { fromSearch } from '../../app/memo/memo-history.ts'

const SRC = new URL('../../', import.meta.url)
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
const read = (path) => strip(readFileSync(new URL(path, SRC), 'utf8'))
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (path) => /\.tsx?$/.test(path) && !/(^|\/)test\//.test(path),
)

describe('T8 移る先の道', () => {
  it('最初の画面は /memo・共有の地図は /map?share=1。ログインの後の既定(サーバと client)も同じ', () => {
    assert.equal(HOME_PATH, '/memo')
    assert.equal(SHARE_MAP_PATH, '/map?share=1')
    assert.equal(SERVER_NEXT, HOME_PATH)
    assert.equal(CLIENT_NEXT, HOME_PATH)
  })
  it('HOME_MAP_PATH は、メモの画面が地図の側と読む形', () => {
    const url = new URL(HOME_MAP_PATH, 'http://localhost')
    assert.equal(url.pathname, HOME_PATH)
    assert.equal(fromSearch(url.searchParams).view, 'map')
  })
  it('SHARE_MAP_PATH の印だけを、共有の地図と読む', () => {
    assert.equal(isShareMap(new URL(SHARE_MAP_PATH, 'http://localhost').searchParams.get('share')), true)
    for (const v of [undefined, null, '', '0', 'true', '11', 1, ['1'], ['1', '1']]) assert.equal(isShareMap(v), false, String(v))
  })
})

describe('T8 切り替えの先', () => {
  for (const [path, needle] of [
    ['app/manifest.ts', 'start_url: HOME_PATH'],
    ['app/(app)/login/page.tsx', 'if (user) redirect(HOME_PATH)'],
    ['app/(app)/onboarding/page.tsx', 'redirect(HOME_PATH)'],
    ['app/(app)/lists/page.tsx', 'redirect(HOME_PATH)'],
    ['app/(app)/lists/shared/[id]/page.tsx', 'redirect(detailHref(parsed.data))'],
    ['app/saved/saved-list-screen.tsx', 'href={pathWithList(HOME_PATH, activeListId)}'],
    ['app/lists/lists-screen.tsx', 'href={pathWithList(HOME_PATH, resolveSelectedList(carriedListId, lists))}'],
    ['app/import/import-parts.tsx', 'href={HOME_PATH}'],
    ['app/import/import-screen.tsx', 'if (leaves) router.replace(HOME_MAP_PATH)'],
    ['app/import/import-run.tsx', "{ label: t('toMap'), href: HOME_MAP_PATH }"],
    ['app/share/share-receiver.tsx', 'window.location.replace(SHARE_MAP_PATH)'],
  ]) {
    it(path, () => assert.ok(read(path).includes(needle), needle))
  }
  it('登録の後と、登録が済んでいた時', () => {
    assert.equal(read('app/onboarding/onboarding-form.tsx').split('router.replace(HOME_PATH)').length - 1, 2)
  })
  it('戻るの読み上げ名は「一覧へ戻る」', () => {
    for (const path of ['app/saved/saved-list-screen.tsx', 'app/lists/lists-screen.tsx', 'app/import/import-parts.tsx']) {
      const code = read(path)
      assert.ok(code.includes("const detail = useTranslations('web.placeDetail')"), path)
      const own = path === 'app/import/import-parts.tsx' ? 'memoBack.label ?? ' : ''
      assert.ok(code.includes(`aria-label={${own}detail('backLabel')}`), path)
      assert.ok(!code.includes('backToMap'), path)
    }
  })
  it('/map を直に書いた所は、home-path.ts と、取り直しの revalidatePath だけ', () => {
    const hits = files.filter((path) => /['"`]\/map(?=['"`?#])/.test(read(path).replaceAll("revalidatePath('/map')", '')))
    assert.deepEqual(hits, ['lib/home-path.ts'])
  })
  it('/map か /saved を取り直すファイルは、/memo も取り直す', () => {
    const touched = files.filter((path) => /revalidatePath\('\/(map|saved)'\)/.test(read(path)))
    assert.equal(touched.length, 8)
    for (const path of touched) assert.ok(read(path).includes("revalidatePath('/memo')"), path)
  })
})

describe('T8 /map は、共有の時だけ開く', () => {
  const page = read('app/(app)/map/page.tsx')
  it('印が無ければ、何も読む前に最初の画面へ。引き継ぐのは、形を確かめたリストの id だけ', () => {
    const at = page.search(
      /if \(!isShareMap\(params\.share\)\) \{\s*redirect\(pathWithList\(HOME_PATH, parseListParam\(typeof params\.list === 'string' \? params\.list : null\)\)\)\s*\}/,
    )
    assert.ok(at > 0)
    assert.ok(at < page.indexOf('await getVerifiedUser()'))
    assert.deepEqual([...page.matchAll(/params\.(\w+)/g)].map((m) => m[1]), ['share', 'list', 'list'])
  })
})

describe('ログインを挟んだ続き', () => {
  const NOW = 1_000_000_000_000
  const RETURN = `/s/${'0123456789abcdef'.repeat(4)}`
  const storage = () => {
    const m = new Map()
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }
  }
  const share = (s) => putPendingShare(handoffFromParsed({ searchQuery: 'すし匠', sourceText: null }, NOW), () => s)

  it('何も無ければ null', () => {
    const s = storage()
    assert.equal(takeHomeResume(() => s, NOW), null)
  })
  it('共有の中身は残したまま、共有の地図へ(受け取るのは地図の 1 回だけ)', () => {
    const s = storage()
    share(s)
    assert.equal(takeHomeResume(() => s, NOW), SHARE_MAP_PATH)
    assert.notEqual(takePendingShare(() => s, NOW), null)
    assert.equal(takeHomeResume(() => s, NOW), null)
  })
  it('一時リストの見る画面へ戻るのが先。1 回だけで、共有は次に残る', () => {
    const s = storage()
    share(s)
    putPendingSharedListReturn(RETURN, () => s, NOW)
    assert.equal(takeHomeResume(() => s, NOW), RETURN)
    assert.equal(takeHomeResume(() => s, NOW), SHARE_MAP_PATH)
  })
  it('メモの画面は、開いた時に 1 回だけ読み、移る途中に履歴を書かない', () => {
    const app = read('app/memo/memo-app.tsx')
    assert.equal(app.split('takeHomeResume(').length - 1, 1)
    const resume = app.indexOf("if (resumeRef.current !== 'unread') return")
    const guard = app.indexOf("if (resumeRef.current === 'leaving') return")
    assert.ok(resume > 0 && guard > resume)
    // 続きを読む effect が、履歴を写す effect より先に走る。
    const write = app.indexOf("writeHistory('replace', state, url)")
    assert.ok(write > guard)
  })
})
