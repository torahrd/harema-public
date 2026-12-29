// メモの地図の画面の検査(screen.sh が呼ぶ)。架空の行の頁(fixture.tsx)を WebKit と Chromium で動かし、寸法・動き・位置・店名の取得を照らす。
// 地図は、要求から鍵を外した本物の Google の地図。位置と店名の答えは、台本が作る。
// 引数: --base-url <url> [--only S3,S5] [--name <名前の一部>] [--engine webkit|chromium] [--shots <置き場>] [--measure]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parseArgs } from 'node:util'
import {
  MEMO_MAP_NAME,
  mapShops,
  nameMaxWidth,
  nameSide,
  pointInBox,
  rangeCamera,
  shopCamera,
} from '../../../../../../../packages/shared/memo-map/index.ts'
import { memoColumns } from '../../../../../../../packages/shared/memo/index.ts'

const { values: args } = parseArgs({
  options: {
    'base-url': { type: 'string' },
    only: { type: 'string' },
    name: { type: 'string' },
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
  if ((only === undefined || only.includes(group)) && (args.name === undefined || name.includes(args.name))) {
    tests.push({ group, name, run })
  }
}

// ── 道具 ─────────────────────────────────────────────────────────────────────

const SA = 50
const SB = 20
const SIZES = [[393, 852], [375, 667], [320, 568], [430, 932]]
/** 今いる所(公園の中)。 */
const HERE = { lat: 35.6717, lng: 139.6949 }
/** `HERE` から北へ `m` メートル。 */
const north = (m, from = HERE) => ({ lat: from.lat + m / 111_195, lng: from.lng })
const mapHeight = (height) => Math.min(330, height * 0.37)
const near = (actual, expected, by, label) =>
  assert.ok(Math.abs(actual - expected) <= by, `${label}: ${actual}(期待 ${expected} ± ${by})`)

/** 落ちた時に添える、最後に開いた頁の誤り。 */
let lastErrors = []

/** 店名の答え(`GetPlace` の配列)。2 つ目が id、31 番目が [店名, 言語]。 */
function placeAnswer(id) {
  const answer = new Array(31).fill(null)
  answer[1] = id
  answer[30] = [`店 ${id}`, 'ja']
  return JSON.stringify(answer)
}

/**
 * 頁を開く。`geo` は初めの位置の答え(here・denied・timeout・null = 答えない)。
 * `script`: ok = 鍵を外した本物・refused = 偽の鍵のまま・fail = 読めない・hold = `release()` まで待たせる。
 */
async function openPage(browser, options = {}) {
  const {
    width = 393, height = 852, rows = 'A', scheme = 'light', reduced = false, geo = 'here', script = 'ok', off = false,
    placesFail = false, dismiss = true,
  } = options
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    locale: 'ja-JP',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  const errors = []
  lastErrors = errors
  page.on('pageerror', (error) => errors.push(`pageerror ${error.stack ?? error}`))
  page.on('console', (message) => {
    // 開発の server の線・鍵なしの地図の知らせ・わざと落とした物は数えない。
    if (
      message.type() === 'error' &&
      !/WebSocket|webpack-hmr|Google Maps JavaScript API|maps\.googleapis|places\.googleapis|Failed to load resource|could not load|ERR_INTERNET|network/i.test(message.text())
    ) errors.push(message.text())
  })
  /** 送った要求(位置の値が混ざっていないかを照らす)。 */
  const sent = []
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`))
  const asked = []
  await page.route('https://places.googleapis.com/**', (route) => {
    const request = route.request()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
    const id = /g-[\w-]+/.exec(request.postData() ?? '')?.[0] ?? '?'
    asked.push(id)
    if (placesFail) return route.fulfill({ status: 403, headers, contentType: 'application/json+protobuf', body: '[7,"fail"]' })
    return route.fulfill({ status: 200, headers, contentType: 'application/json+protobuf', body: placeAnswer(id) })
  })
  let release = () => {}
  const held = new Promise((resolve) => (release = resolve))
  await page.route(/maps\.googleapis\.com\/maps\/api\/js\?/, async (route) => {
    if (script === 'fail') return route.abort()
    if (script === 'refused') return route.continue()
    if (script === 'hold') await held
    const url = new URL(route.request().url())
    url.searchParams.delete('key')
    return route.continue({ url: url.href })
  })
  await page.addInitScript(() => {
    const geo = { count: 0, waiting: [], watches: new Map(), cleared: 0, next: 1 }
    window.geo = geo
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok, ng) => {
          geo.count += 1
          geo.waiting.push({ ok, ng })
        },
        watchPosition: (ok, ng) => {
          geo.watches.set(geo.next, { ok, ng })
          geo.next += 1
          return geo.next - 1
        },
        clearWatch: (id) => {
          if (geo.watches.delete(id)) geo.cleared += 1
        },
      },
    })
  })
  // 止めた script は `load` の前に求められる事が在り、待つと終わらない。
  await page.goto(`${base}/zz-memo-map?rows=${rows}${off ? '&off=1' : ''}`, {
    waitUntil: script === 'hold' ? 'commit' : 'load',
  })
  await page.waitForFunction(() => window.memoMapTest !== undefined)
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => document.querySelectorAll('nextjs-portal').forEach((element) => element.remove()))
  if (geo !== null && !off) {
    await page.waitForFunction(() => window.geo.waiting.length > 0)
    await answer(page, geo)
  }
  if (script === 'ok') await mapReady(page, dismiss)
  return { page, errors, sent, asked, release, close: () => context.close() }
}

/** 地図が描け、鍵の無い時の知らせの窓を閉じるまで待つ。 */
async function mapReady(page, dismiss = true) {
  await page.waitForFunction(() => window.memoMap?.getBounds() !== undefined && window.memoMap?.getBounds() !== null)
  if (dismiss) {
    const button = page.locator('.dismissButton')
    await button.first().waitFor({ state: 'attached' })
    await button.evaluateAll((all) => all.forEach((one) => one.click()))
  }
  await page.waitForTimeout(300)
}

/** 替えた状態が描かれるまで待つ。 */
const drawn = (page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
const set = async (page, patch) => {
  await page.evaluate((value) => window.memoMapTest.set(value), patch)
  await drawn(page)
}
const stateOf = (page) => page.evaluate(() => window.memoMapTest.state)
const calls = (page, name) =>
  page.evaluate((key) => window.memoMapTest.calls.filter(([k]) => k === key).map(([, value]) => value), name)
const allCalls = (page) => page.evaluate(() => window.memoMapTest.calls.map(([name]) => name))
const clearCalls = (page) => page.evaluate(() => void (window.memoMapTest.calls.length = 0))
const visible = async (page) => {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await drawn(page)
}

/** `index` 番目に求めた位置に答える(初めは一番新しい物)。 */
async function answer(page, kind, { index = -1, at = HERE } = {}) {
  await page.evaluate(
    ([how, i, { lat, lng }]) => {
      const { ok, ng } = window.geo.waiting.at(i)
      if (how === 'here') ok({ coords: { latitude: lat, longitude: lng, accuracy: 20 } })
      else ng({ code: how === 'denied' ? 1 : how === 'unavailable' ? 2 : 3, PERMISSION_DENIED: 1 })
    },
    [kind, index, at],
  )
  await drawn(page)
}
/** 見張りに答える。 */
async function watched(page, kind, at = HERE) {
  await page.evaluate(
    ([how, { lat, lng }]) => {
      const { ok, ng } = [...window.geo.watches.values()].at(-1)
      if (how === 'here') ok({ coords: { latitude: lat, longitude: lng, accuracy: 20 } })
      else ng({ code: how === 'denied' ? 1 : 3 })
    },
    [kind, at],
  )
  await drawn(page)
}
const geoCount = (page) => page.evaluate(() => window.geo.count)
const watchCount = (page) => page.evaluate(() => window.geo.watches.size)
async function consent(page, how) {
  await page.evaluate((value) => {
    const { resolve, reject } = window.memoMapTest.consents.shift()
    if (value === 'throw') reject(new Error('同意の例外'))
    else resolve(value)
  }, how)
  await drawn(page)
}

const CURRENT = '.ml-page:not([inert])'
const inPage = (page, selector) => page.locator(`${CURRENT} ${selector}`)
const rowIn = (page, id) => inPage(page, `[data-row="${id}"]`)
const nameOf = (page, id) => rowIn(page, id).locator('.ml-shop .memo-name')
const tab = (page, name) => page.getByRole('tab', { name, exact: true })
const walk = (page) => page.locator('.mm-walk')
const chip = (page) => page.locator('.mm-ct .ml-ct-item')
const picker = (page) => page.locator('.mm .ml-dd')
const ids = (page) => page.$$eval(`${CURRENT} [data-row]`, (rows) => rows.map((row) => row.dataset.row))
const pinIds = (page) => page.$$eval('[data-pin]', (pins) => pins.map((pin) => pin.dataset.pin).toSorted())
const markedRow = (page) =>
  page.evaluate((selector) => document.querySelector(`${selector} [data-row][data-mark]`)?.dataset.row ?? null, CURRENT)
const selectedPin = (page) =>
  page.evaluate(() => document.querySelector('[data-pin][data-selected]')?.dataset.pin ?? null)
const pinName = (page) => page.locator('.mm-pin-name')
const banner = (page) => page.locator('.mm-banner')
const dot = (page) => page.locator('.mm-map span[style*="--current-dot-ring"]')
const tops = (page) => page.$$eval('.ml-page', (pages) => pages.map((one) => Math.round(one.scrollTop)))
/** 全部の頁を送る(後ろの頁は、行が少なければ送れる所まで)。 */
async function scrollAll(page) {
  await page.$$eval('.ml-page', (pages) => pages.forEach((one, i) => void (one.scrollTop = 60 + i * 10)))
  await page.waitForTimeout(100)
  const now = await tops(page)
  assert.ok(now[0] > 0, '一覧を送れていない')
  return now
}
const css = (locator, name, pseudo) =>
  locator.evaluate((element, [key, side]) => getComputedStyle(element, side).getPropertyValue(key), [name, pseudo])
const box = async (locator) => {
  const found = await locator.boundingBox()
  assert.ok(found !== null, `見えない: ${locator}`)
  return found
}
/** 地図のピンを、本物の押しで押す。 */
async function pressPin(page, id) {
  const { x, y } = await box(page.locator(`[data-pin="${id}"]`))
  await page.mouse.click(x + 12, y + 11)
  await drawn(page)
}
/** 地図の、どのピンからも離れた所。 */
const emptyPoint = (page) =>
  page.evaluate(() => {
    const { left, top, width, height } = document.querySelector('.mm-map').getBoundingClientRect()
    const pins = [...document.querySelectorAll('[data-pin]')].map((pin) => pin.getBoundingClientRect())
    for (let y = top + 30; y < top + height - 40; y += 10) {
      for (let x = left + 30; x < left + width - 30; x += 10) {
        if (pins.every((pin) => Math.hypot(pin.left + 12 - x, pin.top + 15 - y) > 60)) return { x, y }
      }
    }
    throw new Error('ピンの無い所が無い')
  })
const settle = async (page, index) => {
  await page.waitForFunction((to) => {
    const pager = document.querySelector('.ml-pager')
    return Math.abs(pager.scrollLeft / pager.clientWidth - to) < 0.01
  }, index)
  await page.waitForTimeout(250)
}
const swipeTo = (page, index) =>
  page.evaluate((to) => {
    const pager = document.querySelector('.ml-pager')
    pager.scrollTo({ left: to * pager.clientWidth, behavior: 'smooth' })
  }, index)

// ── 地図の値 ──

const mapBox = (page) =>
  page.evaluate(() => {
    const { clientWidth, clientHeight } = document.querySelector('.mm-canvas')
    return { width: clientWidth, height: clientHeight }
  })
const camera = (page) =>
  page.evaluate(() => ({ center: window.memoMap.getCenter().toJSON(), zoom: window.memoMap.getZoom() }))
const FLY = 460
/** 動きの時間を待ち、地図が止まった所まで見る(店が多いと、始まりが遅れる)。 */
async function flown(page) {
  await page.waitForTimeout(FLY + 250)
  let before = JSON.stringify(await camera(page))
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(250)
    const now = JSON.stringify(await camera(page))
    if (now === before) return
    before = now
  }
  throw new Error('地図が止まらない')
}
function off(actual, expected, size) {
  const { x, y } = pointInBox(expected, size, actual.center)
  return Math.max(Math.abs(x - size.width / 2), Math.abs(y - size.height / 2), Math.abs(actual.zoom - expected.zoom) * 500)
}
async function sameCamera(page, expected, label) {
  const actual = await camera(page)
  const by = off(actual, expected, await mapBox(page))
  assert.ok(by <= 0.5, `${label}: 地図が違う ${JSON.stringify(actual)}(期待 ${JSON.stringify(expected)}・差 ${by})`)
}
/** 今の行から出る範囲。`from` = 並びの位置。 */
async function rangeNow(page, { walkOnly = false, from = HERE } = {}) {
  const { rows, listId, genres } = await stateOf(page)
  const filter = { listId, genres, walkOnly, from }
  return rangeCamera(mapShops(rows, filter), filter, from, await mapBox(page))
}
const atRange = async (page, label, given) => sameCamera(page, await rangeNow(page, given), `${label}(範囲)`)
async function atShop(page, id, label = id) {
  const { rows } = await stateOf(page)
  await sameCamera(page, shopCamera(rows.find((row) => row.id === id).position), `${label}(店)`)
}
/** `run` の間、こまごとに地図の値を控える。 */
async function track(page, run, ms = FLY + 250) {
  await page.evaluate(() => {
    window.track = []
    const step = () => {
      window.track.push({ center: window.memoMap.getCenter().toJSON(), zoom: window.memoMap.getZoom(), at: performance.now() })
      window.trackFrame = requestAnimationFrame(step)
    }
    step()
  })
  await run()
  await page.waitForTimeout(ms)
  return page.evaluate(() => (cancelAnimationFrame(window.trackFrame), window.track))
}
/** 動いた間の、始めと終わりのどちらでもない値の数。 */
async function between(page, seen) {
  const size = await mapBox(page)
  const [first, last] = [seen[0], seen.at(-1)]
  return seen.filter((one) => off(one, first, size) > 1 && off(one, last, size) > 1).length
}
/** 地図の真ん中から指で動かす。 */
async function drag(page, dx, dy, { hold = 120 } = {}) {
  const { x, y, width, height } = await box(page.locator('.mm-canvas'))
  const [cx, cy] = [x + width * 0.3, y + height * 0.25]
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + dx / 3, cy + dy / 3, { steps: 3 })
  await page.mouse.move(cx + dx, cy + dy, { steps: 6 })
  // 止めてから離すと、勢いが付かない。
  if (hold > 0) await page.waitForTimeout(hold)
  await page.mouse.up()
}
let placedCount = 0
/** 手で動かしたと読んだか。場所の無かった店に場所が届いた時、手で動かしていなければ範囲へ寄る。 */
async function readsMoved(page) {
  placedCount += 1
  const id = `u${placedCount}`
  await set(page, { add: [{ id }] })
  const before = await camera(page)
  await set(page, { edit: { [id]: { position: { lat: 35.6 - placedCount / 1000, lng: 139.65 } } } })
  await flown(page)
  const after = await camera(page)
  const size = await mapBox(page)
  const moved = off(after, before, size) <= 0.5
  if (!moved) await atRange(page, '場所が届いた後')
  return moved
}
const reopen = async (page) => {
  const { openedAt } = await stateOf(page)
  await set(page, { openedAt: openedAt + 1 })
  await page.waitForTimeout(250)
}
/** 「徒歩圏内だけ」の見た目と、輪・範囲。 */
async function walkIs(page, on, label) {
  assert.equal(await walk(page).getAttribute('aria-pressed'), String(on), `${label}: 徒歩圏内だけ`)
}

/** 縦に積んだ画素の色の数(1 = 1 色)。 */
async function colorsIn(page, clip) {
  const shot = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0)
    return new Set(new Uint32Array(context.getImageData(0, 0, bitmap.width, bitmap.height).data.buffer)).size
  }, shot)
}

// ── S1 寸法と順 ───────────────────────────────────────────────────────────────

for (const [width, height] of SIZES) {
  test('S1', `寸法・範囲・ピンの先・重なり(${width} × ${height})`, async (browser) => {
    const { page, errors, close } = await openPage(browser, { width, height })
    const h = mapHeight(height)
    const { left, gap, right } = memoColumns(width)
    const main = left + gap
    const wrong = []
    const check = async (label, locator, expected) => {
      const { x, y, width: w, height: tall } = await box(locator)
      const actual = [x, y, w, tall]
      expected.forEach((value, i) => {
        if (value !== null && Math.abs(value - actual[i]) > 1) wrong.push(`${label}: ${actual.join(' ')}(期待 ${expected.join(' ')})`)
      })
    }
    await check('地図の枠', page.locator('.mm-map'), [0, SA + 78, width, h])
    await check('タブ', tab(page, 'すべて'), [main, SA + 16, 54, 48])
    await check('行', page.locator('.mm-ct'), [0, SA + 78 + h, width, 44])
    await check('頁の列', page.locator('.mm-list'), [0, SA + 108 + h, width, height - (SA + 108 + h) - (SB + 82 - 42)])
    await check('1 行目の店名', nameOf(page, 'a8'), [main, SA + 108 + h + 13, null, 28])
    await check('2 行目の店名', nameOf(page, 'a1'), [main, SA + 108 + h + 13 + 73, null, 28])
    const walkBox = await box(walk(page))
    near(walkBox.x + walkBox.width - 12, width - right, 1, '「徒歩圏内だけ」の字の右端')
    near(walkBox.width - 24, 84, 2, '「徒歩圏内だけ」の字の幅')
    near(walkBox.height, 44, 1, '「徒歩圏内だけ」の高さ')
    const line = (name) => css(walk(page), name, '::after')
    assert.deepEqual([await line('top'), await line('height'), await line('background-color')], ['33px', '1px', 'rgb(180, 180, 180)'])
    assert.equal(await css(walk(page), 'color'), 'rgb(107, 107, 107)')
    assert.equal(await css(walk(page), 'font-size'), '14px')
    assert.equal(await css(rowIn(page, 'a8').locator('.memo-place'), 'font-size'), width <= 359 ? '12px' : '13px')
    assert.equal((await css(rowIn(page, 'a8'), 'grid-template-columns')).split(' ')[0], `${left}px`)

    // 選んだ時の線と、縦棒・ピン・店名。
    await atRange(page, '初め')
    const size = await mapBox(page)
    const now = await camera(page)
    assert.ok(now.zoom <= 13.2 + 1e-6, `ズーム ${now.zoom}`)
    const { rows } = await stateOf(page)
    const shown = rows.filter((row) => row.position !== null && row.status !== 'no_thanks')
    assert.deepEqual(await pinIds(page), shown.map(({ id }) => id).toSorted())
    assert.ok(!(await ids(page)).includes('a9'), '「もういい」が行に在る')
    for (const { id, position } of shown) {
      const point = pointInBox(now, size, position)
      const pin = await box(page.locator(`[data-pin="${id}"]`))
      if (Math.abs(pin.x + 12 - point.x) > 1 || Math.abs(pin.y + 29 - (SA + 78) - point.y) > 1) {
        wrong.push(`ピン ${id}: ${pin.x + 12} ${pin.y + 29 - SA - 78}(期待 ${point.x} ${point.y})`)
      }
      if (point.x < 0 || point.x > size.width || point.y < 28 || point.y > size.height) wrong.push(`${id} が範囲に無い`)
    }
    // Google の印と著作権の字が、地図の中で一番上に見える。
    const credits = await page.evaluate(() => {
      const frame = document.querySelector('.mm-map').getBoundingClientRect()
      const parts = [
        document.querySelector('.mm-map a[href*="maps.google.com/maps"] img, .mm-map a[href*="google.com/maps"] img'),
        [...document.querySelectorAll('.mm-map .gm-style-cc')].find((one) => /©|Google|地図データ|Map data/.test(one.textContent) && one.getBoundingClientRect().width > 0),
      ]
      return parts.map((part) => {
        if (!part) return '無い'
        const { left: l, right: r, top: t, bottom: b } = part.getBoundingClientRect()
        const inside = l >= frame.left - 1 && r <= frame.right + 1 && t >= frame.top && b <= frame.bottom + 1
        const top = document.elementFromPoint((l + r) / 2, (t + b) / 2)
        return inside && top?.closest('.mm-map') ? '見える' : `隠れる ${l} ${t} ${r} ${b} ${top?.className}`
      })
    })
    assert.deepEqual(credits, ['見える', '見える'])
    // 下の帯は、中の物より上。
    const covered = await page.evaluate(() => {
      const { left: l, top: t, width: w } = document.querySelector('.memo-bar').getBoundingClientRect()
      return [10, w / 2, w - 10].map((x) => document.elementFromPoint(l + x, t + 1)?.closest('.memo-bar') !== null)
    })
    assert.deepEqual(covered, [true, true, true])
    assert.equal(await css(page.locator('.mm'), 'isolation'), 'isolate')
    // 終わりまで送ると、最後の行の下が 安全域 + 118。
    await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 9999), CURRENT)
    const last = await box(inPage(page, '[data-row]').last())
    near(last.y + last.height, height - SB - 118, 1.5, '最後の行の下')
    assert.deepEqual(wrong, [])
    assert.deepEqual(errors, [])
    await close()
  })
}
test('S1', '選んだピン・店名・縦棒・印・選ぶ一覧の寸法', async (browser) => {
  const { page, close } = await openPage(browser)
  const h = mapHeight(852)
  await nameOf(page, 'a8').click()
  await flown(page)
  await atShop(page, 'a8')
  const pin = await box(page.locator('[data-pin="a8"]'))
  near(pin.x + 12, 393 / 2, 1, 'ピンの先の横')
  near(pin.y + 29, SA + 78 + h / 2 + 12, 1, 'ピンの先の縦')
  assert.equal(await css(page.locator('[data-pin="a8"] .mm-pin-mark'), 'transform'), 'matrix(1.4, 0, 0, 1.4, 0, 0)')
  const name = await box(pinName(page))
  near(name.x + 6, pin.x + 12 + 22, 0.6, '店名の左')
  near(name.y + 6, pin.y + 29 - 38, 0.6, '店名の上')
  near(name.height - 12, 28, 0.1, '店名の高さ')
  assert.equal(await css(pinName(page), 'font-size'), '18px')
  assert.equal(await css(pinName(page), 'font-family'), await css(page.locator('main.memo'), 'font-family'))
  assert.equal(await css(pinName(page), 'color'), 'rgb(38, 38, 38)')
  assert.equal(await css(pinName(page), 'visibility'), 'visible')
  // 選んだピンは一番上。
  const z = await page.$$eval('gmp-advanced-marker', (all) => all.map((one) => [one.querySelector('[data-pin]')?.dataset.pin, Number(one.zIndex)]))
  assert.equal(z.find(([id]) => id === 'a8')[1], 10)
  assert.equal(z.find(([id]) => id === 'a7')[1], 2)
  assert.equal(z.find(([id]) => id === 'a1')[1], 1)
  const mark = (key) => css(rowIn(page, 'a8'), key, '::before')
  assert.deepEqual([await mark('left'), await mark('top'), await mark('width'), await mark('height')], ['110px', '19px', '5px', '17px'])

  await rowIn(page, 'a8').locator('.ml-genre').click()
  await flown(page)
  const text = await box(chip(page))
  near(text.y, SA + 78 + h, 1, '印の上')
  near(text.height, 44, 1, '印の高さ')
  assert.equal(await css(chip(page), 'font-size'), '14px')
  assert.equal(await css(chip(page), 'color'), 'rgb(38, 38, 38)')
  const cross = await box(page.locator('.mm-ct .ml-ct-clear'))
  near(cross.x + cross.width - 8, 104, 1, '× の右')
  await chip(page).click()
  await page.waitForTimeout(300)
  const panel = await box(picker(page))
  near(panel.y, SA + 122 + h, 1, '選ぶ一覧の上')
  near(panel.y + panel.height, 852 - SB - 78, 1, '選ぶ一覧の下')
  await walk(page).click()
  await flown(page)
  assert.deepEqual(
    [await css(walk(page), 'height', '::after'), await css(walk(page), 'background-color', '::after'), await css(walk(page), 'color')],
    ['3px', 'rgb(38, 38, 38)', 'rgb(38, 38, 38)'],
  )
  await close()
})

// ── S2 押す ──────────────────────────────────────────────────────────────────

test('S2', '行を押すと選び、2 度目だけ店を開く。右の列の余白でも選べる。縦棒は消えない', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  const { x, y, width } = await box(rowIn(page, 'a8').locator('.ml-shop'))
  near(x + width, 393 - 26, 1, '押せる所の右端')
  await page.mouse.click(x + width - 4, y + 30)
  await flown(page)
  assert.deepEqual([await markedRow(page), await selectedPin(page)], ['a8', 'a8'])
  assert.deepEqual(await calls(page, 'open'), [])
  await atShop(page, 'a8')
  await page.waitForTimeout(2800)
  assert.equal(await css(rowIn(page, 'a8'), 'opacity', '::before'), '1')
  assert.equal(await css(rowIn(page, 'a8'), 'animation-name', '::before'), 'none')
  await nameOf(page, 'a8').click()
  assert.deepEqual(await calls(page, 'open'), ['a8'])
  assert.equal(await markedRow(page), 'a8')
  await nameOf(page, 'a1').click()
  await flown(page)
  assert.deepEqual([await markedRow(page), await selectedPin(page)], ['a1', 'a1'])
  assert.deepEqual(await calls(page, 'open'), ['a8'])
  assert.equal(await pinName(page).count(), 1)
  assert.deepEqual(errors, [])
  await close()
})
test('S2', 'ピンを押すと、行の頭が 10 下に来る。2 度目も店を開かない。何も無い所は何も替わらない', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await pressPin(page, 'a7')
  await page.waitForTimeout(900)
  assert.deepEqual([await markedRow(page), await selectedPin(page)], ['a7', 'a7'])
  await atShop(page, 'a7')
  const list = await box(page.locator('.mm-list'))
  near((await box(rowIn(page, 'a7'))).y - list.y, 10, 1, '行の頭')
  await drag(page, 40, 20)
  await page.waitForTimeout(600)
  await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 0), CURRENT)
  await pressPin(page, 'a7')
  await page.waitForTimeout(900)
  assert.deepEqual(await calls(page, 'open'), [])
  await atShop(page, 'a7', '2 度目')
  near((await box(rowIn(page, 'a7'))).y - list.y, 10, 1, '2 度目の行の頭')
  const before = await tops(page)
  const empty = await emptyPoint(page)
  await page.mouse.click(empty.x, empty.y)
  await page.waitForTimeout(700)
  await atShop(page, 'a7', '何も無い所を押した後')
  assert.deepEqual([await markedRow(page), await tops(page)], ['a7', before])
  assert.deepEqual(await allCalls(page), [])
  assert.deepEqual(errors, [])
  await close()
})
test('S2', '場所の無い行は縦棒だけ。null の在る行でも崩れない', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await set(page, { add: [{ id: 'z1', shopName: '場所の無い見本', genre: null, area: null, googlePlaceId: null }, { id: 'z2', shopName: null, googlePlaceId: null, position: north(300) }] })
  await flown(page)
  const before = await camera(page)
  await nameOf(page, 'z1').click()
  await flown(page)
  assert.deepEqual([await markedRow(page), await selectedPin(page)], ['z1', null])
  await sameCamera(page, before, '場所の無い行')
  near((await box(rowIn(page, 'z1'))).height, 73, 1, '行の高さ')
  await nameOf(page, 'z2').click()
  await flown(page)
  await atShop(page, 'z2')
  assert.equal(await pinName(page).count(), 0, '名前の無い店の横に字が出た')
  assert.equal(await nameOf(page, 'z2').innerText(), '店舗の情報を読み込めませんでした。')
  assert.deepEqual(errors, [])
  await close()
})
test('S2', '地図の店の字を押すと 1 回だけ知らせ、Google の窓を出さない', async (browser) => {
  const { page, close } = await openPage(browser)
  const poi = (placeId) =>
    page.evaluate((id) => {
      window.stopped = 0
      window.google.maps.event.trigger(window.memoMap, 'click', {
        placeId: id,
        latLng: window.memoMap.getCenter(),
        domEvent: new MouseEvent('click'),
        stop: () => void (window.stopped += 1),
      })
      return window.stopped
    }, placeId)
  assert.equal(await poi('poi-1'), 1)
  assert.deepEqual(await calls(page, 'poi'), ['poi-1'])
  assert.equal(await poi(null), 0)
  assert.deepEqual(await calls(page, 'poi'), ['poi-1'])
  await close()
})

// ── S3 地図の動き ─────────────────────────────────────────────────────────────

test('S3', '行を押すと 0.46 秒で動く。途中で触れると、その場で止まる', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  const seen = await track(page, () => nameOf(page, 'a1').click())
  assert.ok((await between(page, seen)) >= 4, '途中の値が無い')
  await atShop(page, 'a1')
  const size = await mapBox(page)
  const started = seen.find((one) => off(one, seen[0], size) > 0.01)
  const ended = seen.find((one) => off(one, seen.at(-1), size) < 0.01)
  near(ended.at - started.at, FLY, 130, '動いた時間')

  await reopen(page)
  await nameOf(page, 'a4').click()
  await page.waitForTimeout(120)
  const frame = await box(page.locator('.mm-map'))
  await page.mouse.move(frame.x + 60, frame.y + 60)
  await page.mouse.down()
  const stopped = await camera(page)
  await page.waitForTimeout(600)
  await sameCamera(page, stopped, '触れた後')
  assert.ok(off(stopped, shopCamera({ lat: 35.6256, lng: 139.6618 }), size) > 1, '止まる前に着いていた')
  await page.mouse.up()
  assert.equal(await selectedPin(page), 'a4')
  assert.deepEqual(errors, [])
  await close()
})
for (const [how, act] of [
  ['指', (page) => drag(page, 60, 30)],
  ['ホイール', (page) => page.mouse.wheel(0, -200)],
  ['2 度押し', async (page) => {
    const { x, y } = await emptyPoint(page)
    await page.mouse.dblclick(x, y)
  }],
  ['矢印のキー', async (page) => {
    const { x, y } = await emptyPoint(page)
    await page.mouse.click(x, y)
    // 地図は、押している間だけ動く。
    await page.keyboard.press('ArrowRight', { delay: 200 })
  }],
]) {
  test('S3', `${how}で動かした後は、場所の届いた店が来ても範囲へ戻らない`, async (browser) => {
    const { page, close } = await openPage(browser)
    assert.equal(await readsMoved(page), false, '動かす前')
    const { x, y } = await box(page.locator('.mm-map'))
    await page.mouse.move(x + 100, y + 100)
    const before = await camera(page)
    await act(page)
    await page.waitForTimeout(1000)
    assert.ok(off(await camera(page), before, await mapBox(page)) > 1, '地図が動いていない')
    assert.equal(await selectedPin(page), null, 'ピンを押した')
    assert.equal(await readsMoved(page), true, `${how}の後`)
    await reopen(page)
    assert.equal(await readsMoved(page), false, '合わせ直した後')
    await close()
  })
}
test('S3', '自分の動き・大きさの替わり・ピンの押しは、手で動かしたと読まない。大きさが替わっても中心は同じ', async (browser) => {
  const { page, close } = await openPage(browser)
  await tab(page, '夜').click()
  await settle(page, 1)
  await tab(page, 'すべて').click()
  await settle(page, 0)
  await flown(page)
  assert.equal(await readsMoved(page), false, '自分の動きの後')
  const before = await camera(page)
  await page.setViewportSize({ width: 430, height: 700 })
  await page.waitForTimeout(800)
  await sameCamera(page, before, '大きさが替わった後')
  assert.equal(await readsMoved(page), false, '大きさの替わりの後')
  await pressPin(page, 'a3')
  await flown(page)
  // 選びだけを消す(地図は店の所のまま)。
  await set(page, { edit: { a3: null } })
  assert.equal(await selectedPin(page), null)
  assert.equal(await readsMoved(page), false, 'ピンの押しの後')
  await close()
})
test('S3', '回せない・傾かない', async (browser) => {
  const { page, close } = await openPage(browser)
  const flags = await page.evaluate(() => [
    window.memoMap.get('headingInteractionEnabled'),
    window.memoMap.get('tiltInteractionEnabled'),
    window.memoMap.getHeading() ?? 0,
    window.memoMap.getTilt() ?? 0,
  ])
  assert.deepEqual(flags, [false, false, 0, 0])
  await close()
})
test('S3', '端へ動かすと、店名の左右が替わる。長い店名は「…」', async (browser) => {
  const { page, close } = await openPage(browser)
  await nameOf(page, 'a1').click()
  await flown(page)
  assert.equal(await pinName(page).getAttribute('data-side'), 'right')
  // 指で右へ動かしている間に(地図が止まった知らせを待たずに)替わる。
  await page.evaluate(() => {
    window.sides = []
    let stopped = false
    window.memoMap.addListener('idle', () => void (stopped = true))
    const step = () => {
      window.sides.push([document.querySelector('.mm-pin-name').dataset.side, stopped])
      window.sidesFrame = requestAnimationFrame(step)
    }
    step()
  })
  const { x, y } = await box(page.locator('.mm-map'))
  await page.mouse.move(x + 60, y + 60)
  await page.mouse.down()
  await page.mouse.move(x + 210, y + 60, { steps: 25 })
  // 地図は指より遅れて動くので、追い付くまで押したままにする。
  await page.waitForTimeout(400)
  const during = await page.evaluate(() => (cancelAnimationFrame(window.sidesFrame), window.sides))
  assert.ok(during.some(([side, stopped]) => side === 'left' && !stopped), '指を離す前に替わらない')
  await page.mouse.up()
  await page.waitForTimeout(500)
  const text = await box(pinName(page))
  const pin = await box(page.locator('[data-pin="a1"]'))
  assert.equal(await pinName(page).getAttribute('data-side'), nameSide(pin.x + 12, Math.ceil(text.width - 12), 393))
  near(text.x + text.width - 6, pin.x + 12 - MEMO_MAP_NAME.gap, 0.6, '左の店名の右端')

  await set(page, { edit: { a8: { shopName: 'とても長い名前の店なので末尾が消えるはずの小さな洋食屋' } } })
  await nameOf(page, 'a8').click()
  await flown(page)
  const long = await pinName(page).evaluate((element) => ({
    width: element.getBoundingClientRect().width - 12,
    cut: element.scrollWidth > element.clientWidth,
    overflow: getComputedStyle(element).textOverflow,
  }))
  near(long.width, nameMaxWidth(393), 0.6, '長い店名の幅')
  assert.deepEqual([long.cut, long.overflow], [true, 'ellipsis'])
  const longBox = await box(pinName(page))
  assert.ok(longBox.x >= 0 && longBox.x + longBox.width <= 393, `店名がはみ出す ${JSON.stringify(longBox)}`)
  await close()
})
test('S3', '払った勢いで流れている途中に行を押しても、店の所で止まる', async (browser) => {
  const { page, close } = await openPage(browser)
  await drag(page, 120, 50, { hold: 0 })
  await nameOf(page, 'a8').click()
  await page.waitForTimeout(1500)
  await atShop(page, 'a8')
  await close()
})
test('S3', '「動きを減らす」は、途中の値が無い', async (browser) => {
  const { page, close } = await openPage(browser, { reduced: true })
  const seen = await track(page, () => nameOf(page, 'a1').click())
  assert.equal(await between(page, seen), 0)
  await atShop(page, 'a1')
  await page.evaluate((selector) => {
    window.scrolls = []
    const list = document.querySelector(selector)
    list.addEventListener('scroll', () => window.scrolls.push(Math.round(list.scrollTop)))
  }, CURRENT)
  await pressPin(page, 'a7')
  await page.waitForTimeout(400)
  const scrolls = await page.evaluate(() => [...new Set(window.scrolls)])
  assert.ok(scrolls.length <= 1, `一覧がなめらかに動いた ${scrolls}`)
  await close()
})

// ── S4 タブと払い ─────────────────────────────────────────────────────────────

test('S4', 'タブでも払いでも、1 回だけ知らせ、選びが消え、ピンと範囲が替わる', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await nameOf(page, 'a8').click()
  await flown(page)
  const seen = await track(page, () => tab(page, '夜').click())
  await settle(page, 1)
  assert.ok((await between(page, seen)) >= 4, '範囲へ動かない')
  assert.deepEqual(await calls(page, 'list'), ['l1'])
  assert.deepEqual([await markedRow(page), await selectedPin(page)], [null, null])
  assert.deepEqual(await pinIds(page), ['a1', 'a4', 'a7', 'a8'])
  assert.deepEqual(await ids(page), ['a8', 'a1', 'a7', 'a4'])
  await atRange(page, '夜')
  await swipeTo(page, 2)
  await settle(page, 2)
  await flown(page)
  assert.deepEqual(await calls(page, 'list'), ['l1', 'l2'])
  assert.deepEqual(await pinIds(page), ['a2', 'a7'])
  await atRange(page, 'お茶')
  // 場所の在る店が無いリスト。
  await tab(page, '旅先').click()
  await settle(page, 3)
  await flown(page)
  await sameCamera(page, { center: HERE, zoom: 12.8 }, '場所の在る店が無い時')
  const inert = await page.$$eval('.ml-page', (pages) => pages.map((one) => one.inert))
  assert.deepEqual(inert, [true, true, true, false])
  assert.deepEqual(errors, [])
  await close()
})
test('S4', '送った所は頁ごとに残る。同じタブは先頭へ戻すだけ', async (browser) => {
  const { page, close } = await openPage(browser, { rows: 'M' })
  await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 300), CURRENT)
  await tab(page, '夜').click()
  await settle(page, 1)
  await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 150), CURRENT)
  await tab(page, 'すべて').click()
  await settle(page, 0)
  assert.deepEqual((await tops(page)).slice(0, 2), [300, 150])
  await flown(page)
  const [first] = await page.evaluate((selector) => {
    const top = document.querySelector('.mm-ct').getBoundingClientRect().bottom
    return [...document.querySelectorAll(`${selector} [data-row]`)].filter((row) => row.getBoundingClientRect().top > top).map((row) => row.dataset.row)
  }, CURRENT)
  await nameOf(page, first).click()
  await flown(page)
  await clearCalls(page)
  await tab(page, 'すべて').click()
  await page.waitForTimeout(900)
  assert.deepEqual((await tops(page)).slice(0, 2), [0, 150])
  assert.equal(await selectedPin(page), first)
  await atShop(page, first)
  assert.deepEqual(await allCalls(page), [])
  await close()
})

// ── S5 絞りと選ぶ一覧 ──────────────────────────────────────────────────────────

/** 選びを作り、一覧を送り、地図を手で動かした所。 */
async function dirty(page, id = 'a8') {
  await nameOf(page, id).click()
  await flown(page)
  await drag(page, 30, 20)
  await page.waitForTimeout(400)
  await scrollAll(page)
  await clearCalls(page)
}
/** 絞りが替わった時の形: 選びなし・全部の頁が先頭・範囲。 */
async function refiltered(page, label, given) {
  await flown(page)
  assert.deepEqual([await markedRow(page), await selectedPin(page)], [null, null], `${label}: 選び`)
  assert.deepEqual(new Set(await tops(page)), new Set([0]), `${label}: 送った所`)
  await atRange(page, label, given)
}
test('S5', '行のジャンル・印・×', async (browser) => {
  const { page, errors, close } = await openPage(browser, { rows: 'M' })
  const genre = (name) => inPage(page, `.ml-genre[aria-label="${name}だけにする"]`)
  const [first] = await ids(page)
  await dirty(page, first)
  await genre('酒場').first().click()
  await refiltered(page, '行のジャンル')
  assert.deepEqual(await calls(page, 'genres'), [['酒場']])
  assert.equal(await chip(page).innerText(), '酒場')
  const [next] = await ids(page)
  await dirty(page, next)
  await genre('酒場').first().click()
  await refiltered(page, 'もう一度')
  assert.deepEqual(await calls(page, 'genres'), [[]])
  assert.equal(await chip(page).count(), 0)

  await set(page, { genres: ['酒場'] })
  await dirty(page, next)
  const before = await camera(page)
  const scrolled = await tops(page)
  await chip(page).click()
  assert.equal(await picker(page).count(), 1)
  await chip(page).click()
  assert.equal(await picker(page).count(), 0)
  assert.equal(await selectedPin(page), next)
  assert.deepEqual(await tops(page), scrolled)
  await sameCamera(page, before, '印の開け閉め')
  assert.deepEqual(await allCalls(page), [])
  await chip(page).click()
  await page.getByRole('button', { name: '外す' }).click()
  await refiltered(page, '×')
  assert.deepEqual(await calls(page, 'genres'), [[]])
  assert.equal(await picker(page).count(), 0)
  assert.deepEqual(errors, [])
  await close()
})
test('S5', '選ぶ一覧で足す・「すべて」・「決定」・余白', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  const item = (name) => picker(page).getByRole('button', { name, exact: true })
  await set(page, { genres: ['イタリアン'] })
  await flown(page)
  await chip(page).click()
  // 「もういい」の店だけのジャンル(ビストロ)は出ない。
  assert.deepEqual(await picker(page).getByRole('button').allInnerTexts(), ['決定', 'すべて', 'イタリアン', 'お茶', '韓国料理', '和食蕎麦'])
  await item('お茶').click()
  await refiltered(page, '足す')
  assert.deepEqual(await calls(page, 'genres'), [['イタリアン', 'お茶']])
  assert.equal(await chip(page).innerText(), 'ジャンル 2')
  assert.deepEqual(await pinIds(page), ['a2', 'a3', 'a4'])
  assert.equal(await picker(page).count(), 1)
  // 開いたままピンを押す。
  await pressPin(page, 'a3')
  await flown(page)
  assert.equal(await picker(page).count(), 1)
  assert.equal(await selectedPin(page), 'a3')
  assert.equal(await pinName(page).innerText(), 'Sample Three')
  await page.keyboard.press('Escape')
  assert.equal(await picker(page).count(), 1, 'Escape で閉じた')
  await clearCalls(page)
  await item('決定').click()
  await refiltered(page, '決定')
  assert.equal(await picker(page).count(), 0)
  assert.deepEqual(await allCalls(page), [])

  await chip(page).click()
  await item('すべて').click()
  await refiltered(page, 'すべて')
  assert.deepEqual(await calls(page, 'genres'), [[]])
  assert.equal(await chip(page).count(), 0)
  assert.equal(await picker(page).count(), 1, '印が消えても開いたまま')
  await pressPin(page, 'a8')
  await flown(page)
  const { x, y, width } = await box(picker(page))
  await page.mouse.click(x + width - 40, y + 150)
  assert.equal(await picker(page).count(), 0)
  assert.equal(await selectedPin(page), 'a8')
  await atShop(page, 'a8', '余白で閉じた後')
  assert.deepEqual(errors, [])
  await close()
})
test('S5', '選ぶ一覧が開いたまま、設定を開いて戻っても開いている。タブ・徒歩圏内だけでは閉じる', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { genres: ['イタリアン', '和食蕎麦'] })
  await chip(page).click()
  await set(page, { active: false })
  assert.equal(await picker(page).count(), 1)
  await set(page, { active: true })
  assert.equal(await picker(page).count(), 1)
  await tab(page, '夜').click()
  await settle(page, 1)
  assert.equal(await picker(page).count(), 0)
  await chip(page).click()
  await tab(page, '夜').click()
  assert.equal(await picker(page).count(), 1, '同じタブで閉じた')
  await walk(page).click()
  await flown(page)
  assert.equal(await picker(page).count(), 0)
  await close()
})
test('S5', '0 件の文と「すべて見る」。名前の無い店は、選ぶ一覧の上でピンの名前を取る', async (browser) => {
  const { page, asked, close } = await openPage(browser)
  await tab(page, '夜').click()
  await settle(page, 1)
  await walk(page).click()
  await set(page, { genres: ['韓国料理'] })
  await flown(page)
  assert.match(await inPage(page, '.ml-none').innerText(), /^当てはまる店がありません。\s+すべて見る$/)
  near((await inPage(page, '.ml-none').evaluate((one) => one.getBoundingClientRect().top)) , (await box(page.locator('.mm-list'))).y, 1, '空の文の上')
  assert.equal(await css(inPage(page, '.ml-none'), 'padding-top'), '20px')
  await clearCalls(page)
  await inPage(page, '.ml-all').click()
  await refiltered(page, 'すべて見る')
  await walkIs(page, false, 'すべて見る')
  assert.deepEqual(await calls(page, 'genres'), [[]])
  assert.deepEqual(await calls(page, 'list'), [])
  assert.equal((await stateOf(page)).listId, 'l1')
  await tab(page, '旅先').click()
  await settle(page, 3)
  await set(page, { edit: { a6: null } })
  assert.equal(await inPage(page, '.ml-none').innerText(), 'まだ店がありません。')

  await tab(page, 'すべて').click()
  await settle(page, 0)
  await set(page, { genres: ['お茶'], edit: { a2: { shopName: null, googlePlaceId: 'g-tea' } } })
  await chip(page).click()
  await flown(page)
  await pressPin(page, 'a2')
  await flown(page)
  await pinName(page).waitFor()
  assert.equal(await pinName(page).innerText(), '店 g-tea')
  assert.equal(asked.filter((id) => id === 'g-tea').length, 1)
  await close()
})

// ── S6 位置 ──────────────────────────────────────────────────────────────────

const walkText = (page, id) => rowIn(page, id).locator('.memo-place-walk')
const NEAR = ['a8', 'a1', 'a3', 'a7', 'a5', 'a4', 'a2', 'a6']
const NEWEST = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']
const ring = (page) => page.evaluate(() => window.ring?.length ?? null)

test('S6', '位置が届くと、青い点・近い順・徒歩の字。地図は動かない', async (browser) => {
  const { page, errors, sent, close } = await openPage(browser, { geo: null })
  assert.deepEqual(await ids(page), NEWEST)
  assert.equal(await dot(page).count(), 0)
  assert.equal(await page.locator('.memo-place-walk').count(), 0)
  await atRange(page, '初め', { from: null })
  const before = await camera(page)
  await answer(page, 'here')
  await page.waitForTimeout(300)
  assert.equal(await dot(page).count(), 1)
  assert.deepEqual(await ids(page), NEAR)
  // 650 m の 1.3 倍を分速 80 m で 11 分。60 分を超えたら km。
  assert.equal(await walkText(page, 'a1').innerText(), '徒歩11分')
  // 下に隠れた行は描かれていないので、`innerText` では読めない(content-visibility)。
  assert.match(await walkText(page, 'a4').textContent(), /^約\d+km$/)
  assert.equal(await walkText(page, 'a6').count(), 0)
  await set(page, { add: [{ id: 'k4', position: north(4000) }] })
  assert.equal(await walkText(page, 'k4').textContent(), '約4km')
  await set(page, { edit: { k4: null } })
  await sameCamera(page, before, '位置が届いた後')
  assert.equal(await watchCount(page), 1)
  assert.equal(await banner(page).count(), 0)
  // 位置の値を、どの要求にも入れない。輪が出ると今いる所が地図の真ん中に来るので、その後は、見えている範囲を送る地図の要求を除く。
  const leaks = () => sent.filter((one) => !/^(data|blob):/.test(one) && /35\.6717|139\.6949/.test(one))
  assert.deepEqual(leaks(), [])
  await walk(page).click()
  await flown(page)
  assert.deepEqual(leaks().filter((one) => !/^https:\/\/maps\.(googleapis|gstatic)\.com\//.test(one)), [])
  assert.deepEqual(errors, [])
  await close()
})
test('S6', '拒否は帯。戻っても求め直さない。× で閉じる', async (browser) => {
  const { page, close } = await openPage(browser, { geo: 'denied' })
  assert.equal(await banner(page).count(), 1)
  const { x, y, width } = await box(banner(page))
  near(x, 12, 0.6, '帯の左')
  near(y, SA + 78 + 8, 1, '帯の上')
  near(width, 393 - 24, 1, '帯の幅')
  assert.deepEqual(await ids(page), NEWEST)
  assert.equal(await watchCount(page), 0)
  await set(page, { active: false })
  await set(page, { active: true })
  assert.equal(await geoCount(page), 1)
  await banner(page).getByRole('button', { name: '閉じる' }).click()
  assert.equal(await banner(page).count(), 0)
  await close()
})
test('S6', '時間切れは帯を出さず、戻るたびに求め直す', async (browser) => {
  const { page, close } = await openPage(browser, { geo: 'timeout' })
  assert.equal(await banner(page).count(), 0)
  await set(page, { active: false })
  assert.equal(await geoCount(page), 1)
  await set(page, { active: true })
  assert.equal(await geoCount(page), 2)
  await answer(page, 'here')
  assert.deepEqual(await ids(page), NEAR)
  await set(page, { active: false })
  await set(page, { active: true })
  assert.equal(await geoCount(page), 2)
  await close()
})
test('S6', '初めから隠れていれば求めない。隠れている間に届いた位置は、戻った描画で点と並びが一緒に替わる', async (browser) => {
  const { page, close } = await openPage(browser, { off: true })
  assert.equal(await geoCount(page), 0)
  await set(page, { active: true })
  assert.equal(await geoCount(page), 1)
  await set(page, { active: false })
  await answer(page, 'here')
  assert.deepEqual([await dot(page).count(), await ids(page)], [0, NEWEST])
  assert.equal(await watchCount(page), 0)
  await page.evaluate((selector) => {
    window.together = []
    const look = () => {
      window.together.push([
        document.querySelectorAll('.memo-place-walk').length > 0,
        document.querySelector(`${selector} [data-row]`).dataset.row,
      ])
      window.togetherFrame = requestAnimationFrame(look)
    }
    look()
  }, CURRENT)
  await set(page, { active: true })
  await page.waitForTimeout(200)
  const states = await page.evaluate(() => [...new Set(window.together.map((one) => one.join(' ')))])
  assert.deepEqual(states, ['false a1', 'true a8'])
  assert.deepEqual([await dot(page).count(), await ids(page)], [1, NEAR])
  await close()
})
test('S6', '隠れている間に同意すると、戻った時から近い順', async (browser) => {
  const { page, close } = await openPage(browser, { geo: null })
  await set(page, { open: false })
  await answer(page, 'here')
  await dot(page).waitFor({ state: 'attached' })
  const before = await camera(page)
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { active: false })
  await set(page, { open: true })
  assert.deepEqual(await ids(page), NEWEST)
  await set(page, { active: true })
  assert.deepEqual(await ids(page), NEAR)
  assert.ok((await page.locator('.memo-place-walk').count()) > 0)
  await flown(page)
  await sameCamera(page, before, '戻った後')
  await close()
})
test('S6', '「徒歩圏内だけ」: 輪・範囲・先頭。外すと範囲で、輪が消える', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await page.evaluate(() => {
    window.ring = []
    const { Circle } = window.google.maps
    const setMap = Circle.prototype.setMap
    Circle.prototype.setMap = function (map) {
      setMap.call(this, map)
      window.ring = window.ring.filter((one) => one !== this)
      if (map !== null) window.ring.push(this)
    }
  })
  await dirty(page)
  await walk(page).click()
  await refiltered(page, '選ぶ', { walkOnly: true })
  await walkIs(page, true, '選ぶ')
  assert.deepEqual(await ids(page), ['a8', 'a1'])
  assert.deepEqual(await pinIds(page), ['a1', 'a8'])
  assert.equal(await ring(page), 1)
  const circle = await page.evaluate(() => {
    const [one] = window.ring
    return [one.getRadius(), one.getCenter().toJSON(), one.get('strokeWeight'), one.get('strokeColor'), one.get('strokeOpacity'), one.get('fillOpacity'), one.get('clickable')]
  })
  near(circle[0], 923, 1, '輪の半径')
  assert.deepEqual(circle.slice(1), [HERE, 1, '#5a6f84', 0.55, 0, false])
  await walk(page).click()
  await refiltered(page, '外す')
  await walkIs(page, false, '外す')
  assert.equal(await ring(page), 0)
  assert.deepEqual(errors, [])
  await close()
})
test('S6', '同意の答え: 真・偽・例外・もう一度押す・待つ間に位置の失敗・隠れて真', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { open: false })
  await reopen(page)
  const press = () => walk(page).click()
  for (const how of [false, 'throw']) {
    await press()
    assert.equal(await page.evaluate(() => window.memoMapTest.consents.length), 1, String(how))
    await consent(page, how)
    await walkIs(page, false, String(how))
  }
  // もう一度押すと取り消し。遅れて真が来ても選ばない。
  await press()
  await press()
  await consent(page, true)
  await walkIs(page, false, '取り消した後の真')
  // 隠れている間に真が来ても選ばず、戻った後の次の 1 押しで選ばれる。
  await press()
  await set(page, { active: false })
  await consent(page, true)
  await set(page, { active: true })
  await walkIs(page, false, '隠れて真')
  await clearCalls(page)
  await press()
  await walkIs(page, true, '次の 1 押し')
  assert.deepEqual(await calls(page, 'consent'), [])
  await close()

  const again = await openPage(browser, { geo: null })
  await set(again.page, { open: false })
  await walk(again.page).click()
  await answer(again.page, 'timeout')
  await again.page.waitForTimeout(100)
  await consent(again.page, true)
  // 同意の待ちが続いていたので、位置を求め直す。
  assert.equal(await geoCount(again.page), 2)
  await answer(again.page, 'here')
  await walkIs(again.page, true, '位置の失敗の後の同意')
  await again.close()
})
test('S6', '「徒歩圏内だけ」が位置を待つ: 成功・時間切れ・拒否・初めの回の残り', async (browser) => {
  const { page, close } = await openPage(browser, { geo: 'timeout' })
  await walk(page).click()
  await walkIs(page, false, '待つ間')
  assert.equal(await geoCount(page), 2)
  await answer(page, 'timeout')
  await page.waitForTimeout(100)
  await answerLate(page)
  await walkIs(page, false, '時間切れの後')
  assert.equal(await banner(page).count(), 0)
  await close()

  const denied = await openPage(browser, { geo: 'denied' })
  await denied.page.locator('.mm-banner').getByRole('button', { name: '閉じる' }).click()
  await walk(denied.page).click()
  assert.equal(await banner(denied.page).count(), 1, '帯を出し直す')
  await answer(denied.page, 'denied')
  await denied.page.waitForTimeout(100)
  await walkIs(denied.page, false, '拒否')
  assert.equal(await banner(denied.page).count(), 1)
  // 前の押しは諦めているので、後から許しても選ばれない。
  await banner(denied.page).getByRole('button', { name: 'もう一度試す' }).click()
  await answer(denied.page, 'here')
  await walkIs(denied.page, false, '諦めた後の成功')
  await denied.close()

  const first = await openPage(browser, { geo: null })
  await walk(first.page).click()
  assert.equal(await geoCount(first.page), 1, '答えの前に 2 回目を求めた')
  await answer(first.page, 'timeout')
  assert.equal(await geoCount(first.page), 2)
  await answer(first.page, 'here')
  await walkIs(first.page, true, '初めの回の後の成功')
  await first.close()

  const twice = await openPage(browser, { geo: null })
  await walk(twice.page).click()
  await answer(twice.page, 'timeout')
  await answer(twice.page, 'timeout')
  await twice.page.waitForTimeout(100)
  assert.equal(await geoCount(twice.page), 2)
  await set(twice.page, { active: false })
  await set(twice.page, { active: true })
  await answer(twice.page, 'here')
  await walkIs(twice.page, false, '2 回とも時間切れの後')
  await twice.close()
})
/** 諦めた後に位置が届いても選ばれない事を見るために、戻って求め直させる。 */
async function answerLate(page) {
  await set(page, { active: false })
  await set(page, { active: true })
  await answer(page, 'here')
}
test('S6', '「徒歩圏内だけ」が位置を待つ間に隠れる: 成功・拒否・時間切れ', async (browser) => {
  for (const [how, on] of [['here', true], ['denied', false], ['timeout', true]]) {
    const { page, close } = await openPage(browser, { geo: 'timeout' })
    await walk(page).click()
    await set(page, { active: false })
    await answer(page, how)
    await set(page, { active: true })
    await page.waitForTimeout(100)
    if (how === 'timeout') {
      assert.equal(await geoCount(page), 3, '戻って求め直さない')
      await walkIs(page, false, '求め直す間')
      await answer(page, 'here')
    }
    await walkIs(page, on, how)
    assert.equal(await banner(page).count(), how === 'denied' ? 1 : 0)
    if (how === 'denied') {
      await banner(page).getByRole('button', { name: 'もう一度試す' }).click()
      await answer(page, 'here')
      await walkIs(page, false, '拒否の後の成功')
    }
    await close()
  }
})
test('S6', '帯の「もう一度試す」', async (browser) => {
  const { page, close } = await openPage(browser, { geo: 'denied' })
  const retry = () => banner(page).getByRole('button', { name: 'もう一度試す' })
  const spinning = () => banner(page).locator('.spinner').count()
  await retry().click()
  assert.equal(await spinning(), 1)
  await answer(page, 'denied')
  await page.waitForTimeout(150)
  assert.equal(await spinning(), 1, '印が 600 ms より短い')
  await page.waitForTimeout(700)
  assert.equal(await spinning(), 0)
  assert.equal(await banner(page).count(), 1)
  assert.match(await banner(page).innerText(), /読み込|再読/)
  // 答えが無い間は回ったまま。隠れると下りる。
  await retry().click()
  await page.waitForTimeout(1200)
  assert.equal(await spinning(), 1)
  await set(page, { active: false })
  await set(page, { active: true })
  assert.equal(await spinning(), 0)
  // × の後に、その回の答えが来ても出さない。
  await answer(page, 'denied')
  await page.waitForTimeout(100)
  await retry().click()
  await banner(page).getByRole('button', { name: '閉じる' }).click()
  await answer(page, 'denied')
  await page.waitForTimeout(700)
  assert.equal(await banner(page).count(), 0)
  await close()
  for (const how of ['here', 'timeout']) {
    const next = await openPage(browser, { geo: 'denied' })
    await banner(next.page).getByRole('button', { name: 'もう一度試す' }).click()
    await answer(next.page, how)
    await next.page.waitForTimeout(200)
    assert.equal(await banner(next.page).count(), 0, how)
    assert.equal(await dot(next.page).count(), how === 'here' ? 1 : 0)
    await next.close()
  }
})
test('S6', '見張り: 点だけ動く・一時の失敗・隠れる・許可の取り消し', async (browser) => {
  const { page, close } = await openPage(browser)
  await page.waitForTimeout(600)
  const before = await camera(page)
  const start = await box(dot(page))
  await watched(page, 'here', north(150))
  await page.waitForTimeout(1500)
  assert.ok((await box(dot(page))).y < start.y - 1, '点が動かない')
  assert.deepEqual(await ids(page), NEAR)
  assert.equal(await walkText(page, 'a1').innerText(), '徒歩11分')
  await sameCamera(page, before, '見張りの後')
  await watched(page, 'timeout')
  assert.equal(await dot(page).count(), 1)
  await set(page, { active: false })
  assert.deepEqual([await watchCount(page), await page.evaluate(() => window.geo.cleared > 0)], [0, true])
  await set(page, { active: true })
  assert.equal(await watchCount(page), 1)
  assert.equal(await geoCount(page), 1)
  await walk(page).click()
  await flown(page)
  await watched(page, 'denied')
  await page.waitForTimeout(200)
  await walkIs(page, false, '取り消し')
  assert.deepEqual([await dot(page).count(), await page.locator('.memo-place-walk').count(), await banner(page).count()], [0, 0, 1])
  assert.equal(await watchCount(page), 0)
  await refiltered(page, '取り消し', { from: null })
  await close()
})
test('S6', '200 m 以上の並べ替えは、開いた後の 1 回と、ほかのアプリから戻った後の 1 回だけ', async (browser) => {
  const { page, close } = await openPage(browser)
  const first = async () => (await ids(page))[0]
  const [NEAR_A1, NEAR_A8] = [{ lat: 35.6763, lng: 139.6993 }, { lat: 35.6691, lng: 139.696 }]
  assert.equal(await first(), 'a8')
  await watched(page, 'here', NEAR_A1)
  assert.equal(await first(), 'a1', '開いた後の 1 回')
  await watched(page, 'here', NEAR_A8)
  assert.equal(await first(), 'a1', '2 回目は替えない')
  await visible(page)
  await watched(page, 'here', NEAR_A8)
  assert.equal(await first(), 'a8', 'ほかのアプリから戻った後の 1 回')
  await watched(page, 'here', NEAR_A1)
  assert.equal(await first(), 'a8', 'その 2 回目は替えない')
  await close()
})

// ── S7 読めない時と読み直し ────────────────────────────────────────────────────

const card = (page) => page.locator('.mm-notice [role="alert"]')
test('S7', 'script が遅い: 待つ間に押した店から始まり、動かない', async (browser) => {
  const { page, release, close } = await openPage(browser, { script: 'hold' })
  assert.equal(await css(page.locator('.mm-map'), 'background-color'), 'rgb(255, 255, 255)')
  assert.equal(await page.locator('.gm-style').count(), 0)
  await tab(page, '夜').click()
  await settle(page, 1)
  await nameOf(page, 'a1').click()
  await page.evaluate(() => {
    window.track = []
    const step = () => {
      const center = window.memoMap?.getCenter()
      if (center) window.track.push({ center: center.toJSON(), zoom: window.memoMap.getZoom() })
      requestAnimationFrame(step)
    }
    step()
  })
  release()
  await mapReady(page)
  await atShop(page, 'a1')
  const seen = await page.evaluate(() => window.track)
  assert.equal(await between(page, seen), 0)
  assert.ok(off(seen[0], seen.at(-1), await mapBox(page)) < 0.5, '初めの位置から動いた')
  await close()
})
test('S7', 'script が遅い: 場所の在る店が無ければ、先に届いた今いる所から始まる', async (browser) => {
  const { page, release, close } = await openPage(browser, { script: 'hold', rows: 'none' })
  release()
  await mapReady(page)
  assert.equal(await dot(page).count(), 1)
  await sameCamera(page, { center: HERE, zoom: 12.8 }, '初めの位置')
  await close()
})
const listWorks = async (page) => {
  await nameOf(page, 'a8').click()
  assert.equal(await markedRow(page), 'a8')
  await tab(page, '夜').click()
  await settle(page, 1)
  assert.deepEqual(await ids(page), ['a8', 'a1', 'a7', 'a4'])
  await nameOf(page, 'a1').click()
  await page.waitForTimeout(400)
  assert.equal(await markedRow(page), 'a1')
}
test('S7', 'script が読めない: カード。一覧は使え、名前の無い店は失敗の文', async (browser) => {
  const { page, errors, close } = await openPage(browser, { script: 'fail', geo: 'denied' })
  await card(page).waitFor()
  assert.equal(await banner(page).count(), 0, '帯が一緒に出た')
  await set(page, { add: [{ id: 'z3', shopName: null }] })
  await page.waitForTimeout(300)
  assert.equal(await nameOf(page, 'z3').innerText(), '店舗の情報を読み込めませんでした。')
  assert.deepEqual(errors, [])
  await close()
  const next = await openPage(browser, { script: 'fail' })
  await card(next.page).waitFor()
  await listWorks(next.page)
  assert.deepEqual(next.errors, [])
  await next.close()
})
/**
 * 拒否の時に Google が残す誤りを除く。壊した地図の仕事が Google の中で後から走って出る物で、ピンも現在地も無くても出て、画面は落ちない。
 * 境界で受けていない物で、こちらの行が stack に在る物は除かない。
 */
async function refusalSettled(page, errors) {
  await page.waitForTimeout(500)
  const ours = errors.filter((error) => {
    // 境界が受けた物(画面は落ちていない)。
    if (error.includes('It was handled by the <RefusedMapBoundary> error boundary')) return false
    const lines = error.split('\n').filter((line) => /^\s*at |@http/.test(line))
    return lines.length === 0 || !lines.every((line) => line.includes('https://maps.googleapis.com/maps-api-v3/'))
  })
  assert.deepEqual(ours, [])
  errors.length = 0
}
test('S7', '鍵の拒否: カード。その後にタブと行を押しても落ちない', async (browser) => {
  // 現在地の点が出る途中に拒否が届く事が在り、時機は回ごとに違うので、何度か開く。
  for (let i = 0; i < 8; i += 1) {
    const { page, errors, close } = await openPage(browser, { script: 'refused' })
    await card(page).waitFor()
    await refusalSettled(page, errors)
    assert.equal(await page.locator('.mm-map .gm-style').count(), 0)
    await listWorks(page)
    await walk(page).click()
    await page.waitForTimeout(600)
    assert.deepEqual(errors, [])
    assert.equal(await card(page).count(), 1)
    await close()
  }
})
test('S7', '隠れている間の鍵の拒否でも落ちない', async (browser) => {
  const { page, errors, close } = await openPage(browser, { script: 'refused', off: true })
  await card(page).waitFor({ state: 'attached' })
  await refusalSettled(page, errors)
  await set(page, { active: true })
  await answer(page, 'here')
  await listWorks(page)
  assert.deepEqual(errors, [])
  await close()
})
for (const [width, height] of [[320, 568], [375, 667], [393, 852]]) {
  test('S7', `通信なしの覆いと、読めない時のカードが全部見え、「再試行」が押せる(${width} × ${height})`, async (browser) => {
    const seen = (page) =>
      page.evaluate(() => {
        const one = document.querySelector('.mm-notice [role="alert"]')
        const { left, right, top, bottom } = one.getBoundingClientRect()
        // タブの押せる所(箱の下の余白は含まない)。
        const tabs = Math.max(...[...document.querySelectorAll('.memo-tabs [role="tab"]')].map((tab) => tab.getBoundingClientRect().bottom))
        const bar = document.querySelector('.memo-bar').getBoundingClientRect().top
        const button = one.querySelector('button').getBoundingClientRect()
        const points = [[left + 20, top + 4], [right - 20, top + 4], [left + 20, bottom - 4], [right - 20, bottom - 4]]
        const { wordBreak, lineBreak } = getComputedStyle(one.querySelector('p'))
        const page = getComputedStyle(document.body)
        return {
          inside: top >= tabs - 0.5 && bottom <= bar + 0.5,
          shown: points.every(([x, y]) => one.contains(document.elementFromPoint(x, y))),
          pressable: one.querySelector('button').contains(document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2)),
          folds: [wordBreak, lineBreak].join() === [page.wordBreak, page.lineBreak].join() && wordBreak === 'keep-all',
        }
      })
    const good = { inside: true, shown: true, pressable: true, folds: true }
    const { page, close } = await openPage(browser, { width, height, geo: 'denied' })
    assert.equal(await banner(page).count(), 1)
    await page.context().setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await card(page).waitFor()
    assert.deepEqual(await seen(page), good, '通信なし')
    assert.equal(await banner(page).count(), 0, '帯が一緒に出た')
    await card(page).getByRole('button').click()
    assert.equal(await card(page).count(), 1, '通信が無いのに消えた')
    await page.context().setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await drawn(page)
    assert.equal(await card(page).count(), 0)
    assert.equal(await banner(page).count(), 1)
    await close()
    const failed = await openPage(browser, { width, height, script: 'fail' })
    await card(failed.page).waitFor()
    assert.deepEqual(await seen(failed.page), good, '読めない')
    await failed.close()
  })
}
test('S7', '直に開いて、サーバと画面の描画の食い違いの知らせが無い', async (browser) => {
  const { errors, close } = await openPage(browser)
  assert.deepEqual(errors, [])
  await close()
})

// ── S8 外観 ──────────────────────────────────────────────────────────────────

test('S8', '外観を替えて戻っても、地図の所と選びが同じ', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await nameOf(page, 'a1').click()
  await flown(page)
  await drag(page, 50, 30)
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(1200)
  const before = await camera(page)
  await page.evaluate(() => void (window.oldMap = window.memoMap))
  await set(page, { active: false })
  await page.evaluate(() => window.memoMapTest.look('dark'))
  await page.waitForFunction(() => window.memoMap !== null && window.memoMap !== window.oldMap)
  await mapReady(page)
  await set(page, { active: true })
  await page.waitForTimeout(500)
  await sameCamera(page, before, '外観を替えた後')
  assert.deepEqual([await selectedPin(page), await markedRow(page)], ['a1', 'a1'])
  assert.equal(await pinName(page).innerText(), 'みほん食堂')
  assert.match(await css(pinName(page), 'text-shadow'), /rgb\(24, 38, 52\)/)
  assert.equal(await css(page.locator('main.memo'), 'background-color'), 'rgb(0, 0, 0)')
  await nameOf(page, 'a8').click()
  await flown(page)
  await atShop(page, 'a8')
  await page.evaluate(() => window.memoMapTest.look('system'))
  assert.deepEqual(errors, [])
  await close()
})

// ── S9 外から替わる物と、隠れている間 ─────────────────────────────────────────

test('S9', '店の画面から戻る・店の替わり', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  await dirty(page)
  const [before, scrolled] = [await camera(page), await tops(page)]
  const kept = async (label, id) => {
    await flown(page)
    await sameCamera(page, before, label)
    assert.deepEqual(await tops(page), scrolled, label)
    assert.deepEqual([await selectedPin(page), await markedRow(page)], [id, id], label)
  }
  await set(page, { active: false })
  await set(page, { active: true })
  await kept('戻る', 'a8')
  await set(page, { edit: { a8: { shopName: '替えた名前', listIds: ['l1', 'l3'] } } })
  await kept('店名とリスト', 'a8')
  assert.equal(await pinName(page).innerText(), '替えた名前')
  for (const [label, edit] of [['もういい', { status: 'no_thanks' }], ['消す', null]]) {
    await set(page, { edit: { a8: { status: 'visit_again' } } })
    await nameOf(page, 'a8').click()
    await flown(page)
    await page.waitForTimeout(100)
    const at = await camera(page)
    await set(page, { active: false })
    await set(page, { edit: { a8: edit } })
    await set(page, { active: true })
    await flown(page)
    await sameCamera(page, at, label)
    assert.deepEqual([await selectedPin(page), await markedRow(page)], [null, null], label)
  }
  await set(page, { genres: ['イタリアン'] })
  await flown(page)
  await nameOf(page, 'a3').click()
  await flown(page)
  const at = await camera(page)
  await set(page, { edit: { a3: { genre: '洋食' } } })
  await flown(page)
  await sameCamera(page, at, '絞りから外れる')
  assert.equal(await selectedPin(page), null)
  assert.deepEqual(await allCalls(page).then((names) => names.filter((name) => name !== 'open')), [])
  assert.deepEqual(errors, [])
  await close()
})
test('S9', 'リストの足し・消し・今のタブの消し', async (browser) => {
  const { page, close } = await openPage(browser)
  await dirty(page)
  const [before, scrolled] = [await camera(page), await tops(page)]
  const { lists } = await stateOf(page)
  await set(page, { lists: [...lists, { id: 'l9', name: '足した', icon: null, color: '#5CA8EE', created_at: '2026-09-01T00:00:00Z' }] })
  await page.waitForTimeout(300)
  assert.deepEqual(await tops(page), [...scrolled, 0])
  await sameCamera(page, before, '足す')
  await set(page, { lists })
  await page.waitForTimeout(300)
  assert.deepEqual(await tops(page), scrolled)
  assert.equal(await selectedPin(page), 'a8')
  await sameCamera(page, before, '消す')

  await tab(page, '夜').click()
  await settle(page, 1)
  await nameOf(page, 'a8').click()
  await flown(page)
  const seen = await track(page, () => set(page, { listId: null, lists: lists.filter(({ id }) => id !== 'l1') }))
  assert.equal(await between(page, seen), 0, '動きが付いた')
  await refiltered(page, '今のタブの消し')
  assert.equal(await page.locator(CURRENT).getAttribute('data-page'), 'all')
  await close()
})
test('S9', '一覧から移る(openedAt)と、一覧へ移る(front)', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { genres: ['イタリアン', '和食蕎麦', 'お茶', '韓国料理'] })
  await dirty(page)
  await chip(page).click()
  await set(page, { active: false, front: false })
  assert.equal(await picker(page).count(), 0, '一覧へ移っても開いたまま')
  const seen = await track(page, () => set(page, { active: true, front: true, openedAt: 1 }))
  assert.equal(await between(page, seen), 0, '動きが付いた')
  await refiltered(page, '開く')
  // 書くのをやめて戻る(openedAt は替わらない)。
  await dirty(page)
  const [before, scrolled] = [await camera(page), await tops(page)]
  await set(page, { active: false, front: false })
  await set(page, { active: true, front: true })
  await flown(page)
  await sameCamera(page, before, 'やめる')
  assert.deepEqual(await tops(page), scrolled)
  assert.equal(await selectedPin(page), 'a8')
  await close()
})
test('S9', '書いて保存した店', async (browser) => {
  const { page, errors, close } = await openPage(browser)
  const write = async (id, given, patch = {}) => {
    await set(page, { active: false, front: false, freshId: null })
    await set(page, { active: true, front: true, freshId: id })
    if (given !== null) await set(page, { add: [{ id, ...given }], ...patch })
    await page.waitForTimeout(900)
  }
  await write('w1', { position: north(9000) })
  assert.deepEqual([await selectedPin(page), await markedRow(page)], ['w1', 'w1'])
  await atShop(page, 'w1')
  const list = await box(page.locator('.mm-list'))
  const seenRow = await box(rowIn(page, 'w1'))
  assert.ok(seenRow.y >= list.y && seenRow.y < 852 - 100, `行が見えない ${seenRow.y}`)

  // リスト・ジャンル・徒歩圏内だけで隠れる店は、隠している絞りだけを外す。
  await tab(page, '夜').click()
  await settle(page, 1)
  await set(page, { genres: ['和食蕎麦'] })
  await walk(page).click()
  await flown(page)
  await clearCalls(page)
  await write('w2', { position: north(8000), listIds: ['l1'], genre: '洋食' })
  assert.deepEqual(await calls(page, 'genres'), [[]])
  assert.deepEqual(await calls(page, 'list'), [])
  await walkIs(page, false, '隠れる店')
  assert.deepEqual([await selectedPin(page), await markedRow(page)], ['w2', 'w2'])
  await atShop(page, 'w2')
  await clearCalls(page)
  await write('w3', { position: north(200), listIds: [] })
  assert.deepEqual(await calls(page, 'list'), [null])
  assert.deepEqual([await selectedPin(page), await markedRow(page)], ['w3', 'w3'])

  // 場所の無い店: 絞りが無ければ、行へ送るだけ。
  const before = await camera(page)
  await write('w4', {})
  await sameCamera(page, before, '場所の無い店')
  assert.equal(await selectedPin(page), 'w3')
  const row = await box(rowIn(page, 'w4'))
  assert.ok(row.y >= list.y && row.y < 852 - 100, `場所の無い店の行が見えない ${row.y}`)
  await set(page, { genres: ['お茶'] })
  await flown(page)
  await write('w5', {})
  assert.equal(await selectedPin(page), null)
  await atRange(page, '絞りを外した場所の無い店')

  // 行が来ない・待つ間に行を押す。
  await write('w6', null)
  assert.equal(await selectedPin(page), null)
  await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 0), CURRENT)
  await nameOf(page, 'a8').click()
  await set(page, { add: [{ id: 'w6', position: north(5000) }] })
  await flown(page)
  assert.equal(await selectedPin(page), 'a8')
  assert.deepEqual(errors, [])
  await close()
})
test('S9', '隠れている間: 親へ知らせない・場所が届いたら、戻った時に動きなしで範囲', async (browser) => {
  const { page, close } = await openPage(browser)
  await set(page, { active: false })
  await swipeTo(page, 1)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const marker = document.querySelector('[data-pin="a1"]').closest('gmp-advanced-marker')
    marker.dispatchEvent(new Event('gmp-click'))
  })
  await page.waitForTimeout(200)
  assert.deepEqual(await allCalls(page), [])
  assert.equal(await selectedPin(page), null)
  const before = await camera(page)
  await set(page, { edit: { a6: { position: { lat: 35.55, lng: 139.6 } } } })
  await page.waitForTimeout(600)
  await sameCamera(page, before, '隠れている間に動いた')
  const seen = await track(page, () => set(page, { active: true }))
  assert.equal(await between(page, seen), 0, '動きが付いた')
  await atRange(page, '戻った後')
  assert.equal(await page.locator(CURRENT).getAttribute('data-page'), 'all')
  near(await page.evaluate(() => document.querySelector('.ml-pager').scrollLeft), 0, 1, '頁の位置')
  await close()
})
test('S9', '一覧の間は、地図の物が 1 つも写らず、押せない', async (browser) => {
  const { page, close } = await openPage(browser)
  await nameOf(page, 'a1').click()
  await flown(page)
  await pinName(page).waitFor()
  const clip = { x: 0, y: 0, width: 393, height: 852 - SB - 84 }
  assert.ok((await colorsIn(page, clip)) > 50, '地図が描けていない')
  await set(page, { front: false, active: false })
  await page.waitForTimeout(400)
  assert.equal(await colorsIn(page, clip), 1)
  assert.equal(await page.evaluate(() => document.elementFromPoint(196, 280)?.closest('.memo-view') ?? null), null)
  await close()
})

// ── S10 店名の数 ──────────────────────────────────────────────────────────────

/** 今の頁で、行「徒歩圏内だけ」と下の帯の間に見えている行。 */
const seenNow = (page) =>
  page.evaluate((selector) => {
    const top = document.querySelector('.mm-ct').getBoundingClientRect().bottom
    const bottom = document.querySelector('.memo-bar').getBoundingClientRect().top
    return [...document.querySelectorAll(`${selector} [data-row]`)]
      .filter((row) => {
        const { top: t, height: h } = row.getBoundingClientRect()
        return t + h * 0.99 > top && t + h * 0.01 < bottom
      })
      .map((row) => `g-${row.dataset.row}`)
      .toSorted()
  }, CURRENT)
test('S10', '見えてとどまった行と、選んだピンの分だけ。1 店 1 回', async (browser) => {
  const { page, asked, errors, close } = await openPage(browser, { rows: 'N', geo: 'denied' })
  await page.waitForTimeout(900)
  const first = await seenNow(page)
  assert.ok(first.length >= 4 && first.length <= 6, `見えた行 ${first.length}`)
  assert.deepEqual(asked.toSorted(), first)
  assert.equal(await inPage(page, '[data-row="m0"] .memo-name').first().innerText().then((text) => text !== ''), true)
  // 通り過ぎた行は取らない。
  const steps = await page.evaluate(async (selector) => {
    const list = document.querySelector(selector)
    const seen = []
    for (let i = 1; i <= 20; i += 1) {
      const at = performance.now()
      list.scrollTop = i * 400
      const { top, bottom } = list.getBoundingClientRect()
      const rows = [...list.querySelectorAll('[data-row]')].filter((row) => {
        const box = row.getBoundingClientRect()
        return box.bottom > top && box.top < bottom
      })
      seen.push({ at, rows: rows.map((row) => `g-${row.dataset.row}`) })
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    return seen
  }, CURRENT)
  await page.waitForTimeout(700)
  const second = await seenNow(page)
  // 描くのが詰まって、本当に 150 ms より長く画面に出ていた行は、通り過ぎた行に数えない。
  const stayed = steps.flatMap(({ at, rows }, i) => (i + 2 < steps.length && steps[i + 2].at - at >= 150 ? rows : []))
  const wanted = new Set([...first, ...second])
  assert.deepEqual([...wanted].filter((id) => !asked.includes(id)), [])
  assert.deepEqual(asked.filter((id) => !wanted.has(id) && !stayed.includes(id)), [])
  assert.ok(new Set(steps.flatMap(({ rows }) => rows)).size > asked.length + 30, '通り過ぎた行が少なく、見分けられない')
  // 選んだピン。
  const target = await page.evaluate((known) => {
    const frame = document.querySelector('.mm-map').getBoundingClientRect()
    for (const pin of document.querySelectorAll('[data-pin]')) {
      const { left, top } = pin.getBoundingClientRect()
      const at = document.elementFromPoint(left + 12, top + 11)
      if (left > frame.left && at !== null && pin.contains(at) && !known.includes(`g-${pin.dataset.pin}`)) return pin.dataset.pin
    }
    return null
  }, asked)
  assert.ok(target !== null)
  await pressPin(page, target)
  await pinName(page).waitFor()
  assert.equal(await pinName(page).innerText(), `店 g-${target}`)
  await page.waitForTimeout(1200)
  assert.equal(new Set(asked).size, asked.length, '同じ店を 2 回取った')
  assert.deepEqual(errors, [])
  await close()
})
test('S10', '選ぶ一覧が開いている間と、隠れている間は取らない。隠れた行も数えない', async (browser) => {
  const { page, asked, close } = await openPage(browser, { rows: 'N', off: true })
  await page.waitForTimeout(600)
  assert.deepEqual(asked, [])
  await set(page, { genres: ['和食'], active: true })
  await page.waitForFunction(() => window.geo.waiting.length > 0)
  await answer(page, 'denied')
  await page.waitForTimeout(900)
  const shown = asked.length
  assert.ok(shown > 0)
  // 開いたまま足すと、新しい行が一覧の下に出る。
  await chip(page).click()
  await picker(page).getByRole('button', { name: '酒場', exact: true }).click()
  await page.waitForTimeout(900)
  assert.ok((await seenNow(page)).some((id) => !asked.includes(id)), '新しい行が出ていない')
  assert.equal(asked.length, shown, '選ぶ一覧が開いている間に取った')
  await set(page, { active: false, front: false })
  await set(page, { genres: ['中華'] })
  // 1 行目を行「徒歩圏内だけ」の下へ、ちょうど隠す(見える所より上に、行の下の端が来る)。
  await page.evaluate((selector) => void (document.querySelector(selector).scrollTop = 73 - 13), CURRENT)
  await page.waitForTimeout(900)
  assert.equal(asked.length, shown, '隠れている間に取った')
  const known = [...asked]
  await set(page, { active: true, front: true })
  await page.waitForTimeout(900)
  assert.equal(await page.evaluate((selector) => document.querySelector(selector).scrollTop, CURRENT), 60)
  const [hidden] = await ids(page)
  const seen = await seenNow(page)
  assert.ok(seen.length > 0 && !seen.includes(`g-${hidden}`) && !known.includes(`g-${hidden}`))
  assert.deepEqual(asked.toSorted(), [...new Set([...known, ...seen])].toSorted())
  await close()
})
test('S10', '取れない時は、行に今の文が出て、ピンの横は出ない', async (browser) => {
  const { page, close } = await openPage(browser, { placesFail: true, geo: 'denied' })
  await set(page, { add: [{ id: 'f1', shopName: null, position: north(300) }] })
  await page.waitForTimeout(900)
  assert.equal(await nameOf(page, 'f1').innerText(), '店舗の情報を読み込めませんでした。')
  await nameOf(page, 'f1').click()
  await flown(page)
  assert.equal(await selectedPin(page), 'f1')
  assert.equal(await pinName(page).count(), 0)
  await close()
})

// ── 画像と、重さ(合否に入れない) ───────────────────────────────────────────────

async function shoot(browser, engine) {
  mkdirSync(args.shots, { recursive: true })
  const shot = async (page, name) => {
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${args.shots}/${engine}-${name}.png` })
  }
  for (const scheme of ['light', 'dark']) {
    const { page, close } = await openPage(browser, { scheme })
    await shot(page, `393-${scheme}-1-all`)
    await nameOf(page, 'a1').click()
    await shot(page, `393-${scheme}-2-selected`)
    await walk(page).click()
    await shot(page, `393-${scheme}-3-walk`)
    await walk(page).click()
    await set(page, { genres: ['イタリアン', '和食蕎麦'] })
    await chip(page).click()
    await shot(page, `393-${scheme}-4-picker`)
    await close()
    const denied = await openPage(browser, { scheme, geo: 'denied' })
    await shot(denied.page, `393-${scheme}-5-banner`)
    await denied.close()
  }
  const empty = await openPage(browser)
  await set(empty.page, { genres: ['ラーメン'] })
  await shot(empty.page, '393-light-6-none')
  await empty.page.context().setOffline(true)
  await empty.page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await shot(empty.page, '393-light-8-offline')
  await empty.close()
  const failed = await openPage(browser, { script: 'fail' })
  await shot(failed.page, '393-light-7-failed')
  await failed.close()
  for (const [width, height] of SIZES.slice(1)) {
    const { page, close } = await openPage(browser, { width, height })
    await shot(page, `${width}-light-1-all`)
    await close()
  }
}
async function measure(browser, engine) {
  for (const rows of ['M', 'L']) {
    const { page, close } = await openPage(browser, { rows })
    await page.waitForTimeout(1500)
    /** `run` の後の 900 ms の、こまの間隔(中央と一番長い物)。 */
    const frames = async (run) => {
      await run()
      return page.evaluate(async () => {
        const gaps = []
        let before = performance.now()
        const end = before + 900
        while (before < end) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          const now = performance.now()
          gaps.push(now - before)
          before = now
        }
        gaps.sort((a, b) => a - b)
        return `中央 ${Math.round(gaps[Math.floor(gaps.length / 2)])} ms・一番長い ${Math.round(gaps.at(-1))} ms`
      })
    }
    const count = rows === 'M' ? 300 : 1000
    const [first] = await ids(page)
    console.log(`測り ${engine} ${count} 店(開発の server): 行を押した時の地図 ${await frames(() => nameOf(page, first).click())}`)
    console.log(`測り ${engine} ${count} 店(開発の server): 払い ${await frames(() => swipeTo(page, 1))}`)
    await close()
  }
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
      console.log(`FAIL ${engine} ${group} ${name}\n     ${String(error.stack ?? error).split('\n').slice(0, 24).join('\n     ')}`)
      for (const line of lastErrors) console.log(`     頁の誤り: ${line.slice(0, 600)}`)
      for (const context of browser.contexts()) await context.close()
    }
  }
  if (args.shots !== undefined) await shoot(browser, engine)
  if (args.measure) await measure(browser, engine)
  await browser.close()
}
console.log(failed === 0 ? '全部通った' : `${failed} 件が落ちた`)
process.exit(failed === 0 ? 0 : 1)
