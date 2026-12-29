// メモの一覧の画面の検査(screen.sh が呼ぶ)。架空の行の頁(fixture.tsx)を WebKit と Chromium で動かし、寸法・動き・Google の呼び出しを照らす。
// 引数: --base-url <url> [--only T3,T5] [--engine webkit|chromium] [--shots <置き場>] [--measure]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'

const { values: args } = parseArgs({
  options: {
    'base-url': { type: 'string' },
    only: { type: 'string' },
    engine: { type: 'string' },
    shots: { type: 'string' },
    measure: { type: 'boolean', default: false },
  },
})
const base = args['base-url']
if (base === undefined) throw new Error('--base-url が要る')
const root = new URL('../../../../../../../', import.meta.url)
const playwright = createRequire(new URL('tools/line-metrics/package.json', root))('playwright')

const only = args.only?.split(',')
const tests = []
const test = (group, name, run) => {
  if (only === undefined || only.includes(group)) tests.push({ group, name, run })
}

// ── 道具 ─────────────────────────────────────────────────────────────────────

/** Google の代わり。`window.places` に取った店の番号を積む。`window.placesFail` の間は失敗する。 */
const FAKE_MAPS = `(() => {
  const maps = window.google.maps
  class Place {
    constructor({ id }) { this.id = id }
    async fetchFields() {
      window.places.push(this.id)
      if (window.placesFail) throw new Error('fail')
      this.displayName = '店 ' + this.id
    }
  }
  maps.Settings = { getInstance: () => ({}) }
  maps.importLibrary = async () => ({ Place })
  maps.__ib__()
})()`

const SIZES = [[393, 852], [375, 667], [320, 568], [430, 932]]

/** 落ちた時に添える、最後に開いた頁の誤り。 */
let lastErrors = []

async function openPage(browser, options = {}) {
  const { width = 393, height = 852, rows = 'B', scheme = 'light', reduced = false, script = true, fail = false } = options
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    locale: 'ja-JP',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  const errors = []
  lastErrors = errors
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    // 開発の server の更新の線(websocket)が張れない知らせと、わざと落とした script の知らせは数えない。
    if (message.type() === 'error' && !/WebSocket|webpack-hmr|maps\.googleapis|Failed to load resource|could not load|fail/.test(message.text())) {
      errors.push(message.text())
    }
  })
  await page.route('https://maps.googleapis.com/**', (route) =>
    script ? route.fulfill({ contentType: 'text/javascript', body: FAKE_MAPS }) : route.abort(),
  )
  // 位置は台本が答える(許す・断る・時間切れ・遅らせるを、2 つのブラウザで同じにする)。
  await page.addInitScript((placesFail) => {
    window.places = []
    window.placesFail = placesFail
    window.geo = { count: 0, waiting: [] }
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok, ng) => {
          window.geo.count += 1
          window.geo.waiting.push({ ok, ng })
        },
      },
    })
  }, fail)
  await page.goto(`${base}/zz-memo-list?rows=${rows}`)
  await page.waitForFunction(() => window.memoTest !== undefined)
  await page.evaluate(() => document.fonts.ready)
  // 開発の server の印は、本番に無く、Tab キーの焦点も取る。
  await page.evaluate(() => document.querySelectorAll('nextjs-portal').forEach((element) => element.remove()))
  await page.waitForTimeout(400)
  return { page, errors, close: () => context.close() }
}

