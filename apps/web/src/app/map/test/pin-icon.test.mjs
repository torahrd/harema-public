// T-W6: ピンのアイコン(ソースの照合)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const pin = read('../pin.tsx')
const screen = read('../map-screen.tsx')
const css = read('../../globals.css')

describe('T-W6 pin.tsx のアイコン', () => {
  it('Pin が mark(basic・icon・mono)と base(基本の色。null = 既定)を受ける。icon の prop は無い', () => {
    assert.match(pin, /export function Pin\(\{ status, mark, base \}/)
    assert.ok(pin.includes("mark.kind === 'icon'"))
    assert.ok(!/export function Pin\([^)]*\bicon\b/.test(pin))
  })
  it('アイコンの <text> に fill が在る(根の fill="none" に消されない)', () => {
    const text = pin.slice(pin.indexOf('<text'), pin.indexOf('</text>'))
    assert.match(text, /fill=\{again \? 'var\(--fg-1\)' : 'var\(--pin-want-glyph\)'\}/)
    assert.match(text, /fontSize="12"/)
    assert.match(text, /x="12"/)
  })
  it('アイコンの字体は本文の字体が先で、絵文字の字体の後ろに総称があり、style で渡す(属性に戻さない)', () => {
    const font = pin.slice(pin.indexOf('const ICON_FONT'), pin.indexOf('/**', pin.indexOf('const ICON_FONT')))
    assert.ok(font.indexOf('--font-noto-sans,') < font.indexOf('Apple Color Emoji'))
    assert.ok(font.indexOf('--font-noto-sans-jp') < font.indexOf('Apple Color Emoji'))
    assert.ok(font.indexOf('Noto Color Emoji') < font.lastIndexOf('sans-serif'))
    assert.ok(pin.includes('style={{ fontFamily: ICON_FONT }}'))
    assert.ok(!pin.includes('fontFamily={'))
  })
  it('また行きたいは絵の下に r 7.5 の丸い地(--pin-plain-fill)を敷く', () => {
    assert.match(pin, /<circle cx="12" cy="11" r="7\.5" fill="var\(--pin-plain-fill\)"/)
  })
  it('輪郭の path・状態の色は今のまま(アイコンありでも PIN_OUTLINE_PATH と状態の色を使う)', () => {
    const icon = pin.slice(pin.indexOf('function IconPin'), pin.indexOf('function MonoPin'))
    assert.ok(icon.includes('PIN_OUTLINE_PATH'))
    assert.ok(icon.includes('fill={colors.fill}') && icon.includes('stroke={colors.stroke}'))
    // 状態の色は colors(基本の色が null の間は CSS_COLORS = 今の CSS 変数)から取る(W-1)
    assert.match(pin.slice(pin.indexOf('export function Pin')), /d=\{PIN_OUTLINE_PATH\} fill=\{colors\.fill\} stroke=\{colors\.stroke\} strokeWidth="1\.7"/)
  })
})

// 行きたいのピンの値(所有者 2026-12-13 17:45 JST「ピンは明るい外観と同じ色」)。iPhone の PIN_TOKENS_* との一字ごとの照らしは mobile の U-24。
describe('T-W6d 行きたいのピンの札の値(globals.css)', () => {
  const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
  const light = css.slice(css.indexOf(':root {'), darkStart)
  const dark = css.slice(darkStart, css.indexOf('.theme-light {'))
  const decl = (block, name) => block.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1]?.toUpperCase()
  it('明: stroke #1D4063・fill #BCCDDD・glyph #171918(--fg-1 と同じ値)', () => {
    assert.equal(decl(light, '--pin-want-stroke'), '#1D4063')
    assert.equal(decl(light, '--pin-want-fill'), '#BCCDDD')
    assert.equal(decl(light, '--pin-want-glyph'), '#171918')
    assert.equal(decl(light, '--fg-1'), '#171918')
  })
  it('暗: 明と同じ値(stroke #1D4063・fill #BCCDDD・glyph #171918)', () => {
    assert.equal(decl(dark, '--pin-want-stroke'), '#1D4063')
    assert.equal(decl(dark, '--pin-want-fill'), '#BCCDDD')
    assert.equal(decl(dark, '--pin-want-glyph'), '#171918')
  })
  it('暗い外観の --fg-1 は #FAFAFA のまま(また行きたいのアイコンの字)', () => {
    assert.equal(decl(dark, '--fg-1'), '#FAFAFA')
  })
})

