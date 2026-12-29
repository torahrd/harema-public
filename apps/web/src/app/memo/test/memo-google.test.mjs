// GM3: 「Google Maps」の印(spec §4.4)。3 つの所・営業時間の画面・書く行の候補が同じ部品を使い、公式の絵を変えないか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { MEMO_GOOGLE } from '../../../../../../packages/shared/memo/index.ts'

const memo = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, memo), 'utf8')
const plain = (path) => read(path).replace(/\/\*[\s\S]*?\*\//g, '')
/** 選び方がちょうど `selector` の決まりの中身。 */
function rule(path, selector) {
  const found = [...plain(path).matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, head]) => head.trim() === selector)
  assert.equal(found.length, 1, selector)
  return found[0][2]
}
const px = (body, name) => Number(new RegExp(`${name}: (\\d+)px;`).exec(body)?.[1])

describe('GM3 「Google Maps」の印', () => {
  it('絵を読むのは部品 1 つだけ', () => {
    const files = readdirSync(memo, { recursive: true }).filter((path) => /\.(tsx?|css)$/.test(path))
    assert.deepEqual(files.filter((path) => /google-maps-(?:gray|white)/.test(read(path))), ['ui/memo-google.tsx'])
  })
  it('一覧・地図の下の一覧・店の画面・営業時間の画面が、その部品を使う', () => {
    assert.match(read('list/list-page.tsx'), /if \(googleNamed\(shown\)\) items\.push\(<MemoGoogleMark key="google" className="ml-google" \/>\)/)
    assert.match(read('list/list-page.tsx'), /const shown = shownRows\(groups, noThanksOpen\)/)
    assert.match(read('map/map-rows.tsx'), /\{shops !== null && googleNamed\(shops\) && <MemoGoogleMark className="ml-google" \/>\}/)
    assert.match(read('shop/shop-fields.tsx'), /\{google \? <MemoGoogleMark className="memo-shop-mark" \/> : <div className="memo-shop-gap" \/>\}\s*\{footer\}/)
    assert.match(read('shop/shop-hours.tsx'), /<MemoGoogleMark className="memo-shop-google" \/>/)
  })
  it('書く行の候補: Google の候補の下(「そのまま書き足す」の上)。上 10・下 5', () => {
    const source = read('write/write-candidates.tsx')
    const google = source.slice(source.indexOf("shown?.kind === 'google' && ("), source.indexOf("<Candidate pick={{ kind: 'raw' }}"))
    assert.match(google, /\)\)\}\s*<MemoGoogleMark className="memo-w-google" \/>\s*<\/>\s*\)\}\s*$/)
    assert.equal(source.match(/<MemoGoogleMark/g)?.length, 1)
    assert.doesNotMatch(source, /GoogleAttribution/)
    const body = rule('write/memo-write.css', '.memo-w-google')
    assert.deepEqual([px(body, 'padding-top'), px(body, 'padding-bottom')], [10, 5])
    assert.doesNotMatch(body, /opacity|filter|color|transform|width|height/)
  })
  it('保存の前の詳細: Google の候補から来た時。出典はいつも入力欄', () => {
    const source = read('write/memo-draft.tsx')
    assert.match(source, /google=\{draft\.googlePlaceId !== null\}/)
    assert.doesNotMatch(source, /sourceLink|onSourceEdit/)
  })
  it('店の画面は、店名を Google から取る時だけ', () => {
    assert.match(read('shop/memo-shop.tsx'), /google=\{googleName\.fromGoogle\}/)
  })
  it('公式の絵のまま: 比 98:18・高さ 16〜19・暗い外観は白', () => {
    const source = read('ui/memo-google.tsx')
    assert.match(source, /<source media=\{darkMedia\} srcSet="\/google-maps-white\.svg" \/>/)
    assert.match(source, /<img src="\/google-maps-gray\.svg" alt="Google Maps" width=\{98\} height=\{18\} \/>/)
    for (const look of ['gray', 'white']) {
      const svg = readFileSync(new URL(`../../../public/google-maps-${look}.svg`, memo), 'utf8')
      assert.match(svg, /width="98px"\s+height="18px"/)
    }
    const img = rule('memo.css', '.memo-google > img')
    assert.match(img, /width: auto;/)
    assert.equal(px(img, 'height'), MEMO_GOOGLE.height)
    assert.ok(MEMO_GOOGLE.height >= 16 && MEMO_GOOGLE.height <= 19)
  })
  it('濃さ・色・形を変える指定が無い(書いている間に、後ろの行と一緒に薄くする時を除く)', () => {
    const bodies = [
      rule('memo.css', '.memo-google'),
      rule('memo.css', '.memo-google > img'),
      rule('list/memo-list.css', '.ml-google'),
      rule('shop/memo-shop.css', '.memo-shop-mark'),
      rule('shop/memo-shop.css', '.memo-shop-google'),
    ]
    for (const body of bodies) assert.doesNotMatch(body, /opacity|filter|color|transform|mask|mix-blend|object-fit/)
    assert.doesNotMatch(read('ui/memo-google.tsx'), /style=/)
  })
  it('位置: 右の列の左端・上下の空きが共有の値と合い、Google の決まりより広い', () => {
    assert.match(rule('memo.css', '.memo-google'), /padding-left: calc\(var\(--memo-left\) \+ var\(--memo-gap\)\);/)
    for (const [path, selector, pad] of [
      ['list/memo-list.css', '.ml-google', MEMO_GOOGLE.list],
      ['shop/memo-shop.css', '.memo-shop-mark', MEMO_GOOGLE.shop],
    ]) {
      const body = rule(path, selector)
      assert.deepEqual({ top: px(body, 'padding-top'), bottom: px(body, 'padding-bottom') }, pad, selector)
      assert.ok(pad.top >= 10 && pad.bottom >= 5, selector)
    }
  })
  it('押せない: 部品に押しの受け口が無く、一覧で絵を押しても書き始めない', () => {
    assert.doesNotMatch(read('ui/memo-google.tsx'), /onClick|<a\b|<button/)
    assert.match(read('list/list-page.tsx'), /event\.target\.closest\('button, img'\) !== null\) return/)
  })
})