/** 替えた状態が描かれるまで待つ。 */
const drawn = (page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
const set = async (page, patch) => {
  await page.evaluate((value) => window.memoTest.set(value), patch)
  await drawn(page)
}
const calls = (page, name) =>
  page.evaluate((key) => window.memoTest.calls.filter(([k]) => k === key).map(([, value]) => value), name)
const clearCalls = (page) => page.evaluate(() => void (window.memoTest.calls.length = 0))
const CURRENT = '.ml-page:not([inert])'
const inPage = (page, selector) => page.locator(`${CURRENT} ${selector}`)
const tab = (page, name) => page.getByRole('tab', { name, exact: true })
const ids = (page) => page.$$eval(`${CURRENT} [data-row]`, (rows) => rows.map((row) => row.dataset.row))
const scrollPage = (page, top) =>
  page.evaluate(([selector, value]) => void (document.querySelector(selector).scrollTop = value), [CURRENT, top])
const topOf = (page) => page.evaluate((selector) => document.querySelector(selector).scrollTop, CURRENT)
/** 指の払いの代わり(目当てを置かない、横の送り)。 */
const swipeTo = (page, index) =>
  page.evaluate((to) => {
    const pager = document.querySelector('.ml-pager')
    pager.scrollTo({ left: to * pager.clientWidth, behavior: 'smooth' })
  }, index)
const pagerAt = (page) =>
  page.evaluate(() => {
    const pager = document.querySelector('.ml-pager')
    return pager.scrollLeft / pager.clientWidth
  })
const settle = async (page, index) => {
  await page.waitForFunction((to) => {
    const pager = document.querySelector('.ml-pager')
    return Math.abs(pager.scrollLeft / pager.clientWidth - to) < 0.01
  }, index)
  await page.waitForTimeout(250)
}
const near = (actual, expected, by, label) =>
  assert.ok(Math.abs(actual - expected) <= by, `${label}: ${actual}(期待 ${expected} ± ${by})`)
const css = (locator, name, pseudo) =>
  locator.evaluate((element, [key, side]) => getComputedStyle(element, side).getPropertyValue(key), [name, pseudo])

const rowIn = (page, id) => inPage(page, `[data-row="${id}"]`)
const nameOf = (page, id) => rowIn(page, id).locator('.ml-shop .memo-name')
const box = async (locator) => {
  const found = await locator.boundingBox()
  assert.ok(found !== null, `見えない: ${locator}`)
  return found
}
/** 新しい店の行(fixture の `shop` の引数)。 */
const fresh = (id, over = {}) => [
  id, over.order ?? 2000, `新しい店 ${id}`, over.genre ?? null, '代官山', over.lists ?? [], over.status ?? 'want_to_go', null,
]
const writeUnder = (page, afterId) => set(page, { write: { afterId, status: 'want_to_go' }, freshId: null })
const save = (page, id, over) => set(page, { write: null, freshId: id, add: [fresh(id, over)] })
const openControls = (page) => page.getByRole('button', { name: '絞り込みと並べ替えを出す' }).click()
const pickSort = async (page, from, to) => {
  await page.locator('.ml-ct-main').getByRole('button', { name: from }).click()
  await page.locator('.ml-dd').getByRole('button', { name: to, exact: true }).click()
}
const sortLabel = async (page) => (await page.locator('.ml-ct-main').innerText()).trim()
const banner = (page) => page.locator('.ml-banner')
const HERE = { latitude: 35.68, longitude: 139.77 }
/** 一番新しい位置の要求に答える。 */
const answer = async (page, kind) => {
  await page.evaluate(
    ([how, coords]) => {
      const { ok, ng } = window.geo.waiting.at(-1)
      if (how === 'here') ok({ coords })
      else ng({ code: how === 'denied' ? 1 : 3, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
    },
    [kind, HERE],
  )
  await drawn(page)
}
const geoCount = (page) => page.evaluate(() => window.geo.count)
const places = (page) => page.evaluate(() => [...window.places])
/** 今の頁で、上のタブと下の帯の分を除いて見えている、店名を Google から取る行。 */
const seenNow = (page) =>
  page.evaluate((selector) => {
    const root = document.querySelector(selector)
    const tabs = document.querySelector('.memo-tabs').getBoundingClientRect().bottom
    const bottom = root.getBoundingClientRect().bottom - 82
    return [...root.querySelectorAll('[data-row^="n"]')]
      .filter((row) => {
        const { top, height } = row.getBoundingClientRect()
        return top + height * 0.99 > tabs && top + height * 0.01 < bottom
      })
      .map((row) => `g-${row.dataset.row}`)
  }, CURRENT)
const UNAVAILABLE = '店舗の情報を読み込めませんでした。'
const NEWEST = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']

// ── T2 見た目 ────────────────────────────────────────────────────────────────

/** 決まった見た目の実測(mock14/measure.json の「一覧」)。幅 359 以下は狭い組み。並びは 左・上・幅・高さ・字・行の高さ。 */
const measured = (width) => {
  const narrow = width <= 359
  const x = narrow ? 108 : 126
  return {
    '.memo-tabs-mark': [x, 78, 5, 17, 18, 28],
    'tab:すべて': [x, 102, 54, 48, 18, 48],
    'tab:夜': [narrow ? 182 : 206, 102, 18, 48, 18, 48],
    '.ml-plus': [width - (narrow ? 48.5 : 54.5), 162, 44, 40, 14, 40],
    '[data-row="a1"] .ml-shop .memo-name': [x, 203, 90, 28, 18, 28],
    '[data-row="a1"] .memo-line': [x, 241, 19.5, 1, 13, 20],
    '[data-row="a1"] .memo-place-text': [x + 26.5, 231, 26, 20, 13, 20],
    '[data-row="a2"] .ml-genre': [narrow ? 46 : 62, 265, 42, 53, 14, 28],
    '[data-row="a2"] .ml-shop .memo-name': [x, 276, 126, 28, 18, 28],
    '.ml-pen svg': [x - 2.5, 644, 23, 23, 18, 28],
    'div.ml-heading': [0, 689, width, 64, 14, 28],
  }
}
test('T2', '寸法と字の大きさ(4 つの大きさ)', async (browser) => {
  const wrong = []
  for (const [width, height] of SIZES) {
    const { page, close } = await openPage(browser, { width, height, rows: 'A' })
    for (const [selector, expected] of Object.entries(measured(width))) {
      const target = selector.startsWith('tab:') ? tab(page, selector.slice(4)) : page.locator(selector).first()
      const actual = await target.evaluate((element) => {
        const { left, top, width: w, height: h } = element.getBoundingClientRect()
        const { fontSize, lineHeight } = getComputedStyle(element)
        return [left, top, w, h, Number.parseFloat(fontSize), Number.parseFloat(lineHeight)]
      })
      const ok = expected.every((value, i) => Math.abs(value - actual[i]) <= (i < 4 ? 1 : 0))
      if (!ok) wrong.push(`${width} ${selector}: ${actual.join(' ')}(期待 ${expected.join(' ')})`)
    }
    await close()
  }
  assert.deepEqual(wrong, [])
})
const COLORS = {
  light: { bg: 'rgb(255, 255, 255)', ink: 'rgb(38, 38, 38)', sub: 'rgb(107, 107, 107)' },
  dark: { bg: 'rgb(0, 0, 0)', ink: 'rgb(238, 238, 238)', sub: 'rgb(160, 160, 160)' },
}
const NIGHT = 'rgb(101, 127, 199)'
const TEA = 'rgb(118, 177, 113)'
const TRIP = 'rgb(219, 146, 101)'
for (const scheme of ['light', 'dark']) {
  test('T2', `色・タブの線・場所の線・見出し(${scheme})`, async (browser) => {
    const { bg, ink, sub } = COLORS[scheme]
    const { page, errors, close } = await openPage(browser, { rows: 'A', scheme, height: 1000 })
    assert.equal(await css(page.locator('main.memo'), 'background-color'), bg)
    assert.equal(await css(nameOf(page, 'a1'), 'color'), ink)
    for (const selector of ['.ml-genre', '.memo-place-text', 'div.ml-heading', '.ml-fold', '.ml-pen']) {
      assert.equal(await css(inPage(page, selector).first(), 'color'), sub, selector)
    }
    assert.equal(await css(page.locator('.ml-plus'), 'color'), sub)
    assert.equal(await css(inPage(page, '.ml-pen'), 'opacity'), '0.75')
    assert.equal(await css(tab(page, 'お茶'), 'color'), sub)
    for (const [name, width, color] of [['すべて', 19.5, ink], ['夜', 18, NIGHT], ['お茶', 19.5, TEA], ['旅先', 19.5, TRIP]]) {
      const line = await tab(page, name).evaluate((element) => {
        const style = getComputedStyle(element, '::after')
        return [Number.parseFloat(style.width), style.height, style.backgroundColor]
      })
      near(line[0], width, 0.1, `${name} の線`)
      assert.deepEqual(line.slice(1), ['1px', color], name)
    }
    const segments = (id) =>
      rowIn(page, id).locator('.memo-line > i').evaluateAll((parts) =>
        parts.map((part) => {
          const { left, right, height } = part.getBoundingClientRect()
          return { left, right, height, color: getComputedStyle(part).backgroundColor }
        }),
      )
    const twoLists = await segments('a7')
    assert.deepEqual(twoLists.map(({ color }) => color), [NIGHT, TEA])
    near(twoLists[0].right, twoLists[1].left, 0.05, '色の境目')
    near(twoLists[0].right - twoLists[0].left, 9.75, 0.05, '等分')
    near(twoLists[1].right - twoLists[0].left, 19.5, 0.05, '線の長さ')
    assert.equal(twoLists[0].height, 1)
    assert.deepEqual((await segments('a3')).map(({ color }) => color), [sub])
    assert.deepEqual(await inPage(page, '.ml-heading').allInnerTexts(), ['また行きたい', 'もういい'])
    assert.deepEqual(await ids(page), NEWEST)
    assert.equal(await page.locator('.ml-pager.memo-enter-rows').count(), 1)
    assert.equal(await page.locator('.ml-ct.memo-enter-controls').count(), 1)
    await set(page, { genres: ['お茶'] })
    assert.equal(await css(page.locator('.ml-ct-clear'), 'color'), sub, '×')
    assert.deepEqual(errors, [])
    await close()
  })
}
test('T2', '店が無い時の末尾のペンは 20 下。絞って 0 件の「すべて見る」は 18', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'none' })
  near((await box(inPage(page, '.ml-pen'))).y, 50 + 140 + 20, 1, 'ペンの上')
  await set(page, { rows: 'A' })
  assert.equal(await css(inPage(page, '.ml-pen'), 'margin-top'), '0px')
  await set(page, { genres: ['ラーメン'] })
  assert.equal(await css(inPage(page, '.ml-all'), 'font-size'), '18px')
  await close()
})

test('T2', '幅 320 で絞って 0 件の文が 2 行になる時は、語の切れ目で折れる', async (browser) => {
  const { page, close } = await openPage(browser, { width: 320 })
  await set(page, { genres: ['ラーメン'] })
  const lines = await inPage(page, '.ml-none').evaluate((node) => {
    const text = node.firstChild
    const range = document.createRange()
    const found = []
    let bottom = -Infinity
    for (let i = 0; i < text.length; i += 1) {
      range.setStart(text, i)
      range.setEnd(text, i + 1)
      const box = range.getBoundingClientRect()
      if (box.top >= bottom) found.push('')
      if (box.top >= bottom) bottom = box.bottom
      found[found.length - 1] += text.data[i]
    }
    return found
  })
  assert.deepEqual(lines, ['当てはまる店が', 'ありません。'])
  await close()
})

// ── T3 払い ──────────────────────────────────────────────────────────────────

