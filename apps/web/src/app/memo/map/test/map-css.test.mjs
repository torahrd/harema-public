// 地図の CSS の寸法と色が、共有の値・地図の地の色と合っているか(harema#454)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { MEMO_MAP_NAME, MEMO_MAP_PIN } from '../../../../../../../packages/shared/memo-map/index.ts'

const css = readFileSync(new URL('../memo-map.css', import.meta.url), 'utf8')
const STYLES = '../../../../../../../docs/development-system/reference/map-styles/'

/** `selector` の決まりの、`name` の値(`from` より後の、初めの物)。 */
function value(selector, name, from = 0) {
  const start = css.indexOf(`${selector} {`, from)
  assert.ok(start >= 0, `${selector} が無い`)
  const rule = css.slice(start, css.indexOf('}', start))
  const found = new RegExp(`[\\s;{]${name}:\\s*([^;]+);`).exec(rule)
  assert.ok(found !== null, `${selector} に ${name} が無い`)
  return found[1]
}

describe('地図の CSS', () => {
  it('選んだピンの大きさと時間が、共有の値と合う', () => {
    assert.equal(value('.mm-pin[data-selected] > .mm-pin-mark', 'transform'), `scale(${MEMO_MAP_PIN.scale})`)
    assert.equal(value('.mm-pin-mark', 'transition'), `transform ${MEMO_MAP_PIN.ms / 1000}s ease`)
  })

  it('店名の置き場が、ピンの先から共有の値だけ離れる', () => {
    // 箱 24 × 30 の中の、ピンの先。
    const tip = { x: 12, y: 29 }
    assert.deepEqual([value('.mm-pin', 'width'), value('.mm-pin', 'height')], ['24px', '30px'])
    assert.equal(value('.mm-pin-name', 'left'), `${tip.x + MEMO_MAP_NAME.gap}px`)
    assert.equal(value(".mm-pin-name[data-side='left']", 'right'), `${24 - tip.x + MEMO_MAP_NAME.gap}px`)
    assert.equal(value('.mm-pin-name', 'top'), `${tip.y - MEMO_MAP_NAME.rise}px`)
  })

  it('店名の縁が、地図の地の色と合う', () => {
    const land = (look) => {
      const { styles } = JSON.parse(readFileSync(new URL(`${STYLES}harema-map-${look}.json`, import.meta.url), 'utf8'))
      return styles.find(({ id }) => id === 'natural.land').geometry.fillColor.toLowerCase()
    }
    assert.equal(value('.mm-pin-name', '--mm-land'), land('light'))
    assert.equal(value('.mm-pin-name', '--mm-land', css.indexOf('prefers-color-scheme: dark')), land('dark'))
  })
})
