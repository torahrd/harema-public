/**
 * 改定のお知らせ(同意の取り直し)の中身(`ConsentNoticeContent`)を組む。地図のページ(`app/(app)/map/page.tsx`)が持っていた組みを移した物で、
 * 一時リストの入口の頁(「リスト」・保存した店の一覧)も同じ関数で組む(写しを作らない)。
 *
 * - 文(段落)は DB の `agreement_state()` の行(表示言語・`{date}` は適用の日で埋める)。画面は辞書から文を持たない。
 * - 枠の文は、その改定の LP の更新情報の 1 件を、`agreement_state()` が選んだ改定の行(`notice.revision` = `notice_doc`・`notice_version`)で引く
 *   (`noticeNewsItem`。日付で引かない)。LP と同じ切り替え(`newsText`)で選ぶ。件が無い時・行が無い時は枠を出さない(段落だけ)。
 * - 時計は読まない。`now` は呼ぶ側が `requestTime()`(サーバの時刻)から渡す(`news.ts` の `after` の切り替えに使う)。
 * - お知らせを出さない(`notice` が null)時は null。
 *
 * 置き方の約束: `@/` と `server-only` を持たない(node の検査から直接読む)。型は `import type`。
 */
import { matchLocale } from '@harema/shared/i18n'
import { noticeParagraphs, type AgreementState } from '@harema/shared/validations'
import { newsText, noticeNewsItem } from '../../app/_public/news'
import type { ConsentNoticeContent } from '../../app/map/consent-notice-dialog'

export function buildConsentNoticeContent(
  agreement: AgreementState,
  locale: string,
  now: number,
): ConsentNoticeContent | null {
  if (agreement.notice === null) return null
  const item = noticeNewsItem(agreement.notice.revision)
  return {
    paragraphs: noticeParagraphs(agreement.notice, locale),
    news: item === null ? null : newsText(item, matchLocale([locale]), now),
  }
}