test('T3', '払うと 1 回だけ知らせ、上の印が跳ねずに付いて動く', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await page.evaluate(() => {
    window.marks = []
    const step = () => {
      const pager = document.querySelector('.ml-pager')
      window.marks.push([
        pager.scrollLeft / pager.clientWidth,
        new DOMMatrix(getComputedStyle(document.querySelector('.memo-tabs-mark')).transform).m41,
      ])
      window.marksFrame = requestAnimationFrame(step)
    }
    step()
  })
  await swipeTo(page, 1)
  await settle(page, 1)
  const marks = await page.evaluate(() => (cancelAnimationFrame(window.marksFrame), window.marks))
  assert.deepEqual(await calls(page, 'list'), ['l1'])
  assert.ok(marks.some(([at]) => at > 0.1 && at < 0.9), '途中の位置を測れていない')
  const [first, last] = await page.$$eval('[role="tab"]', (tabs) => tabs.slice(0, 2).map((t) => t.offsetLeft))
  let before = -Infinity
  for (const [at, x] of marks) {
    assert.ok(x >= before - 0.5, `印が戻った: ${before} → ${x}(${at})`)
    near(x, first + (last - first) * at, (last - first) * 0.35, `払い ${at} の印`)
    before = x
  }
  near(before, last, 0.5, '着いた後の印')
  assert.deepEqual(errors, [])
  await close()
})
test('T3', '書いている間に払うと、1 回だけ知らせ、書く行が閉じて隣のリストになる', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await writeUnder(page, 'a1')
  await page.locator('[data-memo-write] input').fill('SAMPLE')
  await page.waitForTimeout(300)
  // 台本の送りは overflow が hidden でも動くので、指で払えることは値で見る。
  assert.equal(await css(page.locator('.ml-pager'), 'overflow-x'), 'auto')
  await swipeTo(page, 1)
  await settle(page, 1)
  assert.deepEqual(await calls(page, 'list'), ['l1'])
  assert.equal(await page.locator('[data-memo-write]').count(), 0)
  assert.equal(await tab(page, '夜').getAttribute('aria-selected'), 'true')
  assert.equal(await page.locator(CURRENT).getAttribute('data-page'), 'l1')
  near(await pagerAt(page), 1, 0.01, '頁の位置')
  assert.equal(await css(page.locator('.ml-head'), 'opacity'), '1')
  assert.deepEqual(errors, [])
  await close()
})
test('T3', '「すべて」から 4 つ目のタブを押しても、途中のタブを知らせない', async (browser) => {
  const { page, close } = await openPage(browser)
  await tab(page, '旅先').click()
  await settle(page, 3)
  assert.deepEqual(await calls(page, 'list'), ['l3'])
  assert.equal(await tab(page, '旅先').getAttribute('aria-selected'), 'true')
  await tab(page, 'すべて').click()
  await settle(page, 0)
  assert.deepEqual(await calls(page, 'list'), ['l3', null])
  await close()
})
test('T3', 'タブを押して動く途中で指が触れて戻すと、戻した頁で止まる', async (browser) => {
  const { page, close } = await openPage(browser)
  await tab(page, '旅先').click()
  await page.waitForTimeout(60)
  await page.evaluate(() => {
    const pager = document.querySelector('.ml-pager')
    pager.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    pager.scrollTo({ left: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(1300)
  near(await pagerAt(page), 0, 0.01, '触れた後の頁')
  assert.equal((await calls(page, 'list')).at(-1), null)
  await close()
})
test('T3', '外から listId を替えると、動かさずに合う', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { listId: 'l2' })
  await page.waitForTimeout(50)
  near(await pagerAt(page), 2, 0.01, '頁の位置')
  await page.waitForTimeout(300)
  assert.deepEqual(await calls(page, 'list'), [])
  await page.setViewportSize({ width: 430, height: 852 })
  await page.waitForTimeout(300)
  near(await pagerAt(page), 2, 0.01, '幅が変わった後')
  assert.deepEqual(await calls(page, 'list'), [])
  await close()
})

test('T3', '選んだタブをもう一度押すと頭へ。下へ送ると寄り、「＋」が消える', async (browser) => {
  const { page, close } = await openPage(browser)
  const looks = async (tight, plusShown = !tight) => {
    await page.waitForTimeout(400)
    const line = await tab(page, 'すべて').evaluate((element) => {
      const { height, width } = getComputedStyle(element, '::after')
      return [height, Number.parseFloat(width)]
    })
    assert.equal(line[0], tight ? '3px' : '1px')
    near(line[1], tight ? 54 : 19.5, 0.5, '線の長さ')
    near((await box(tab(page, 'すべて'))).y, tight ? 66 : 102, 1, 'タブの上')
    assert.equal(await css(page.locator('.memo-tabs-mark'), 'opacity'), tight ? '0' : '1')
    assert.equal(await css(page.locator('.ml-ct'), 'opacity'), plusShown ? '1' : '0')
    assert.equal(await page.locator('.ml-ct').evaluate((element) => element.inert), !plusShown)
  }
  await scrollPage(page, 10)
  await looks(false)
  await scrollPage(page, 200)
  await looks(true)
  await tab(page, 'すべて').click()
  await page.waitForFunction((selector) => document.querySelector(selector).scrollTop === 0, CURRENT)
  await looks(false)
  assert.deepEqual(await calls(page, 'list'), [])
  // 開いている時と、絞っている時は残る。
  await openControls(page)
  await scrollPage(page, 200)
  await looks(true, true)
  await page.getByRole('button', { name: '絞り込みと並べ替えを隠す' }).click()
  await looks(true)
  await set(page, { genres: ['イタリアン', '鮨', 'インドネシア料理', 'お茶', '韓国料理', 'ビストロ', '和食蕎麦'] })
  await page.setViewportSize({ width: 393, height: 500 })
  await scrollPage(page, 100)
  await looks(true, true)
  await close()
})
test('T3', '地図から前に出るたびに、全部の頁が動きなしで一番上。同じ描画で書き始めても、戻る所は一番上', async (browser) => {
  const { page, close } = await openPage(browser)
  const tops = () => page.$$eval('.ml-page', (pages) => pages.map((one) => one.scrollTop))
  const scrollAll = async () => {
    await page.$$eval('.ml-page', (pages) => pages.forEach((one, i) => void (one.scrollTop = [200, 150, 100, 0][i])))
    await page.waitForTimeout(400)
    assert.deepEqual(await tops(), [200, 150, 100, 0])
  }
  await scrollAll()
  await set(page, { active: false })
  await set(page, { active: true })
  assert.deepEqual(await tops(), [200, 150, 100, 0], '店や設定から戻った時')
  await set(page, { active: false })
  await set(page, { active: true, openedAt: 1 })
  assert.deepEqual(await tops(), [0, 0, 0, 0])
  await page.waitForTimeout(400)
  assert.equal(await page.locator('.memo-tabs').getAttribute('data-tight'), null)
  await scrollAll()
  await set(page, { active: false })
  await set(page, { active: true, openedAt: 2, write: { afterId: 'a3', status: 'want_to_go' } })
  await page.waitForTimeout(100)
  near((await box(page.locator('[data-memo-write]'))).y, 96, 1, '書く行の高さ')
  await set(page, { write: null })
  await page.waitForTimeout(100)
  assert.deepEqual(await tops(), [0, 0, 0, 0], '書くのをやめた後')
  await close()
})
test('T3', '寄せは頁ごと。Tab キーを押し続けても、頁が替わらない', async (browser) => {
  const { page, close } = await openPage(browser)
  await scrollPage(page, 200)
  await tab(page, '夜').click()
  await settle(page, 1)
  assert.equal(await page.locator('.memo-tabs').getAttribute('data-tight'), null)
  await tab(page, 'すべて').click()
  await settle(page, 0)
  assert.equal(await page.locator('.memo-tabs').getAttribute('data-tight'), '')
  await set(page, { rows: 'A' })
  await clearCalls(page)
  const focused = new Set()
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab')
    focused.add(await page.evaluate(() => document.activeElement?.closest('[data-page]')?.dataset.page ?? ''))
  }
  await page.waitForTimeout(300)
  assert.deepEqual([...focused].toSorted(), ['', 'all'])
  assert.deepEqual(await calls(page, 'list'), [])
  near(await pagerAt(page), 0, 0.01, '頁')
  await close()
})

// ── T4 絞り込みと並べ替え ──────────────────────────────────────────────────────

test('T4', '「＋」で 2 つ出て、複数のジャンルで絞れ、× で外れる', async (browser) => {
  const { page, errors, close } = await openPage(browser, { rows: 'A' })
  assert.equal(await page.locator('.ml-ct-item').count(), 0)
  await openControls(page)
  assert.deepEqual((await page.locator('.ml-ct-item').allInnerTexts()).map((text) => text.trim()), ['ジャンル', '新しい順'])
  await page.locator('.ml-ct-side').getByRole('button', { name: 'ジャンル' }).click()
  const panel = page.locator('.ml-dd')
  assert.deepEqual(await panel.getByRole('button').allInnerTexts(), ['決定', 'すべて', 'イタリアン', 'お茶', 'ビストロ', '韓国料理', '和食蕎麦'])
  await panel.getByRole('button', { name: 'イタリアン' }).click()
  await panel.getByRole('button', { name: 'お茶' }).click()
  assert.equal(await panel.getByRole('button', { name: 'お茶' }).getAttribute('aria-pressed'), 'true')
  await panel.getByRole('button', { name: '決定' }).click()
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await ids(page), ['a2', 'a3', 'a4'])
  const label = page.locator('.ml-ct-side .ml-ct-item')
  assert.equal(await label.innerText(), 'ジャンル 2')
  assert.equal(await inPage(page, '.ml-pen').count(), 0)
  await page.getByRole('button', { name: '絞り込みと並べ替えを隠す' }).click()
  assert.equal(await label.innerText(), 'ジャンル 2')
  await page.getByRole('button', { name: '外す' }).click()
  assert.deepEqual(await ids(page), NEWEST)
  assert.equal(await inPage(page, '.ml-pen').count(), 1)
  assert.equal(await label.count(), 0)
  assert.deepEqual(errors, [])
  await close()
})
test('T4', '並べ替え 4 つの並びと、当てはまる店が無い時', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  await openControls(page)
  await pickSort(page, '新しい順', '古い順')
  assert.deepEqual(await ids(page), ['a6', 'a5', 'a4', 'a3', 'a2', 'a1', 'a8', 'a7'])
  await pickSort(page, '古い順', '場所ごと')
  assert.deepEqual(await ids(page), ['a2', 'a4', 'a6', 'a3', 'a1', 'a5', 'a7', 'a8'])
  await pickSort(page, '場所ごと', 'ジャンルごと')
  assert.deepEqual(await ids(page), ['a3', 'a4', 'a2', 'a5', 'a1', 'a6', 'a8', 'a7'])
  await pickSort(page, 'ジャンルごと', '新しい順')
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { genres: ['ラーメン'] })
  assert.match(await inPage(page, '.ml-none').innerText(), /^当てはまる店がありません。\s+すべて見る$/)
  await inPage(page, '.ml-all').click()
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { rows: 'none' })
  assert.equal(await inPage(page, '.ml-none').count(), 0)
  assert.equal(await inPage(page, '.ml-pen').count(), 1)
  await close()
})
test('T4', '行のジャンルでそのジャンルだけになり、もう一度で戻る。「もういい」は閉じて始まる', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  const genre = page.locator(CURRENT).getByRole('button', { name: 'イタリアンだけにする' })
  await genre.first().click()
  assert.deepEqual(await ids(page), ['a3', 'a4'])
  assert.deepEqual(await calls(page, 'genres'), [['イタリアン']])
  await genre.first().click()
  assert.deepEqual(await ids(page), NEWEST)
  await scrollPage(page, 200)
  const fold = inPage(page, '.ml-fold')
  assert.equal(await fold.getAttribute('aria-expanded'), 'false')
  await fold.click()
  assert.deepEqual(await ids(page), [...NEWEST, 'a9'])
  await page.waitForFunction((selector) => document.querySelector(selector).scrollTop > 210, CURRENT)
  await page.waitForTimeout(500)
  await fold.click()
  assert.deepEqual(await ids(page), NEWEST)
  assert.deepEqual(await calls(page, 'write'), [])
  await close()
})
test('T4', '「決定」と並べ替えの一覧で選ぶと、何も替わらなくても全部の頁が一番上。余白で閉じると送ったまま', async (browser) => {
  const { page, close } = await openPage(browser)
  const tops = () => page.$$eval('.ml-page', (pages) => pages.map((one) => one.scrollTop))
  const scrollAll = async () => {
    await page.$$eval('.ml-page', (pages) => pages.forEach((one, i) => void (one.scrollTop = [200, 150, 100, 0][i])))
    await page.waitForTimeout(400)
  }
  const panel = page.locator('.ml-dd')
  const genre = page.locator('.ml-ct-side button')
  const sort = page.locator('.ml-ct-main button')
  await openControls(page)
  await scrollAll()
  await genre.click()
  await panel.getByRole('button', { name: '決定' }).click()
  assert.deepEqual(await tops(), [0, 0, 0, 0], '決定')
  await genre.click()
  await scrollAll()
  await panel.getByRole('button', { name: 'すべて' }).click()
  assert.deepEqual(await tops(), [0, 0, 0, 0], '絞っていない時の「すべて」')
  await genre.click()
  await scrollAll()
  await sort.click()
  await panel.getByRole('button', { name: '新しい順' }).click()
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await tops(), [0, 0, 0, 0], '今と同じ並べ替え')
  await scrollAll()
  await genre.click()
  await page.waitForTimeout(300)
  await page.mouse.click(330, 650)
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await tops(), [200, 150, 100, 0], '一覧の空いた所')
  // 見出しの行の字でない所は、下の頁の余白が受ける。
  await sort.click()
  await page.waitForTimeout(300)
  const at = [310, (await box(page.locator('.ml-ct'))).y + 20]
  const under = await page.evaluate(([x, y]) => {
    const element = document.elementFromPoint(x, y)
    return [element.closest('.ml-page') !== null, element.closest('button') !== null]
  }, at)
  assert.deepEqual(under, [true, false])
  await page.mouse.click(...at)
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await calls(page, 'write'), [])
  assert.deepEqual(await tops(), [200, 150, 100, 0], '見出しの行の余白')
  await page.mouse.click(...at)
  assert.equal((await calls(page, 'write')).length, 1, '閉じている時は書き始める')
  // 見出しの行の下に見える行のジャンルも押せて、絞ったら閉じる。
  await set(page, { write: null })
  await sort.click()
  await inPage(page, '[data-row="a2"] .ml-genre').evaluate((button) => button.click())
  assert.deepEqual(await calls(page, 'genres'), [[], ['お茶']])
  assert.equal(await panel.count(), 0, '行のジャンルで絞った後')
  await close()
})
test('T4', '裏に居る間に外から絞り込みが替わると、戻った時に一番上', async (browser) => {
  const { page, close } = await openPage(browser, { height: 300 })
  await scrollPage(page, 120)
  await page.waitForTimeout(100)
  await set(page, { active: false })
  await set(page, { genres: ['インドネシア料理', '鮨', 'イタリアン'] })
  await set(page, { active: true })
  await page.waitForTimeout(100)
  assert.equal(await topOf(page), 0)
  await close()
})

