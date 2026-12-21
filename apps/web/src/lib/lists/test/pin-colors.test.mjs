// S-1・S-2: ピンの色の決め方(shared の pinPalette)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { en, ja } from '@harema/shared/i18n'
import * as pinColors from '../../../../../../packages/shared/pin-colors/index.ts'

const { DEFAULT_BASE, PIN_DEFAULTS, PIN_SWATCHES, PIN_SWATCH_COLUMNS, PIN_SWATCH_ROWS_PER_BAND, isSwatch, pinPalette, storedBase, swatchCheckInk } = pinColors

const css = readFileSync(new URL('../../../app/globals.css', import.meta.url), 'utf8')
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const light = css.slice(css.indexOf(':root {'), darkStart)
const dark = css.slice(darkStart, css.indexOf('.theme-light {'))
const decl = (block, name) => block.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1]?.toUpperCase()
const HEX = /^#[0-9A-F]{6}$/
import { hexColorSchema } from '../../../../../../packages/shared/validations/index.ts'

describe('S-1 既定の色は globals.css の値と一字も違わない', () => {
  for (const [scheme, block] of [['light', light], ['dark', dark]]) {
    it(`${scheme}: 行きたい(stroke・fill・inner)と、また行きたい(fill・stroke・inner)`, () => {
      const want = PIN_DEFAULTS[scheme].want_to_go
      assert.equal(want.stroke, decl(block, '--pin-want-stroke'))
      assert.equal(want.fill, decl(block, '--pin-want-fill'))
      assert.equal(want.inner, decl(block, '--pin-want-stroke'))
      assert.equal(want.strokeWidth, 1.7)
      const again = PIN_DEFAULTS[scheme].visit_again
      assert.equal(again.fill, decl(block, '--pin-again-fill'))
      assert.equal(again.stroke, decl(block, '--pin-again-stroke'))
      assert.equal(again.inner, decl(block, '--pin-again-core'))
      assert.equal(again.strokeWidth, 1)
    })
  }
  it('pinPalette(s, null, sch) と pinPalette(s, DEFAULT_BASE[s], sch) は、4 組とも既定の値そのもの', () => {
    for (const scheme of ['light', 'dark']) {
      for (const status of ['want_to_go', 'visit_again']) {
        assert.deepEqual(pinPalette(status, null, scheme), PIN_DEFAULTS[scheme][status])
        assert.deepEqual(pinPalette(status, DEFAULT_BASE[status], scheme), PIN_DEFAULTS[scheme][status])
      }
    }
  })
  it('DEFAULT_BASE は今の藍・金', () => {
    assert.deepEqual(DEFAULT_BASE, { want_to_go: '#1D4063', visit_again: '#C8984D' })
  })
})

describe('S-2 選んだ色の導き方(比較画像 Q1 の案 A の式)', () => {
  // 期待値は design/gen.js の darker(L から 0.10・0.16 を引く)・tint(白へ 0.74)で求めた値。
  it('行きたい #3F8F5F: 輪郭と中の輪 = 選んだ色・塗り = 淡い色', () => {
    assert.deepEqual(pinPalette('want_to_go', '#3F8F5F', 'light'), { fill: '#CDE2D5', stroke: '#3F8F5F', strokeWidth: 1.7, inner: '#3F8F5F' })
  })
  it('また行きたい #C9463D: 塗り = 選んだ色・輪郭 = 暗くした色・中の丸 = さらに暗くした色', () => {
    assert.deepEqual(pinPalette('visit_again', '#C9463D', 'light'), { fill: '#C9463D', stroke: '#A5362E', strokeWidth: 1, inner: '#8D2E27' })
  })
  it('選んだ色の時は明暗で同じ値', () => {
    for (const [status, color] of [['want_to_go', '#3F8F5F'], ['visit_again', '#C9463D']]) {
      assert.deepEqual(pinPalette(status, color, 'dark'), pinPalette(status, color, 'light'))
    }
  })
  it('もう 1 組の期待値(行きたい #C9463D・また行きたい #3F8F5F)と、端の黒・白でも #RRGGBB の大文字', () => {
    assert.deepEqual(pinPalette('want_to_go', '#C9463D', 'light'), { fill: '#F1CFCD', stroke: '#C9463D', strokeWidth: 1.7, inner: '#C9463D' })
    assert.deepEqual(pinPalette('visit_again', '#3F8F5F', 'light'), { fill: '#3F8F5F', stroke: '#2F6C47', strokeWidth: 1, inner: '#265639' })
    for (const color of ['#000000', '#FFFFFF', '#808080', '#FF0000']) {
      for (const status of ['want_to_go', 'visit_again']) {
        const p = pinPalette(status, color, 'light')
        for (const v of [p.fill, p.stroke, p.inner]) assert.match(v, HEX)
      }
    }
  })
  it('#RRGGBB(大文字)でない値は既定の値(読みの入口が先に直す)', () => {
    assert.deepEqual(pinPalette('want_to_go', 'red', 'light'), PIN_DEFAULTS.light.want_to_go)
    assert.deepEqual(pinPalette('visit_again', '#c9463d', 'dark'), PIN_DEFAULTS.dark.visit_again)
  })
})

