// T-PW: 一覧の地図のピンの札(ソースの照合)。もういいの中は --pin-plain-fill、行きたいの中は --pin-want-fill。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const src = readFileSync(new URL('../list-pin.tsx', import.meta.url), 'utf8')

describe('T-PW saved/list-pin.tsx の中の札', () => {
  it('no_thanks.fill は var(--pin-plain-fill)', () => {
    const block = src.slice(src.indexOf('no_thanks: {'), src.indexOf('}', src.indexOf('no_thanks: {')))
    assert.match(block, /fill: 'var\(--pin-plain-fill\)'/)
    assert.ok(!block.includes('--pin-want-fill'))
  })
  it('want_to_go.fill は var(--pin-want-fill)', () => {
    const block = src.slice(src.indexOf('want_to_go: {'), src.indexOf('}', src.indexOf('want_to_go: {')))
    assert.match(block, /fill: 'var\(--pin-want-fill\)'/)
  })
})

describe('T-PW 一覧の地図の番号の字は行きたいの線の札', () => {
  it('want_to_go.number は var(--pin-want-stroke)(暗い外観の値は map/test/pin-icon.test.mjs T-W6d)', () => {
    const block = src.slice(src.indexOf('want_to_go: {'), src.indexOf('}', src.indexOf('want_to_go: {')))
    assert.match(block, /number: 'var\(--pin-want-stroke\)'/)
  })
})