// ── T5 近い順 ─────────────────────────────────────────────────────────────────

const NEAR = ['a1', 'a4', 'a3', 'a2', 'a6', 'a5', 'a8', 'a7']
test('T5', '位置を許すと近い順で、徒歩の字が出る。呼ぶのは 1 回', async (browser) => {
  const { page, errors, close } = await openPage(browser, { rows: 'A' })
  await openControls(page)
  await pickSort(page, '新しい順', '近い順')
  assert.equal(await sortLabel(page), '近い順')
  assert.deepEqual(await ids(page), NEWEST)
  assert.equal(await page.locator('.memo-place-walk').count(), 0)
  await answer(page, 'here')
  assert.deepEqual(await ids(page), NEAR)
  assert.equal(await rowIn(page, 'a1').locator('.memo-place-walk').innerText(), '徒歩12分')
  assert.match(await rowIn(page, 'a6').locator('.memo-place-walk').innerText(), /^約1\d\dkm$/)
  assert.equal(await rowIn(page, 'a5').locator('.memo-place-walk').count(), 0)
  assert.equal(await geoCount(page), 1)
  await set(page, { open: false })
  assert.equal(await page.locator('.memo-place-walk').count(), 0)
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))
  assert.ok(!stored.includes('35.68') && !stored.includes('139.77'), '位置が端末に残っている')
  assert.deepEqual(errors, [])
  await close()
})
test('T5', '断られると前の並びと帯。書いた店は押した所に残る。試し直し・× も今の帯のまま', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  await writeUnder(page, 'a3')
  await save(page, 'x1')
  const placed = ['a1', 'a2', 'a3', 'x1', 'a4', 'a5', 'a6', 'a7', 'a8']
  assert.deepEqual(await ids(page), placed)
  await page.waitForTimeout(200)
  await scrollPage(page, 0)
  await openControls(page)
  await pickSort(page, '新しい順', '近い順')
  assert.deepEqual(await ids(page), placed, '待つ間')
  await answer(page, 'denied')
  assert.equal(await sortLabel(page), '新しい順')
  assert.deepEqual(await ids(page), placed, '断られた後')
  assert.match(await banner(page).innerText(), /位置情報がオフです。/)
  assert.doesNotMatch(await banner(page).innerText(), /再読み込み/)
  const at = await box(banner(page))
  near(at.x, 12, 0.5, '帯の左')
  near(at.y, 202, 0.5, '帯の上')
  const retry = banner(page).getByRole('button', { name: 'もう一度試す' })
  await retry.click()
  assert.equal(await retry.getAttribute('aria-busy'), 'true')
  await answer(page, 'denied')
  assert.equal(await retry.getAttribute('aria-busy'), 'true', '回る印の最短')
  await page.waitForTimeout(700)
  assert.match(await banner(page).innerText(), /再読み込み/)
  await banner(page).getByRole('button', { name: '閉じる' }).click()
  assert.equal(await banner(page).count(), 0)
  await pickSort(page, '新しい順', '近い順')
  await answer(page, 'denied')
  assert.equal(await banner(page).count(), 1)
  await retry.click()
  await answer(page, 'here')
  assert.equal(await banner(page).count(), 0)
  assert.equal(await sortLabel(page), '近い順')
  assert.deepEqual(await ids(page), ['a1', 'a4', 'a3', 'a2', 'a6', 'x1', 'a5', 'a8', 'a7'])
  await close()
})
for (const [kind, label] of [['denied', '断られても'], ['here', '許されても']]) {
  test('T5', `試し直しの答えの前に帯を閉じると、${label}、何も替わらない`, async (browser) => {
    const { page, close } = await openPage(browser, { rows: 'A', height: 500 })
    await openControls(page)
    await pickSort(page, '新しい順', '近い順')
    await answer(page, 'denied')
    await banner(page).getByRole('button', { name: 'もう一度試す' }).click()
    await banner(page).getByRole('button', { name: '閉じる' }).click()
    await scrollPage(page, 100)
    await answer(page, kind)
    await page.waitForTimeout(700)
    assert.equal(await banner(page).count(), 0)
    assert.equal(await sortLabel(page), '新しい順')
    assert.deepEqual(await ids(page), NEWEST)
    assert.equal(await topOf(page), 100)
    await close()
  })
}
test('T5', '位置を待つ間に下へ送ってから許すと、近い順になって一番上', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A', height: 500 })
  await openControls(page)
  await pickSort(page, '新しい順', '近い順')
  await scrollPage(page, 200)
  await page.waitForTimeout(400)
  assert.equal(await topOf(page), 200)
  await answer(page, 'here')
  assert.deepEqual(await ids(page), NEAR)
  assert.equal(await topOf(page), 0)
  await close()
})
test('T5', '時間切れは前の並びで帯なし。待つ間に別の並びを選ぶと、そのまま残る', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  await openControls(page)
  await pickSort(page, '新しい順', '古い順')
  await pickSort(page, '古い順', '近い順')
  await answer(page, 'timeout')
  assert.equal(await sortLabel(page), '古い順')
  assert.equal(await banner(page).count(), 0)
  await pickSort(page, '古い順', '近い順')
  await pickSort(page, '近い順', 'ジャンルごと')
  const before = await ids(page)
  for (const kind of ['here', 'denied']) {
    await answer(page, kind)
    assert.equal(await sortLabel(page), 'ジャンルごと')
    assert.deepEqual(await ids(page), before)
    assert.equal(await banner(page).count(), 0)
  }
  await close()
})
test('T5', '待つ間に書き始めて位置が届いても、書く行と焦点が動かない。書き終わると近い順', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A', height: 600 })
  await openControls(page)
  await pickSort(page, '新しい順', '近い順')
  await writeUnder(page, 'a4')
  const input = page.locator('[data-memo-write] input')
  await page.waitForTimeout(100)
  const before = (await box(input)).y
  await answer(page, 'here')
  await page.waitForTimeout(100)
  near((await box(input)).y, before, 1, '書く行の高さ')
  assert.equal(await input.evaluate((element) => element === document.activeElement), true)
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { write: null })
  assert.deepEqual(await ids(page), NEAR)
  await close()
})
test('T5', '改定に同意していない人の位置は、同意するまで使わない', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  await set(page, { open: false, agree: false })
  await openControls(page)
  await pickSort(page, '新しい順', '近い順')
  await page.waitForTimeout(100)
  assert.equal((await calls(page, 'consent')).length, 1)
  assert.equal(await geoCount(page), 0)
  assert.equal(await sortLabel(page), '新しい順')
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { agree: true })
  await pickSort(page, '新しい順', '近い順')
  await page.waitForFunction(() => window.geo.count === 1)
  await answer(page, 'here')
  assert.deepEqual(await ids(page), NEAR)
  assert.equal(await inPage(page, '.memo-place-walk').count(), 7)
  await close()
})

