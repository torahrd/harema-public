import { LEGAL_REVISIONS } from '@harema/shared/constants'
import {
  privacy, privacyEn, privacyPosting, privacyPostingEn,
  terms, termsEn, termsPosting, termsPostingEn,
  type LegalDocument,
} from './legal'

export type LegalName = 'terms' | 'privacy'

/**
 * 利用規約とプライバシーポリシーの本文を、サーバの時刻で選ぶ(効力発生の前の本文 → 効力発生の後の本文。デプロイも再起動も要らない)。
 *
 * - 効力発生の日時: `LEGAL_REVISIONS.terms`・`LEGAL_REVISIONS.privacy` の最後の行(最新の改定)の `effectiveAt`。DB の `private.legal_revisions` と同じ瞬間
 *   (DB の改定の行・shared の一覧・この切り替えが同じ日時であることは、T-9 と legal-switch.test.mjs が見る)。
 * - 効力発生の前の本文: `docs/legal/posting/terms.md`・`privacy.md`(`termsPosting`・`privacyPosting` と英語の `…En`)。2026.12.15 の改定と規約 3・ポリシー 6 の改定(保存していない店も検索や地図で選んで一時リストに入れる)は、事前の掲示をせず、機能の公開と同時に同意した利用者へ適用する(データベースへの同意の記録が、web の公開の時から新しい文への同意になる)ので、この本文は効力発生の後の本文と同じ文で、切り替えは画面を変えない。
 *   効力発生の前に別の文を出す改定(事前の掲示を伴う改定)をするときは、この本文をその時点の公開する本文に置き直す。
 * - 効力発生の後の本文: `docs/legal/terms.md`・`privacy.md`(`terms`・`privacy` と英語の `…En`)。最終改定日は最新の改定の日。
 * - 呼ぶ側は `await connection()` の後に `Date.now()` を渡す(静的に作った頁だと、作った時刻の値が固まって 0 時に切り替わらない)。
 * - 次の改定で効力の前に別の文を出すときは、その本文を posting に置き直し、最新の改定の行を足す。切り替えは最新の行の日時を見る。
 */
export function effectiveAt(name: LegalName): string {
  const latest = LEGAL_REVISIONS[name][LEGAL_REVISIONS[name].length - 1]
  if (!latest) throw new Error(`LEGAL_REVISIONS.${name} is empty`)
  return latest.effectiveAt
}

/** 効力発生の日時の瞬間を含めて、それ以後か(`>=`)。 */
export function isEffective(name: LegalName, now: number): boolean {
  return now >= Date.parse(effectiveAt(name))
}

const BODIES: Record<LegalName, { after: { ja: LegalDocument; en: LegalDocument }; posting: { ja: LegalDocument; en: LegalDocument } }> = {
  terms: { after: { ja: terms, en: termsEn }, posting: { ja: termsPosting, en: termsPostingEn } },
  privacy: { after: { ja: privacy, en: privacyEn }, posting: { ja: privacyPosting, en: privacyPostingEn } },
}

/** `now`(`Date.now()` の値)での、言語ごとの規約・ポリシーの本文。 */
export function legalDocument(name: LegalName, locale: 'ja' | 'en', now: number): LegalDocument {
  const bodies = BODIES[name]
  return (isEffective(name, now) ? bodies.after : bodies.posting)[locale]
}
