/**
 * 一時リストの期限の表示と日数の計算(react・DB・Next を import しない純粋な関数。node のテストが直接読む)。
 *
 * - 日時の表示は `2027.01.08 20:00`(日本標準時の固定。サーバの描画とブラウザで同じ文字になり、画面の描き直しでずれない)。
 *   端末の時刻帯は読まない(一時リストは日本の利用者向けで、期限の起点は DB の作った時刻)。
 * - 期限は作った時刻から `days` 日(DB の `created_at + days 日`)。後から変える時も作った時刻から数える(計画 E2)。
 *   今より後になる日数だけ選べる: 作ってからの日数(小数)を `elapsed` とすると `days > elapsed`、
 *   つまり最小は `floor(elapsed) + 1`(DB の `set_shared_list_expiry` と同じ条件)。
 */
import { SHARED_LIST_DAYS_MAX, SHARED_LIST_DAYS_MIN } from '@harema/shared/constants'

const DAY_MS = 24 * 60 * 60 * 1000

const FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** ISO 8601(DB の `timestamptz`)か時刻(ミリ秒)を `2027.01.08 20:00`(日本標準時)にする。読めない値は空の文字。 */
export function formatSharedDate(value: string | number): string {
  const ms = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(ms)) return ''
  const parts = Object.fromEntries(FORMATTER.formatToParts(new Date(ms)).map((part) => [part.type, part.value]))
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`
}

/** 作った時刻(ミリ秒)から `days` 日の期限(ミリ秒)。 */
export function expiryMs(createdAtMs: number, days: number): number {
  return createdAtMs + days * DAY_MS
}

/** 作ってから `now` までに経った日数(切り捨て。作った時刻が読めない・未来なら 0)。 */
export function elapsedDays(createdAt: string, now: number): number {
  const created = Date.parse(createdAt)
  if (!Number.isFinite(created) || now <= created) return 0
  return Math.floor((now - created) / DAY_MS)
}

/** 期限の変更で選べる最小の日数(今より後になる最小の整数。作った時刻から数える)。 */
export function minExpiryDays(createdAt: string, now: number): number {
  return Math.max(SHARED_LIST_DAYS_MIN, elapsedDays(createdAt, now) + 1)
}

/** 日数の欄の文字を整数にする。数字だけ・`min`〜90 の範囲だけ通し、それ以外は null。 */
export function parseExpiryDays(text: string, min: number = SHARED_LIST_DAYS_MIN): number | null {
  if (!/^[0-9]{1,3}$/.test(text)) return null
  const days = Number(text)
  return days >= min && days <= SHARED_LIST_DAYS_MAX ? days : null
}