// ── T6 Google の店名 ──────────────────────────────────────────────────────────

test('T6', '取るのは、今の頁で見え続けた、名前の無い店だけ。往復しても増えない', async (browser) => {
  const { page, close } = await openPage(browser)
  assert.deepEqual(await places(page), [])
  await scrollPage(page, 500)
  await page.waitForTimeout(60)
  await scrollPage(page, 0)
  await page.waitForTimeout(400)
  assert.deepEqual(await places(page), [], '速く通り過ぎた行')
  await scrollPage(page, 400)
  await page.waitForTimeout(500)
  const expected = await seenNow(page)
  assert.ok(expected.length >= 4, `見えている行が少ない: ${expected}`)
  assert.deepEqual((await places(page)).toSorted(), expected.toSorted())
  assert.equal(await nameOf(page, 'n1-1').innerText(), '店 g-n1-1')
  await scrollPage(page, 0)
  await page.waitForTimeout(300)
  await scrollPage(page, 400)
  await page.waitForTimeout(400)
  assert.equal((await places(page)).length, expected.length, '往復')
  await set(page, { active: false })
  await scrollPage(page, 1200)
  await page.waitForTimeout(400)
  assert.equal((await places(page)).length, expected.length, '裏に居る間')
  const stored = await page.evaluate(async () =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, await indexedDB.databases()]),
  )
  assert.ok(!stored.includes('g-n1') && !stored.includes('店 '), `端末に残っている: ${stored}`)
  await close()
})
test('T6', '選ぶ一覧の下に隠れている間は取らず、閉じたら取る', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { add: [['curry', 1, null, 'カレー', '上野', [], 'want_to_go', null]] })
  await openControls(page)
  await page.locator('.ml-ct-side button').click()
  await page.locator('.ml-dd').getByRole('button', { name: 'カレー' }).click()
  await page.waitForTimeout(500)
  assert.equal(await page.locator('[data-row="curry"]').count(), 1)
  assert.deepEqual(await places(page), [])
  await page.locator('.ml-dd').getByRole('button', { name: '決定' }).click()
  await page.waitForTimeout(500)
  assert.deepEqual(await places(page), ['g-curry'])
  await close()
})
for (const width of [393, 320, 1280]) {
  test('T6', `タブを押した時に、通り過ぎた頁の店を取らない(幅 ${width})`, async (browser) => {
    const { page, close } = await openPage(browser, { width })
    await tab(page, '旅先').click()
    await settle(page, 3)
    await page.waitForTimeout(400)
    const got = await places(page)
    assert.ok(got.length > 0, '着いた頁の店を取っていない')
    assert.deepEqual(got.filter((id) => !id.startsWith('g-n3-')), [])
    assert.deepEqual(got.toSorted(), (await seenNow(page)).toSorted())
    await close()
  })
}
test('T6', '書いている間は取らない。やめると、見えている行だけを取る', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { listId: 'l1', write: { afterId: 'n1-1', status: 'want_to_go' } })
  await page.waitForTimeout(500)
  assert.deepEqual(await places(page), [], '書き始めた後')
  await page.locator('[data-memo-write] input').fill('SAMPLE')
  await scrollPage(page, 500)
  await page.waitForTimeout(500)
  assert.deepEqual(await places(page), [], '字を入れて送った後')
  await set(page, { write: null })
  await page.waitForTimeout(500)
  const expected = await seenNow(page)
  assert.ok(expected.length > 0, '見えている行が無い')
  assert.deepEqual((await places(page)).toSorted(), expected.toSorted())
  await close()
})
test('T6', '書いた店へ飛んだ後に、上のタブの下に全部隠れた行を取らない', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { listId: 'l1', write: { afterId: 'n1-10', status: 'want_to_go' } })
  await save(page, 'x1', { lists: ['l1'] })
  await page.waitForTimeout(700)
  const covered = await page.evaluate((selector) => {
    const tabs = document.querySelector('.memo-tabs').getBoundingClientRect().bottom
    return [...document.querySelectorAll(`${selector} [data-row^="n"]`)]
      .filter((row) => row.getBoundingClientRect().bottom > 0 && row.getBoundingClientRect().bottom <= tabs)
      .map((row) => `g-${row.dataset.row}`)
  }, CURRENT)
  assert.ok(covered.length > 0, 'タブの下に隠れた行が無い')
  assert.deepEqual((await places(page)).toSorted(), (await seenNow(page)).toSorted())
  await close()
})
test('T6', '取れない時は今の文。往復しても取り直さない', async (browser) => {
  const { page, close } = await openPage(browser, { fail: true })
  await tab(page, '旅先').click()
  await settle(page, 3)
  await page.waitForTimeout(400)
  assert.ok((await places(page)).length > 0)
  assert.equal(await nameOf(page, 'n3-1').innerText(), UNAVAILABLE)
  await tab(page, 'お茶').click()
  await settle(page, 2)
  await tab(page, '旅先').click()
  await settle(page, 3)
  await page.waitForTimeout(400)
  const got = await places(page)
  assert.equal(got.length, new Set(got).size)
  await close()
})
test('T6', '地図の script が読めない時は、名前の無い行が全部、今の文になる', async (browser) => {
  const { page, close } = await openPage(browser, { script: false })
  await tab(page, '夜').click()
  await settle(page, 1)
  await page.waitForFunction((selector) => document.querySelector(`${selector} .ml-wait`) === null, CURRENT)
  const texts = await inPage(page, '[data-row^="n"] .ml-shop .memo-name').allTextContents()
  assert.equal(texts.length, 12)
  assert.deepEqual([...new Set(texts)], [UNAVAILABLE])
  await close()
})

// ── T7 書く所との境目 ──────────────────────────────────────────────────────────

