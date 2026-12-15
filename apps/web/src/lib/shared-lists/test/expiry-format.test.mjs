// 一時リストの期限の表示と日数の計算(expiry-format.ts)。日本標準時の固定・作った時刻から数える・最小は経った日数 + 1。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { elapsedDays, expiryMs, formatSharedDate, minExpiryDays, parseExpiryDays } from '../expiry-format.ts'

describe('formatSharedDate', () => {
  it('UTC の時刻を日本標準時の `yyyy.MM.dd HH:mm` にする(日付をまたぐ・0 時は 00)', () => {
    assert.equal(formatSharedDate('2027-01-08T11:00:00+00:00'), '2027.01.08 20:00')
    assert.equal(formatSharedDate('2026-12-31T15:05:00Z'), '2027.01.01 00:05')
    assert.equal(formatSharedDate(Date.parse('2026-12-09T11:00:00Z')), '2026.12.09 20:00')
  })
  it('読めない値は空の文字', () => {
    assert.equal(formatSharedDate('not-a-date'), '')
  })
})

describe('期限の計算', () => {
  const created = '2026-12-09T11:00:00Z'
  const at = (day) => Date.parse(created) + day * 24 * 60 * 60 * 1000
  it('作った時刻から日数を足す', () => {
    assert.equal(expiryMs(Date.parse(created), 30), at(30))
    assert.equal(formatSharedDate(expiryMs(Date.parse(created), 30)), '2027.01.08 20:00')
  })
  it('経った日数は切り捨て・未来や読めない値は 0', () => {
    assert.equal(elapsedDays(created, at(0)), 0)
    assert.equal(elapsedDays(created, at(1) - 1), 0)
    assert.equal(elapsedDays(created, at(1)), 1)
    assert.equal(elapsedDays(created, at(80) + 5), 80)
    assert.equal(elapsedDays(created, at(-1)), 0)
    assert.equal(elapsedDays('x', at(3)), 0)
  })
  it('最小は経った日数 + 1(80 日経てば 81〜90 だけ。0 日でも 1)', () => {
    assert.equal(minExpiryDays(created, at(80) + 1), 81)
    assert.equal(minExpiryDays(created, at(1)), 2)
    assert.equal(minExpiryDays(created, at(0) + 5), 1)
  })
  it('日数の欄は数字だけで、最小〜90 の範囲だけ通す', () => {
    assert.equal(parseExpiryDays('30'), 30)
    assert.equal(parseExpiryDays('1'), 1)
    assert.equal(parseExpiryDays('90'), 90)
    for (const bad of ['', '0', '91', '1.5', '-1', 'a', '１０', '1000', ' 5']) assert.equal(parseExpiryDays(bad), null, bad)
    assert.equal(parseExpiryDays('1', 2), null)
    assert.equal(parseExpiryDays('2', 2), 2)
  })
})
