// memo.css の値が、iPhone と共有する正本(packages/shared/memo/layout.ts)と同じか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  MEMO_BAR,
  MEMO_COLORS,
  MEMO_LATIN_SCALE,
  MEMO_LIST_EDIT,
  MEMO_MOTION,
  MEMO_NOTE,
  MEMO_PLACEHOLDER_OPACITY,
  MEMO_ROW,
  MEMO_SETTINGS,
  MEMO_SHOP,
  MEMO_SWITCH,
  MEMO_TABS,
  MEMO_TYPE,
  memoColumns,
} from '../../../../../../packages/shared/memo/index.ts'

const css = readFileSync(new URL('../memo.css', import.meta.url), 'utf8')
const fonts = readFileSync(new URL('../fonts.ts', import.meta.url), 'utf8')
const dark = css.slice(css.indexOf('prefers-color-scheme: dark'), css.indexOf('max-width: 359px'))
const narrow = css.slice(css.indexOf('max-width: 359px'))
const value = (source, name) => source.match(new RegExp(`--memo-${name}: ([^;]+);`))?.[1]

const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
/** 選び方がちょうど `selector` の決まりの中身(複数在れば全部)。 */
function rule(selector) {
  const bodies = [...plain.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .filter(([, head]) => head.split(',').some((one) => one.trim().replace(/\s+/g, ' ') === selector))
    .map(([, , body]) => body)
  assert.ok(bodies.length > 0, `${selector} が無い`)
  return bodies.join('\n')
}
function keyframes(name) {
  const at = plain.indexOf(`@keyframes ${name} {`)
  assert.ok(at >= 0, name)
  return plain.slice(at, plain.indexOf('\n}\n', at))
}
const has = (source, text) => assert.ok(source.includes(text), `「${text}」が無い:\n${source}`)
const bezier = (values) => `cubic-bezier(${values.join(', ')})`

describe('memo.css と layout.ts', () => {
  for (const [scheme, source] of [['light', css], ['dark', dark]]) {
    it(`色(${scheme})`, () => {
      const names = { bg: 'bg', ink: 'ink', sub: 'sub', underline: 'ul', hair: 'hair' }
      for (const [key, name] of Object.entries(names)) {
        assert.equal(value(source, name)?.toUpperCase(), MEMO_COLORS[scheme][key], `${scheme} ${key}`)
      }
    })
  }
  for (const [label, width, source] of [['標準', 393, css], ['幅 359 以下', 359, narrow]]) {
    it(`組み(${label})`, () => {
      const columns = memoColumns(width)
      for (const key of ['left', 'gap', 'right']) assert.equal(value(source, key), `${columns[key]}px`, key)
    })
  }
  it('描く前の行の仮の高さは、上の余白を足して本物の行と同じ', () => {
    const list = readFileSync(new URL('../list/memo-list.css', import.meta.url), 'utf8')
    assert.match(rule('.memo-row'), new RegExp(`padding: ${MEMO_ROW.top}px `))
    assert.equal(Number(list.match(/contain-intrinsic-size: auto (\d+)px/)?.[1]) + MEMO_ROW.top, MEMO_ROW.height)
  })
  it('見本の字は、`.memo` の 1 か所で薄い字の 80%', () => {
    const rules = [...css.matchAll(/([^{}]*::placeholder[^{}]*)\{([^}]*)\}/g)]
    assert.equal(rules.length, 1)
    const [, selector, body] = rules[0]
    assert.equal(selector.replace(/\/\*[\s\S]*?\*\//g, '').trim(), '.memo ::placeholder')
    assert.match(body, /color: var\(--memo-sub\);/)
    assert.equal(Number(body.match(/opacity: ([\d.]+);/)?.[1]), MEMO_PLACEHOLDER_OPACITY)
  })
  it('色は body でも決め、画面の縁の色を合わせる(明・暗とも)', () => {
    has(rule('body:has(.memo)'), `--memo-bg: ${MEMO_COLORS.light.bg.toLowerCase()}`)
    has(rule('body:has(.memo)'), `--memo-bg: ${MEMO_COLORS.dark.bg.toLowerCase()}`)
    has(rule('body:has(.memo) .edge-tint'), 'background: var(--memo-bg)')
  })
  it('帯の位置', () => {
    has(rule('.memo-bar'), `bottom: -${MEMO_BAR.sink}px;`)
    has(css, `--memo-bar-h: calc(var(--memo-sb) + ${MEMO_BAR.height}px);`)
  })
  it('タブの押せる幅は、間の半分ずつ', () => {
    has(rule('.memo-tab::before'), 'inset: 0 calc(var(--memo-tab-gap) / -2);')
    assert.equal(value(css, 'tab-gap'), `${MEMO_TABS.gap}px`)
    assert.equal(value(narrow, 'tab-gap'), `${MEMO_TABS.gapNarrow}px`)
  })
  it('知らせ', () => {
    const note = rule('.memo-note')
    const { side, gap, size, line, padding, rise, fadeMs } = MEMO_NOTE
    has(note, `left: ${side}px;`)
    has(note, `right: ${side}px;`)
    has(note, `bottom: calc(max(var(--memo-bar-h) - ${MEMO_BAR.sink}px, var(--memo-keyboard, 0px)) + ${gap}px);`)
    has(note, `padding: ${padding.y}px ${padding.x}px;`)
    has(note, `font-size: ${size}px;`)
    has(note, `line-height: ${line}px;`)
    has(note, `animation: memo-note ${fadeMs / 1000}s;`)
    has(note, 'pointer-events: none;')
    has(rule('.memo-note[data-off]'), `translateY(${rise}px)`)
    has(keyframes('memo-note'), `translateY(${rise}px)`)
  })
  it('設定', () => {
    const { back, title, rows, row, firstRow, line, sectionGap, choiceGap, drawMs, linkPad } = MEMO_SETTINGS
    has(rule('.memo-settings'), `padding: calc(var(--memo-sa) + ${back}px) 0 calc(var(--memo-sb) + ${MEMO_SHOP.deleteBottom}px);`)
    has(rule('.memo-settings-title'), `font: 400 ${title.size}px/${title.line}px`)
    has(rule('.memo-head-back'), 'height: 48px;')
    // 題は「戻る」と同じ高さ(48)の真ん中、1 行目は 34 空けた所。初めの行だけ高いのは、小さい字と基準の線を揃えるため。
    assert.equal(back + (48 - title.line) / 2, title.top)
    assert.equal(back + 48 + sectionGap, rows)
    assert.equal(firstRow - row, 2)
    has(rule('.memo-settings-section'), `margin-top: ${sectionGap}px;`)
    has(rule('.memo-settings-row'), `line-height: ${row}px;`)
    has(rule('.memo-settings-list > .memo-line'), `bottom: ${line}px;`)
    has(rule('.memo-settings-looks'), `column-gap: ${choiceGap}px;`)
    has(rule('.memo-settings-looks'), 'flex-wrap: wrap;')
    has(rule('.memo-settings-look::after'), `bottom: ${line}px;`)
    has(rule('.memo-settings-look::after'), `transition: transform ${drawMs / 1000}s;`)
    const link = rule('.memo-settings-link')
    has(link, `min-height: ${row}px;`)
    has(link, `padding: ${linkPad}px 0;`)
    has(link, `line-height: max(${row - linkPad * 2}px, 1.25em);`)
    has(link, `text-underline-offset: ${MEMO_SHOP.underlineOffset}px;`)
    has(link, 'text-decoration: underline 1px var(--memo-ul);')
    has(rule('.memo-settings'), 'flex-direction: column;')
    const withdraw = rule('.memo-settings-withdraw')
    has(withdraw, 'margin-top: auto;')
    has(withdraw, `padding: ${MEMO_SHOP.deleteGapMin}px var(--memo-right) 0 0;`)
    has(rule('.memo-settings-withdraw > button'), `padding: 0 8px 0 ${MEMO_SHOP.memoSide}px;`)
    has(withdraw, 'grid-template-columns: minmax(calc(var(--memo-left) + var(--memo-gap)), max-content) minmax(0, 1fr);')
    has(rule('.memo-settings-withdraw > button'), 'white-space: nowrap;')
    has(rule('.memo-settings-withdraw > button'), 'min-height: 48px;')
    // 失敗の文まで送った時の下の空きは、画面の一番下の空きと同じ。
    const end = `calc(var(--memo-sb) + ${MEMO_SHOP.deleteBottom}px)`
    has(rule('.memo-settings'), `0 ${end};`)
    has(rule('.memo-settings-error'), `scroll-margin: var(--memo-sa) 0 ${end};`)
  })
  it('設定: 文字だけを拡大しても、行が伸び、左の列が広がり、字が段の幅で折れる', () => {
    const { row } = MEMO_SETTINGS
    for (const selector of ['.memo-settings-list', '.memo-settings-look']) {
      has(rule(selector), `min-height: ${row}px;`)
      assert.doesNotMatch(rule(selector), /(?<!-)height: /, selector)
    }
    has(rule('.memo-settings-look'), 'max-width: 100%;')
    assert.doesNotMatch(rule('.memo-settings-look'), /white-space/)
    has(rule('.memo-settings'), 'overflow-wrap: anywhere;')
    // 左の列は、1 倍ではどの幅でも今の列のまま。
    const em = Number(rule('.memo-settings').match(/--memo-settings-left: max\(var\(--memo-left\), ([\d.]+)em\);/)?.[1])
    assert.ok(em * MEMO_TYPE.name.size <= memoColumns(320).left)
    // 一番長い「アカウント」(5 字)が入る。
    assert.ok(em * MEMO_TYPE.name.size >= 5 * MEMO_TYPE.small.size)
    has(rule('.memo-settings > *'), '--memo-left: var(--memo-settings-left);')
    for (const selector of ['.memo-settings-row', '.memo-head', '.memo-settings-withdraw']) {
      has(rule(selector), 'var(--memo-left)')
      assert.doesNotMatch(rule(selector), /font/, selector)
    }
  })
  it('リスト', () => {
    const { name, line, swatches, columns, swatchRow, dot, ring, side, removeGap, removeSize, doneBottom } = MEMO_LIST_EDIT
    has(rule('.memo-list-edit'), `padding: calc(var(--memo-sa) + ${name.top}px) 0 calc(var(--memo-sb) + ${doneBottom}px);`)
    has(rule('.memo-list-name > input'), `height: ${name.height}px;`)
    has(rule('.memo-list-name > input'), `font: 400 ${name.size}px/${name.line}px`)
    has(rule('.memo-list-name > .memo-line'), `bottom: ${name.top + name.height - line - 1}px;`)
    has(rule('.memo-swatches'), `grid-template-columns: repeat(${columns}, minmax(0, 1fr));`)
    has(rule('.memo-swatches'), `margin-top: ${swatches - name.top - name.height}px;`)
    has(rule('.memo-swatches'), `padding: 0 var(--memo-right) 0 ${side}px;`)
    has(rule('.memo-swatch'), `height: ${swatchRow}px;`)
    has(rule('.memo-swatch > i'), `width: ${dot}px;`)
    has(rule(".memo-swatch[aria-checked='true'] > i"), `0 0 0 ${ring.gap}px var(--memo-bg)`)
    has(rule(".memo-swatch[aria-checked='true'] > i"), `0 0 0 ${ring.outer}px var(--memo-ink)`)
    has(rule('.memo-list-remove'), `margin-top: ${removeGap}px;`)
    has(rule('.memo-list-remove'), `font-size: ${removeSize}px;`)
    has(rule('.memo-list-done'), 'margin-top: auto;')
  })
  it('重なる画面の現れ方(右から・リストは下から)', () => {
    has(rule('.memo-over'), `memo-in ${MEMO_MOTION.enterMs / 1000}s ${bezier(MEMO_MOTION.easing)}`)
    has(keyframes('memo-in'), `translateX(${MEMO_MOTION.enterX}px)`)
    has(rule('.memo-over[data-up]'), 'animation-name: memo-up;')
    has(keyframes('memo-up'), `translateY(${MEMO_MOTION.enterUpY}px)`)
  })
  it('一覧と地図が替わる動き', () => {
    const { rowsOpacity, rowsMs, rowsEasing, moveMs, fadeMs, mapMs } = MEMO_SWITCH
    has(rule('.memo-view[data-enter] .memo-enter-rows'), `memo-enter-rows ${rowsMs / 1000}s ${bezier(rowsEasing)}`)
    has(keyframes('memo-enter-rows'), `opacity: ${rowsOpacity};`)
    assert.equal(value(css, 'tight'), `${moveMs / 1000}s ${bezier(MEMO_MOTION.tightEasing)}`)
    has(rule('.memo-view[data-enter] .memo-tabs'), 'memo-enter-tabs var(--memo-tight)')
    has(rule('.memo-view[data-enter] .memo-enter-controls'), 'memo-enter-controls var(--memo-tight)')
    has(rule('.memo-view[data-enter] .memo-enter-controls'), `memo-enter-controls-fade ${fadeMs / 1000}s`)
    has(rule('.memo-view[data-enter] .memo-tabs-mark'), `memo-enter-mark ${fadeMs / 1000}s`)
    has(rule('.memo-view[data-enter] .memo-enter-map'), `memo-enter-map ${mapMs / 1000}s`)
    has(rule('.memo-view[data-leave] .memo-enter-map'), `memo-leave-map ${mapMs / 1000}s`)
    has(rule('.memo-view[data-leave]'), 'visibility: hidden;')
  })
  it('「動きを減らす」: 遷移の長さは 0(0 でないと、全部の要素に visibility の遷移が付いて、消した画面が残る)', () => {
    for (const file of ['memo.css', 'list/memo-list.css', 'list/genre-filter.css', 'shop/memo-shop.css', 'write/memo-write.css', 'map/memo-map.css']) {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const lengths = [...source.matchAll(/transition-duration:\s*([^;]+);/g)].map(([, length]) => length)
      assert.deepEqual(lengths, file === 'memo.css' ? ['0s !important'] : [], file)
      // 全部の性質に掛ける遷移も、同じ事が起きる。
      assert.doesNotMatch(source, /transition:\s*(all\b|[\d.]+m?s)/, file)
    }
  })
  it('遷移と動きの終わりの知らせを待つ所が無い(0 秒の遷移は知らせを出さない)', () => {
    const root = new URL('../', import.meta.url)
    const files = readdirSync(root, { recursive: true }).filter((path) => /\.tsx?$/.test(path) && !path.includes('test/'))
    assert.ok(files.includes('memo-app.tsx'))
    for (const path of files) {
      assert.doesNotMatch(readFileSync(new URL(path, root), 'utf8'), /transition(end|run|start|cancel)|animationend|onTransition|onAnimation|getAnimations/i, path)
    }
  })
  it('欧文の拡大', () => {
    assert.ok(fonts.includes(`value: '${Math.round(MEMO_LATIN_SCALE * 100)}%'`))
  })
})