test('T7', '字の所だけが店を開く。余白とペンは、押した所から書き始める', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A', height: 1000 })
  await nameOf(page, 'a4').click()
  await rowIn(page, 'a7').locator('.memo-place-text').click()
  assert.deepEqual(await calls(page, 'open'), ['a4', 'a7'])
  assert.deepEqual(await calls(page, 'write'), [])
  const press = async (x, y) => {
    await clearCalls(page)
    await page.mouse.click(x, y)
    const got = await calls(page, 'write')
    assert.equal(got.length, 1, `書き始めが ${got.length} 回(${x}, ${y})`)
    await page.getByRole('button', { name: '戻る' }).click()
    await page.waitForTimeout(80)
    return got[0]
  }
  const second = await box(rowIn(page, 'a2'))
  assert.deepEqual(await press(330, 206), { afterId: null, status: 'want_to_go' }, '1 行目の上寄り')
  assert.deepEqual(await press(330, second.y + 26), { afterId: 'a1', status: 'want_to_go' }, '行の 0.4 より上')
  assert.deepEqual(await press(330, second.y + 33), { afterId: 'a2', status: 'want_to_go' }, '行の 0.4 より下')
  const again = await box(rowIn(page, 'a7'))
  assert.deepEqual(await press(330, again.y + 50), { afterId: 'a7', status: 'visit_again' })
  const pen = await box(inPage(page, '.ml-pen svg'))
  assert.deepEqual(await press(pen.x + 10, pen.y + 10), { afterId: 'a6', status: 'want_to_go' }, '末尾のペン')
  await inPage(page, '.ml-fold').click()
  await page.waitForTimeout(600)
  const last = await box(rowIn(page, 'a9'))
  assert.deepEqual(await press(330, last.y + 50), { afterId: 'a9', status: 'no_thanks' })
  await set(page, { rows: 'none' })
  await page.waitForTimeout(400)
  assert.deepEqual(await press(200, 600), { afterId: null, status: 'want_to_go' }, '店が無い時の余白')
  await openControls(page)
  await page.locator('.ml-ct-main button').click()
  await clearCalls(page)
  await page.mouse.click(200, 700)
  assert.equal(await page.locator('.ml-dd').count(), 0)
  assert.deepEqual(await calls(page, 'write'), [], '選ぶ一覧が開いている時の余白は、閉じるだけ')
  await close()
})
test('T7', '書く行は 1 つだけ正しい所に入り、上は見えず、下は薄い。書き終わると前のまま', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await set(page, { genres: ['イタリアン', '鮨', 'インドネシア料理', '和食蕎麦'] })
  await openControls(page)
  await pickSort(page, '新しい順', '古い順')
  await tab(page, '夜').click()
  await settle(page, 1)
  const order = await ids(page)
  assert.deepEqual(order, ['a4', 'long', 'a8'])
  const sortButton = page.locator('.ml-ct-main button')
  await sortButton.click()
  assert.equal(await page.locator('.ml-dd').count(), 1)
  const beside = () =>
    page.evaluate(() => {
      const slot = document.querySelector('[data-memo-write]').parentElement
      return [slot.closest('[data-page]').dataset.page, slot.previousElementSibling?.dataset.row ?? null]
    })
  await clearCalls(page)
  await writeUnder(page, 'a4')
  await page.waitForTimeout(400)
  assert.equal(await page.locator('[data-memo-write]').count(), 1)
  assert.deepEqual(await beside(), ['l1', 'a4'])
  const look = (locator) => locator.evaluate((element) => [getComputedStyle(element).opacity, getComputedStyle(element).visibility])
  assert.deepEqual(await look(rowIn(page, 'a4')), ['0', 'hidden'])
  assert.deepEqual(await look(rowIn(page, 'long')), ['0.22', 'visible'])
  assert.deepEqual(await look(inPage(page, 'div.ml-heading')), ['0.22', 'visible'])
  // 払うと見える隣の頁も同じ。
  const beyond = (selector) => page.locator(`[data-page="all"] ${selector}`).first()
  assert.deepEqual(await look(beyond('.ml-row')), ['0.22', 'visible'])
  assert.deepEqual(await look(beyond('div.ml-heading')), ['0.22', 'visible'])
  assert.equal(await css(page.locator('.ml-head'), 'opacity'), '0')
  near(Number.parseFloat(await css(page.locator(CURRENT), 'padding-bottom')), 852 * 0.92, 1, '箱の下の余白')
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement?.closest('.ml-head') === null), true, 'タブと「＋」に焦点が入った')
  }
  await page.locator('[data-memo-write] input').fill('SAMPLE')
  await page.waitForTimeout(400)
  assert.deepEqual(await look(rowIn(page, 'long')), ['0', 'hidden'])
  assert.deepEqual(await look(beyond('.ml-row')), ['0', 'hidden'])
  assert.deepEqual(await look(beyond('div.ml-heading')), ['0', 'hidden'])
  await set(page, { write: null })
  await page.waitForTimeout(100)
  assert.equal(await page.locator('.ml-dd').count(), 0, '選ぶ一覧が開いたまま戻った')
  assert.equal(await sortLabel(page), '古い順')
  assert.equal(await tab(page, '夜').getAttribute('aria-selected'), 'true')
  assert.deepEqual(await ids(page), order)
  assert.deepEqual([await calls(page, 'list'), await calls(page, 'genres')], [[], []])
  // 店や設定が上に重なっただけなら開いたまま。地図へ替わると閉じる。
  await sortButton.click()
  await set(page, { front: true, active: false })
  await set(page, { active: true })
  assert.equal(await page.locator('.ml-dd').count(), 1, '店や設定から戻った後')
  await set(page, { front: false, active: false })
  await set(page, { front: true, active: true })
  assert.equal(await page.locator('.ml-dd').count(), 0, '地図から戻った後')
  // 押した所の行がその頁に無い時・店が無い時は、1 行目の前。
  await writeUnder(page, 'a2')
  assert.deepEqual(await beside(), ['l1', null])
  await set(page, { write: null, genres: [] })
  assert.equal(await page.locator('.ml-pen').evaluateAll((pens) => pens.filter((pen) => pen.checkVisibility()).length), 4)
  await writeUnder(page, 'a4')
  assert.equal(await page.locator('.ml-pen').evaluateAll((pens) => pens.filter((pen) => pen.checkVisibility()).length), 0, '末尾のペン')
  await set(page, { write: null, rows: 'none' })
  await writeUnder(page, null)
  assert.deepEqual(await beside(), ['l1', null])
  assert.deepEqual(errors, [])
  await close()
})

// ── T8 書いた店 ───────────────────────────────────────────────────────────────