describe('T-W6 地図の画面が pinMarkFor の値を渡す', () => {
  it('絞りを通した行だけをピンにし、pinIconFor の値を Pin に渡す', () => {
    assert.ok(screen.includes('filterByList(allSavedPlaces, activeListId)'))
    assert.ok(screen.includes('savedPlaces.map('))
    assert.ok(screen.includes('mark={pinMarkFor(marker.listIds, lists, activeListId, pinSettings.listMode)}'))
    assert.ok(screen.includes("base={marker.status === 'visit_again' ? pinSettings.visitAgainColor : pinSettings.wantToGoColor}"))
  })
  it('持っている絞りの id は resolveSelectedList を通してから使う', () => {
    assert.ok(screen.includes('resolveSelectedList(selectedListId, lists)'))
  })
})

// W-1: 基本の色が null の間、Pin の出力は今と同じ属性(CSS 変数)のまま。もういいの灰色(一覧の地図)も変わらない。
describe('W-1 基本の色が null の時の属性は今と同じ(CSS 変数)', () => {
  const table = pin.slice(pin.indexOf('const CSS_COLORS'), pin.indexOf('/** `base` が null なら'))
  it('CSS_COLORS は今のトークンそのもの(行きたい: fill・stroke・輪の stroke / また行きたい: fill・stroke・core)', () => {
    assert.ok(table.includes("want_to_go: { fill: 'var(--pin-want-fill)', stroke: 'var(--pin-want-stroke)', inner: 'var(--pin-want-stroke)' }"))
    assert.ok(table.includes("visit_again: { fill: 'var(--pin-again-fill)', stroke: 'var(--pin-again-stroke)', inner: 'var(--pin-again-core)' }"))
  })
  it('colorsFor は base が null なら CSS_COLORS をそのまま返し、直の値を入れない', () => {
    assert.match(pin, /if \(base === null\) return CSS_COLORS\[status\]/)
  })
  it('また行きたい・行きたいの形(輪郭の太さ 1・1.7・内の円 r 3.3・3.6)は今のまま', () => {
    const body = pin.slice(pin.indexOf('export function Pin'))
    assert.ok(body.includes('strokeWidth="1" />'))
    assert.ok(body.includes('<circle cx="12" cy="11" r="3.3" fill={colors.inner} />'))
    assert.ok(body.includes('<circle cx="12" cy="11" r="3.6" stroke={colors.inner} strokeWidth="1.7" />'))
  })
  it('一覧の地図のもういいの灰色(list-pin.tsx の no_thanks)は変わらない', () => {
    const list = read('../../saved/list-pin.tsx')
    assert.ok(list.includes("fill: 'var(--pin-plain-fill)'"))
    assert.ok(list.includes("stroke: 'var(--fg-muted)'"))
    assert.ok(list.includes("status !== 'no_thanks'"))
  })
})

// W-3: モノトーンのピンの描画の属性は MONO_PIN のとおり(値そのものは S-5)。
describe('W-3 モノトーンのピン', () => {
  const mono = pin.slice(pin.indexOf('function MonoPin'), pin.indexOf('/**\n * 状態別ピン'))
  it('MONO_PIN[scheme][status] の値を輪郭・下地の丸・色の丸に当てる。色の丸の fill はリストの色', () => {
    assert.ok(mono.includes('MONO_PIN[scheme][status]'))
    assert.ok(mono.includes('<path d={PIN_OUTLINE_PATH} fill={spec.fill} stroke={spec.stroke} strokeWidth={spec.strokeWidth} />'))
    assert.ok(mono.includes('spec.under !== null && <circle cx={cx} cy={cy} r={spec.under.r} fill={spec.under.fill} />'))
    assert.ok(mono.includes('r={spec.dot.r}'))
    assert.ok(mono.includes('fill={color}'))
    assert.ok(mono.includes('stroke={spec.dot.edge?.color}') && mono.includes('strokeOpacity={spec.dot.edge?.opacity}') && mono.includes('strokeWidth={spec.dot.edge?.width}'))
  })
  it('影は今の --pin-shadow・基本の色(base)を受けない', () => {
    assert.ok(mono.includes("filter: 'drop-shadow(var(--pin-shadow))'"))
    assert.ok(!mono.includes('base'))
  })
  it('Pin は mono の時 MonoPin を返し、基本の色に左右されない(mark.kind の判定が colorsFor より先)', () => {
    const body = pin.slice(pin.indexOf('export function Pin'))
    assert.ok(body.indexOf("mark.kind === 'mono'") < body.indexOf('colorsFor('))
  })
})
