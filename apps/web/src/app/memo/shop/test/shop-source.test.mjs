// 店の画面の、出典の URL を直す所の配線(ソースの照合)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { shopEn, shopJa } from '../../../../../../../packages/shared/i18n/memo/shop.ts'

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (name) => stripComments(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'))
const fields = read('shop-fields.tsx')
const screen = read('memo-shop.tsx')
const hours = read('shop-hours.tsx')
const css = read('memo-shop.css')

/** `function 名前(` から、次の頭の「}」まで。 */
function body(source, name) {
  const at = source.indexOf(`function ${name}(`)
  assert.ok(at >= 0, name)
  return source.slice(at, source.indexOf('\n}\n', at))
}
/** 選び方がちょうど `selector` の決まりの中身(幅の狭い画面の分も在れば、全部)。 */
function rule(selector) {
  const found = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, head]) => head.trim() === selector)
  assert.ok(found.length > 0, `${selector} が無い`)
  return found.map(([, , inside]) => inside).join('\n')
}
const row = body(fields, 'SourceRow')

describe('出典の URL を直す所', () => {
  it('開く字(link)と、字の外の「出典を変更」(button)が、字 → 直す所の順で在る', () => {
    assert.match(row, /<a\s[^>]*className="memo-shop-link memo-shop-source-link memo-press"[^>]*href=\{link\.url\}/)
    assert.match(row, /<button\s[^>]*className="memo-shop-source-edit memo-press"\s+aria-label=\{t\('sourceEdit'\)\}\s+onClick=\{edit\}/)
    const shopRow = body(fields, 'ShopRow')
    assert.ok(shopRow.indexOf('{children}') < shopRow.indexOf('{behind}'), '読み上げの順')
    assert.equal(shopJa.sourceEdit, '出典を変更')
    assert.equal(shopEn.sourceEdit, 'Edit source')
  })
  it('字の幅は中身の幅で、直す所は行の全部を覆って字の下に在る', () => {
    assert.match(rule('.memo-shop-source-link'), /position: relative;\s+z-index: 1;\s+width: fit-content;\s+max-width: 100%;/)
    assert.match(rule('.memo-shop-source-edit'), /position: absolute;\s+inset: 0;\s+width: 100%;\s+height: 100%;/)
    assert.doesNotMatch(rule('.memo-shop-source-edit'), /z-index/)
    assert.match(rule('.memo-shop-row[data-behind]'), /position: relative;\s+isolation: isolate;/)
  })
  it('営業時間の画面の行と、ほかの行の押せる幅は替えない', () => {
    assert.match(rule('.memo-shop-link'), /width: 100%;/)
    assert.doesNotMatch(rule('.memo-shop-row'), /position|isolation/)
    assert.doesNotMatch(hours, /behind|memo-shop-source/)
    assert.equal(fields.match(/\sbehind=\{/g)?.length, 1)
  })
  it('押した手の中で欄を描き終えてから、カーソルを末尾に入れる', () => {
    assert.match(
      row,
      /flushSync\(\(\) => onEdit\?\.\(\)\)[\s\S]*input\.focus\(\)\s+input\.setSelectionRange\(input\.value\.length, input\.value\.length\)/,
    )
    assert.match(screen, /const editSource = \(\) => setSourceAt\(''\)/)
    assert.match(screen, /onSourceEdit=\{editSource\}/)
  })
  it('読めていない間は直せず、直す受け口を渡さない画面には直す所が出ない', () => {
    assert.match(row, /field\.readOnly \|\| onEdit === undefined \? null : \(\s*<button/)
    assert.match(fields, /onEdit=\{onSourceEdit\}[\s\S]*?readOnly=\{!textReady\}/)
  })
  it('離れた時は、保存に渡してから、その時の字で「… で見る」か欄かを決め直す', () => {
    assert.match(
      screen,
      /onCommit=\{\(field\) => \{\s*editor\.commit\([^\n]*\)\s*if \(field === 'sourceText'\) refreshSource\(\)\s*\}\}/,
    )
    assert.match(screen, /sourceLink=\{memoSourceLink\(sourceAt\)\}/)
    assert.match(screen, /refreshSource = useCallback\(\(\) => setSourceAt\(editor\.snapshot\(\)\.text\.sourceText\)/)
  })
  it('Enter で離れた時だけ、焦点を字へ返す', () => {
    assert.match(body(fields, 'useTextField'), /event\.currentTarget\.blur\(\)\s+onEnterLeave\?\.\(\)/)
    assert.equal(fields.match(/onEnterLeave\?\.\(\)/g)?.length, 1)
    assert.match(row, /flushSync\(\(\) => \{\}\)\s+linkRef\.current\?\.focus\(/)
    assert.equal(row.match(/onEnterLeave=\{leaveByEnter\}/g)?.length, 1)
  })
})