const markOf = (page, id) => rowIn(page, id).evaluate((row) => row.hasAttribute('data-mark'))
/** 書いた店の行が、上のタブと下の帯の間に見えているか。 */
const shown = async (page, id) => {
  await page.waitForTimeout(120)
  const { y, height } = await box(rowIn(page, id))
  assert.ok(y > 100 && y + height < page.viewportSize().height - 102, `${id} が見えていない: ${y}`)
}
const under = async (page, id) => {
  const order = await ids(page)
  return order[order.indexOf(id) + 1]
}
test('T8', '書いた店は押した行のすぐ下に残り、並べ替えを替えると並びの位置へ移る', async (browser) => {
  const { page, close } = await openPage(browser)
  await writeUnder(page, 'a4')
  await save(page, 'x1')
  assert.equal(await under(page, 'a4'), 'x1')
  await shown(page, 'x1')
  assert.equal(await markOf(page, 'x1'), true)
  await page.waitForTimeout(2800)
  assert.equal(await markOf(page, 'x1'), false)
  await writeUnder(page, 'a4')
  await save(page, 'x2', { order: 2001 })
  assert.deepEqual([await under(page, 'a4'), await under(page, 'x2')], ['x2', 'x1'])
  // 前から在る店は動かない。
  const order = await ids(page)
  await writeUnder(page, 'long')
  await set(page, { write: null, freshId: 'a6' })
  assert.deepEqual(await ids(page), order)
  assert.equal(await markOf(page, 'a6'), true)
  await shown(page, 'a6')
  await scrollPage(page, 0)
  await page.waitForTimeout(400)
  await openControls(page)
  await pickSort(page, '新しい順', '場所ごと')
  await pickSort(page, '場所ごと', '新しい順')
  assert.deepEqual((await ids(page)).slice(0, 3), ['x2', 'x1', 'long'])
  await close()
})
test('T8', '古い順は押した行のすぐ下、頭から書くと「行きたい」の一番下。場所ごと・ジャンルごとは並びの所', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'A' })
  await openControls(page)
  const write = async (afterId, id, over) => {
    await writeUnder(page, afterId)
    await save(page, id, over)
    await shown(page, id)
    assert.equal(await markOf(page, id), true)
  }
  const sortTo = async (from, to) => {
    await scrollPage(page, 0)
    await page.waitForTimeout(400)
    await pickSort(page, from, to)
  }
  await sortTo('新しい順', '古い順')
  await write('a5', 'x1')
  assert.deepEqual(await ids(page), ['a6', 'a5', 'x1', 'a4', 'a3', 'a2', 'a1', 'a8', 'a7'])
  await write(null, 'x2', { order: 2001 })
  assert.deepEqual(await ids(page), ['a6', 'a5', 'x1', 'a4', 'a3', 'a2', 'a1', 'x2', 'a8', 'a7'])
  await set(page, { rows: 'A' })
  // 新しい店の場所は代官山、ジャンルは鮨。
  await sortTo('古い順', '場所ごと')
  const byArea = await ids(page)
  await write('a3', 'x3', { genre: '鮨' })
  const area = await ids(page)
  assert.deepEqual(area.filter((id) => id !== 'x3'), byArea)
  assert.notEqual(await under(page, 'a3'), 'x3')
  await sortTo('場所ごと', '新しい順')
  await sortTo('新しい順', '場所ごと')
  assert.deepEqual(await ids(page), area, '選び直した時の並び')
  await set(page, { rows: 'A' })
  await sortTo('場所ごと', 'ジャンルごと')
  await write('a3', 'x4', { genre: '鮨' })
  const genre = await ids(page)
  assert.notEqual(await under(page, 'a3'), 'x4')
  await sortTo('ジャンルごと', '新しい順')
  await sortTo('新しい順', 'ジャンルごと')
  assert.deepEqual(await ids(page), genre, '選び直した時の並び')
  await close()
})
test('T8', '別のタブ・絞り込み中・「もういい」でも、書いた店が見える', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await set(page, { listId: 'l3', genres: ['鮨'] })
  await page.waitForTimeout(300)
  await writeUnder(page, 'two')
  await save(page, 'x1', { genre: 'カフェ' })
  await page.waitForTimeout(500)
  assert.deepEqual(await calls(page, 'list'), [null])
  assert.deepEqual(await calls(page, 'genres'), [[]])
  near(await pagerAt(page), 0, 0.01, '「すべて」の頁')
  await shown(page, 'x1')
  assert.equal(await markOf(page, 'x1'), true)
  await clearCalls(page)
  await writeUnder(page, null)
  await save(page, 'x2', { status: 'no_thanks' })
  await page.waitForTimeout(500)
  assert.equal(await inPage(page, '.ml-fold').getAttribute('aria-expanded'), 'true')
  assert.equal(await markOf(page, 'x2'), true)
  await shown(page, 'x2')
  assert.deepEqual(await calls(page, 'list'), [])
  assert.deepEqual(errors, [])
  await close()
})
test('T8', '行が後から来ても、先に来ていても、押した所に出て見える', async (browser) => {
  const { page, close } = await openPage(browser)
  await writeUnder(page, 'a5')
  await set(page, { write: null, freshId: 'x1' })
  await page.waitForTimeout(200)
  await set(page, { add: [fresh('x1')] })
  assert.equal(await under(page, 'a5'), 'x1')
  await shown(page, 'x1')
  assert.equal(await markOf(page, 'x1'), true)
  await writeUnder(page, 'a2')
  await set(page, { add: [fresh('x2')] })
  await set(page, { write: null, freshId: 'x2' })
  assert.equal(await under(page, 'a2'), 'x2')
  await shown(page, 'x2')
  // 下へ送った所から書き始め、書く行が縦の位置を戻しても、書いた店が見える。
  await scrollPage(page, 1500)
  await page.waitForTimeout(100)
  await writeUnder(page, null)
  await save(page, 'x3', { order: 2002 })
  await shown(page, 'x3')
  await close()
})
test('T8', '書いている間・裏に居る間に遅れて届いた保存は、何も動かさない', async (browser) => {
  const { page, close } = await openPage(browser, { height: 600 })
  await set(page, { listId: 'l3' })
  await page.waitForTimeout(300)
  await writeUnder(page, 'n3-2')
  const input = page.locator('[data-memo-write] input')
  await input.fill('SAMPLE')
  await page.waitForTimeout(300)
  const before = (await box(input)).y
  await clearCalls(page)
  await set(page, { freshId: 'x1', add: [fresh('x1', { lists: ['l3'] }), fresh('x3')] })
  await page.waitForTimeout(300)
  assert.equal(await input.inputValue(), 'SAMPLE')
  assert.equal(await input.evaluate((element) => element === document.activeElement), true)
  near((await box(input)).y, before, 1, '書く行の高さ')
  assert.deepEqual([await calls(page, 'list'), await calls(page, 'genres')], [[], []])
  await set(page, { write: null })
  await page.waitForTimeout(100)
  assert.equal(await markOf(page, 'x1'), false, '後からも見せない')
  await set(page, { active: false, freshId: 'x2' })
  await set(page, { add: [fresh('x2')] })
  await set(page, { active: true })
  await page.waitForTimeout(100)
  assert.deepEqual([await calls(page, 'list'), await calls(page, 'genres')], [[], []])
  await close()
})
test('T8', '地図で書いた店の行が、一覧へ戻った後に届いても、一番上のまま', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { listId: 'l3' })
  await scrollPage(page, 200)
  await page.waitForTimeout(300)
  const still = async (id) => {
    assert.equal(await topOf(page), 0)
    assert.equal(await page.locator('.ml-row[data-mark]').count(), 0)
    assert.equal(await page.locator(`[data-row="${id}"]`).count(), 1)
    assert.deepEqual([await calls(page, 'list'), await calls(page, 'genres')], [[], []])
  }
  await set(page, { active: false, freshId: 'x1' })
  await set(page, { active: true, openedAt: 1 })
  await set(page, { add: [fresh('x1', { order: 0 })] })
  await page.waitForTimeout(200)
  await still('x1')
  // 見せている途中の店も、戻った時にやめる。
  await set(page, { listId: null, freshId: 'x2', add: [fresh('x2', { order: 0 })] })
  await page.waitForTimeout(200)
  assert.equal(await markOf(page, 'x2'), true)
  await set(page, { active: false })
  await set(page, { active: true, openedAt: 2 })
  await page.waitForTimeout(200)
  await still('x2')
  await close()
})
test('T8', '裏へ回って戻っても、縦の位置とタブが同じ', async (browser) => {
  const { page, close } = await openPage(browser)
  await tab(page, 'お茶').click()
  await settle(page, 2)
  await scrollPage(page, 300)
  await page.waitForTimeout(100)
  const hide = (value) => page.evaluate((display) => void (document.querySelector('.memo-view').style.display = display), value)
  await set(page, { active: false })
  await hide('none')
  await page.waitForTimeout(150)
  await hide('')
  await set(page, { active: true })
  await page.waitForTimeout(300)
  assert.equal(await topOf(page), 300)
  near(await pagerAt(page), 2, 0.01, '頁')
  assert.deepEqual(await calls(page, 'list'), ['l2'])
  await close()
})

// ── T9 幅・押せる範囲・動きを減らす ─────────────────────────────────────────────

const WIDTHS = [[320, 568], [393, 852], [430, 932], [1280, 800]]
/**
 * 今の頁と頭の、はみ出しと、実際に当たる押せる範囲(`document.elementFromPoint`)。位置の帯の中は、今の部品のまま。
 * 上のタブは土台の部品なので見ない。測った物の字も返す。
 */
const checkLayout = (page, label) =>
  page.evaluate(([selector, name]) => {
    const wrong = []
    const tried = []
    const nameAt = (x, y) => document.elementFromPoint(x, y)?.closest('[class]')?.className
    const list = document.querySelector('.ml-dd')?.getBoundingClientRect()
    const headBottom = document.querySelector('.ml-ct').getBoundingClientRect().bottom
    for (const element of document.querySelectorAll(`${selector} *, .ml-ct *, .ml-dd *, .ml-banner *`)) {
      const { left, right, top, bottom, width: w, height: h } = element.getBoundingClientRect()
      if (w > 0 && (left < -0.5 || right > window.innerWidth + 0.5)) {
        wrong.push(`${name}: はみ出し ${element.className} ${left}〜${right}`)
      }
      if (element.tagName !== 'BUTTON' || element.closest('.ml-banner') !== null) continue
      if (element.closest('.ml-head [inert]') !== null) continue
      // 送って端に掛かっている物と、選ぶ一覧の下の行は、全部は見えていないので測らない。
      if (element.closest('.ml-dd') !== null && (top < list.top || bottom > Math.min(list.bottom, window.innerHeight - 102))) continue
      if (element.closest('.ml-page') !== null && (list !== undefined || top < headBottom || bottom > window.innerHeight - 102)) continue
      const x = left + w / 2
      const y = top + h / 2
      const isMine = (px, py) => element.contains(document.elementFromPoint(px, py))
      if (!isMine(x, y)) {
        if (element.closest('.ml-page') !== null && document.elementFromPoint(x, y)?.closest('.ml-banner')) continue
        wrong.push(`${name}: 真ん中を押せない ${element.className}(${nameAt(x, y)})`)
        continue
      }
      // 真ん中から外へ 0.5 ずつ、同じ物に当たる所まで。
      const reach = (dx, dy) => {
        let far = 0
        while (isMine(x + dx * (far + 0.5), y + dy * (far + 0.5))) far += 0.5
        return far
      }
      const [toLeft, toRight, toTop, toBottom] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)]
      const hit = [toLeft + toRight, toTop + toBottom]
      const need = element.classList.contains('ml-plus') ? [44, 40] : [44, 44]
      const text = element.innerText.trim() || element.getAttribute('aria-label')
      tried.push(text)
      // 端の点は当たりに入らないことがあるので、1 まで許す。
      if (hit[0] < need[0] - 1 || hit[1] < need[1] - 1) {
        const above = nameAt(x, y - toTop - 0.5)
        const below = nameAt(x, y + toBottom + 0.5)
        wrong.push(`${name}: 押せる範囲「${text}」 ${hit.join(' × ')}(上の外 ${above}・下の外 ${below})`)
      }
    }
    return { wrong, tried }
  }, [CURRENT, label])
