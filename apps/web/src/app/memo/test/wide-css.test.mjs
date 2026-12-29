// 広い画面の CSS が、JS の幅の境と列の幅(wide-model.ts の `MEMO_WIDE`)と同じか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { MEMO_BAR, MEMO_NOTE } from '../../../../../../packages/shared/memo/index.ts'
import { MEMO_WIDE } from '../wide-model.ts'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const memo = read('../memo.css')
const map = read('../map/memo-map.css')
const list = read('../list/memo-list.css')

/** `min-width` を含む `@media` の、条件と中身。 */
const wideBlocks = (css) =>
  [...css.matchAll(/@media ([^{]*min-width[^{]*)\{([\s\S]*?)\n\}/g)].map(([, query, body]) => [query.trim(), body])
const block = (css, width) => {
  const found = wideBlocks(css).filter(([query]) => query === `(min-width: ${width}px)`)
  assert.equal(found.length, 1, `幅 ${width}`)
  return found[0][1]
}
/** `selector` を含む決まりの中身。 */
const rule = (body, selector) => {
  const found = [...body.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, head]) =>
    head.split(',').some((one) => one.trim() === selector),
  )
  assert.ok(found.length > 0, `${selector} が無い`)
  return found.map(([, , text]) => text).join('\n')
}
const { two, three, column } = MEMO_WIDE

describe('広い画面の CSS', () => {
  it('幅の境は 2 つだけで、色の条件と組まない', () => {
    assert.deepEqual(wideBlocks(memo).map(([query]) => query), [`(min-width: ${two}px)`, `(min-width: ${three}px)`])
    assert.deepEqual(wideBlocks(map).map(([query]) => query), [`(min-width: ${two}px)`])
    assert.deepEqual(wideBlocks(list), [])
  })
  it('列の幅と左端', () => {
    const [both, all] = [block(memo, two), block(memo, three)]
    for (const selector of [".memo-view[data-view='list']", '.memo-bar', '.memo-over']) {
      assert.match(rule(both, selector), new RegExp(`right: auto;\\s*width: ${column}px;`), selector)
    }
    assert.match(rule(both, ".memo-view[data-view='map']"), new RegExp(`left: ${column}px;`))
    assert.match(rule(all, '.memo-over'), new RegExp(`left: ${column}px;`))
    assert.match(rule(all, ".memo:has([data-layer]) > .memo-view[data-view='map']"), new RegExp(`left: ${column * 2}px;`))
    assert.match(rule(both, '.memo-note'), new RegExp(`width: ${column - MEMO_NOTE.side * 2}px;`))
  })
  it('画面の上の縁の帯は、一覧と横の画面の上だけ(地図は画面の上の端から見える)', () => {
    assert.match(rule(block(memo, two), 'body:has(.memo) .edge-tint-top'), new RegExp(`width: ${column}px;`))
    assert.match(rule(block(memo, three), 'body:has(.memo [data-layer]) .edge-tint-top'), new RegExp(`width: ${column * 2}px;`))
  })
  it('帯の「一覧」「地図」は消え、一覧と地図は両方見える', () => {
    const both = block(memo, two)
    assert.match(rule(both, '.memo-bar-item[data-view]'), /display: none;/)
    assert.match(rule(both, '.memo-view[data-off]'), /visibility: visible;/)
    const bar = readFileSync(new URL('../ui/memo-bar.tsx', import.meta.url), 'utf8')
    assert.deepEqual([...bar.matchAll(/data-view="(\w+)"/g)].map(([, view]) => view), ['list', 'map'])
  })
  it('地図は帯の上の端まで、「徒歩圏内だけ」は「設定」と同じ高さ', () => {
    const both = block(map, two)
    for (const selector of ['.mm-map', '.mm-notice']) {
      assert.match(rule(both, selector), /top: 0;\s*bottom: var\(--memo-bar-h\);\s*height: auto;/, selector)
    }
    // 「設定」の字の真ん中 − 行の高さ 44 の半分。
    const middle = MEMO_BAR.height - MEMO_BAR.sink - MEMO_BAR.top - MEMO_BAR.item / 2
    assert.match(rule(both, '.mm-ct'), new RegExp(`bottom: calc\\(var\\(--memo-sb\\) \\+ ${middle - 22}px\\);`))
  })
  it('地図の側のタブと下の一覧は、Tab キーでも入らない消し方', () => {
    const both = block(map, two)
    for (const selector of ['.mm-list', '.mm .memo-tabs', '.mm .ml-chip', '.mm .ml-dd']) {
      assert.match(rule(both, selector), /visibility: hidden;/, selector)
    }
  })
  it('開いている店の縦棒は動かない', () => {
    assert.match(rule(list, ".ml-row[data-mark='open']::before"), /animation: none;/)
    // 薄れる動きより後に書く(詳しさが同じなので、後の方が勝つ)。
    assert.ok(list.indexOf("[data-mark='open']") > list.indexOf('animation: ml-mark'))
  })
})