describe('S-7 見本の色(丸の色見本の格子・案 Y の 36 色・所有者 2026-12-21 21:37 JST「案 Y(推す)」)', () => {
  const EXPECTED_ROWS = [
    // 上の帯の明の段
    '#EC8594', '#DB9265', '#C8984D', '#A4A859', '#76B171', '#3DB695',
    // 上の帯の中の段
    '#C56373', '#B57145', '#A37A39', '#818639', '#548E51', '#099274',
    // 上の帯の濃の段
    '#A04153', '#905027', '#7F5A19', '#5F6519', '#336D32', '#006E56',
    // 下の帯の明の段
    '#00B5BC', '#08B1DC', '#5CA8EE', '#89A0EC', '#C291D7', '#E087B8',
    // 下の帯の中の段
    '#009095', '#028CAF', '#2F86C9', '#657FC7', '#9E6FB3', '#BB6595',
    // 下の帯の濃の段
    '#016C70', '#006984', '#00659F', '#1D4063', '#7B4F90', '#974473',
  ]
  it('数と値と並びが期待の表と一字も違わない(帯ごと・段ごとの行の順。上の帯の明 → 中 → 濃 → 下の帯の明 → 中 → 濃)', () => {
    assert.deepEqual([...PIN_SWATCHES], EXPECTED_ROWS.flat())
  })
  it('PIN_SWATCH_COLUMNS は 6・PIN_SWATCH_ROWS_PER_BAND は 3 で、数は 2 × 列 × 段', () => {
    assert.equal(PIN_SWATCH_COLUMNS, 6)
    assert.equal(PIN_SWATCH_ROWS_PER_BAND, 3)
    assert.equal(PIN_SWATCHES.length, 2 * PIN_SWATCH_COLUMNS * PIN_SWATCH_ROWS_PER_BAND)
  })
  it('全部が hexColorSchema を通り、重ならず、既定の 2 色(藍・金)を含む', () => {
    for (const c of PIN_SWATCHES) assert.equal(hexColorSchema.safeParse(c).success, true, c)
    assert.equal(new Set(PIN_SWATCHES).size, PIN_SWATCHES.length)
    assert.ok(PIN_SWATCHES.includes(DEFAULT_BASE.want_to_go))
    assert.ok(PIN_SWATCHES.includes(DEFAULT_BASE.visit_again))
  })
  it('見本ごとに日本語と英語の名前がある(読み上げの名前)・数が同じ・藍と金の名前', () => {
    for (const c of PIN_SWATCHES) {
      assert.equal(typeof ja.web.displaySettings.swatchNames[c.slice(1)], 'string', c)
      assert.equal(typeof en.web.displaySettings.swatchNames[c.slice(1)], 'string', c)
    }
    assert.equal(Object.keys(ja.web.displaySettings.swatchNames).length, PIN_SWATCHES.length)
    assert.equal(Object.keys(en.web.displaySettings.swatchNames).length, PIN_SWATCHES.length)
    // 読み上げで聞き分けられるよう、名前は重ならない
    assert.equal(new Set(Object.values(ja.web.displaySettings.swatchNames)).size, PIN_SWATCHES.length)
    assert.equal(new Set(Object.values(en.web.displaySettings.swatchNames)).size, PIN_SWATCHES.length)
    assert.equal(ja.web.displaySettings.swatchNames['1D4063'], '藍')
    assert.equal(ja.web.displaySettings.swatchNames['C8984D'], '金')
  })
  it('Q6 の案 Q: 新しいリストの初めの色(LIST_COLOR_INITIAL)は置かない', () => {
    assert.equal('LIST_COLOR_INITIAL' in pinColors, false)
  })
})

describe('S-9 isSwatch', () => {
  it('見本の値で真', () => {
    for (const c of PIN_SWATCHES) assert.equal(isSwatch(c), true, c)
  })
  it('null・見本の外の #123456・小文字の見本は偽', () => {
    assert.equal(isSwatch(null), false)
    assert.equal(isSwatch('#123456'), false)
    assert.equal(isSwatch('#1d4063'), false)
  })
})

describe('S-10 storedBase', () => {
  it('既定の見本(行きたいの藍・また行きたいの金)は null', () => {
    assert.equal(storedBase('want_to_go', '#1D4063'), null)
    assert.equal(storedBase('visit_again', '#C8984D'), null)
  })
  it('ほかの見本はその値(行きたいの金・また行きたいの藍も既定ではない)', () => {
    for (const c of PIN_SWATCHES) {
      if (c !== '#1D4063') assert.equal(storedBase('want_to_go', c), c, c)
      if (c !== '#C8984D') assert.equal(storedBase('visit_again', c), c, c)
    }
  })
})

describe('S-11 swatchCheckInk(選んだ丸の中のチェックの色。真 = 墨・偽 = 白)', () => {
  it('明るい丸は真(金・明るい赤)・暗い丸は偽(藍・濃い赤)', () => {
    assert.equal(swatchCheckInk('#C8984D'), true)
    assert.equal(swatchCheckInk('#1D4063'), false)
    assert.equal(swatchCheckInk('#EC8594'), true)
    assert.equal(swatchCheckInk('#A04153'), false)
  })
})