test('T9', '幅 320〜1280 × 明暗で、はみ出しが無く、押せる範囲が足り、右の列の左端が同じ', async (browser) => {
  const wrong = []
  for (const [width, height] of WIDTHS) {
    for (const scheme of ['light', 'dark']) {
      const { page, close } = await openPage(browser, { width, height, scheme })
      const label = `${width} ${scheme}`
      const check = async (state, ...expected) => {
        // 現れる動き(0.2 秒)が終わってから測る。
        await page.waitForTimeout(350)
        const result = await checkLayout(page, `${label} ${state}`)
        wrong.push(...result.wrong)
        for (const text of expected) assert.ok(result.tried.some((one) => one.startsWith(text)), `${label} ${state}: ${text} を測っていない`)
      }
      const panel = page.locator('.ml-dd')
      const left = width <= 359 ? 108 : 126
      for (const id of ['long', 'two', 'a2']) near((await box(nameOf(page, id))).x, left, 0.5, `${label} ${id}`)
      await check('一覧', '鮨')
      for (const [id, texts] of [['a2', ['お茶']], ['a7', ['abc']]]) {
        await rowIn(page, id).evaluate((row) => {
          row.closest('[data-page]').scrollTop = row.offsetTop - 250
        })
        await check(`${id} の行`, ...texts)
      }
      await scrollPage(page, 0)
      await page.waitForTimeout(350)
      await openControls(page)
      await check('「＋」', 'ジャンル', '新しい順', '絞り込みと並べ替えを隠す')
      near((await box(page.locator('.ml-ct-main button'))).x, left, 0.5, `${label} 並べ替えの見出し`)
      await page.locator('.ml-ct-side button').first().click()
      await check('ジャンル')
      await panel.getByRole('button', { name: '鮨' }).click()
      await check('1 つで絞る', '鮨', '外す', '新しい順')
      await panel.getByRole('button', { name: '決定' }).click()
      await check('1 つで絞って閉じる', '鮨', '外す', '新しい順')
      await page.locator('.ml-ct-side button').first().click()
      await panel.getByRole('button', { name: 'インドネシア料理' }).click()
      await panel.getByRole('button', { name: '鮨' }).click()
      await check('長い名前で絞る')
      await page.locator('.ml-ct-main button').click()
      near((await box(panel.locator('button > span').first())).x, left, 0.5, `${label} 並べ替えの一覧`)
      await check('並べ替え')
      await panel.getByRole('button', { name: '近い順' }).click()
      await answer(page, 'denied')
      await check('位置の帯')
      await set(page, { genres: ['無い'] })
      await check('0 件')
      await close()
    }
  }
  assert.deepEqual(wrong, [])
})
test('T9', '「動きを減らす」で、払いも頭へ戻るのもすぐ。縦棒は薄くせずに消える', async (browser) => {
  const { page, close } = await openPage(browser, { reduced: true })
  await tab(page, '旅先').click()
  await page.waitForTimeout(60)
  near(await pagerAt(page), 3, 0.01, '押してすぐの頁')
  await page.waitForTimeout(300)
  await scrollPage(page, 300)
  await page.waitForTimeout(100)
  await tab(page, '旅先').click()
  await page.waitForTimeout(60)
  assert.equal(await topOf(page), 0)
  assert.deepEqual(await calls(page, 'list'), ['l3'])
  await openControls(page)
  await page.locator('.ml-ct-main button').click()
  const slow = await page.$$eval('.ml *', (parts) =>
    parts.filter((part) => {
      const { transitionDuration, animationDuration, animationName } = getComputedStyle(part)
      const long = (value) => value.split(',').some((one) => Number.parseFloat(one) > 0.01)
      return long(transitionDuration) || (animationName !== 'none' && long(animationDuration))
    }).map((part) => part.className),
  )
  assert.deepEqual(slow.filter((name) => !name.includes('saved-skeleton-bar')), [])
  await writeUnder(page, 'a6')
  await save(page, 'x1', { lists: ['l3'] })
  await page.waitForTimeout(1500)
  assert.equal(await markOf(page, 'x1'), true)
  assert.equal(await css(rowIn(page, 'x1'), 'opacity', '::before'), '1')
  assert.equal(await css(rowIn(page, 'x1'), 'animation-name', '::before'), 'none')
  await page.waitForTimeout(1400)
  assert.equal(await markOf(page, 'x1'), false)
  await close()
})

// ── 画像と、重さ(合否に入れない) ───────────────────────────────────────────────

async function shoot(browser, engine) {
  mkdirSync(args.shots, { recursive: true })
  for (const [width, height] of WIDTHS) {
    for (const scheme of ['light', 'dark']) {
      const { page, close } = await openPage(browser, { width, height, scheme, rows: 'A' })
      const shot = async (name) => {
        await page.waitForTimeout(400)
        await page.screenshot({ path: `${args.shots}/${engine}-${width}-${scheme}-${name}.png` })
      }
      await shot('1-list')
      await openControls(page)
      await shot('2-plus')
      await page.locator('.ml-ct-side button').first().click()
      await shot('3-genre')
      await page.locator('.ml-dd').getByRole('button', { name: '決定' }).click()
      await page.getByRole('button', { name: '絞り込みと並べ替えを隠す' }).click()
      await writeUnder(page, 'a3')
      await shot('4-write')
      await close()
    }
  }
}
async function measure(browser, engine) {
  const { page, close } = await openPage(browser, { rows: 'none' })
  /** 状態を替えてから、2 回描き終えるまで。 */
  const time = (patch) =>
    page.evaluate(async (value) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      await frame()
      const from = performance.now()
      window.memoTest.set(value)
      await frame()
      await frame()
      return Math.round(performance.now() - from)
    }, patch)
  const start = Date.now()
  await page.goto(`${base}/zz-memo-list?rows=C`)
  await page.waitForFunction(() => window.memoTest !== undefined)
  const first = Date.now() - start
  await page.waitForFunction(() => document.querySelectorAll('[data-row]').length > 1400)
  const all = Date.now() - start
  const on = await time({ genres: ['カフェ'] })
  const off = await time({ genres: [] })
  await swipeTo(page, 1)
  const longest = await page.evaluate(async () => {
    let before = performance.now()
    let worst = 0
    const end = before + 900
    while (before < end) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const now = performance.now()
      worst = Math.max(worst, now - before)
      before = now
    }
    return Math.round(worst)
  })
  console.log(`測り ${engine} 1,000 店(開発の server): 動き始め ${first} ms・全部の頁の行 ${all} ms・絞る ${on} ms・外す ${off} ms・払いの間の一番長いコマ ${longest} ms`)
  await close()
}

// ── 走らせる ─────────────────────────────────────────────────────────────────

let failed = 0
for (const engine of args.engine === undefined ? ['webkit', 'chromium'] : [args.engine]) {
  const browser = await playwright[engine].launch()
  for (const { group, name, run } of tests) {
    try {
      await run(browser, engine)
      console.log(`ok   ${engine} ${group} ${name}`)
    } catch (error) {
      failed += 1
      console.log(`FAIL ${engine} ${group} ${name}\n     ${String(error.message ?? error).split('\n').slice(0, 24).join('\n     ')}`)
      for (const line of lastErrors) console.log(`     頁の誤り: ${line.slice(0, 600)}`)
    }
  }
  if (args.shots !== undefined) await shoot(browser, engine)
  if (args.measure) await measure(browser, engine)
  await browser.close()
}
console.log(failed === 0 ? '全部通った' : `${failed} 件が落ちた`)
process.exit(failed === 0 ? 0 : 1)
