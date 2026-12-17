// 改定のお知らせの枠の件を、日付でなく改定の行(文書と番号)で引くための読み(単位 temp-list-unsaved・T-N2)。
// DB の agreement_state() が末尾に足した notice_doc・notice_version を、parseAgreementState が notice.revision に読む。
// DB の側(列・権限)は pgTAP 18_agreement_state.sql が守る。実行: `pnpm --filter web test`。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  agreementStateRowSchema,
  noticeParagraphs,
  parseAgreementState,
} from '../../../../../../packages/shared/validations/agreement.ts'

const base = {
  agreed: false,
  notice_due: true,
  notice_effective_on: '2026.12.20',
  notice_ja: ['日本語 {date}'],
  notice_en: ['English {date}'],
  lists_open: true,
}

describe('parseAgreementState: notice_doc・notice_version を revision に読む(T-N2)', () => {
  it('両方があれば revision は { doc, version }・本文と適用の日は今のまま', () => {
    const s = parseAgreementState([{ ...base, notice_doc: 'terms', notice_version: 3 }])
    assert.deepEqual(s, {
      agreed: false,
      notice: { effectiveOn: '2026.12.20', ja: ['日本語 {date}'], en: ['English {date}'], revision: { doc: 'terms', version: 3 } },
      listsOpen: true,
    })
    assert.deepEqual(noticeParagraphs(s.notice, 'ja'), ['日本語 2026.12.20'])
  })
  it('privacy も読める', () => {
    const s = parseAgreementState([{ ...base, notice_doc: 'privacy', notice_version: 6 }])
    assert.deepEqual(s.notice.revision, { doc: 'privacy', version: 6 })
  })
  it('列が無い(旧い応答)・null・片方だけの時は revision は null で、お知らせの本文は出す', () => {
    for (const over of [{}, { notice_doc: null, notice_version: null }, { notice_doc: 'terms' }, { notice_version: 3 }, { notice_doc: 'terms', notice_version: null }]) {
      const s = parseAgreementState([{ ...base, ...over }])
      assert.equal(s.notice.revision, null, JSON.stringify(over))
      assert.deepEqual(s.notice.ja, ['日本語 {date}'], JSON.stringify(over))
      assert.equal(s.listsOpen, true, JSON.stringify(over))
    }
  })
  it('notice_due が偽なら notice は null(列は null)', () => {
    const s = parseAgreementState([
      { agreed: true, notice_due: false, notice_effective_on: null, notice_ja: null, notice_en: null, lists_open: true, notice_doc: null, notice_version: null },
    ])
    assert.deepEqual(s, { agreed: true, notice: null, listsOpen: true })
  })
  it('知らない文書名・0 以下・小数の番号は形の違いとして閉じる側(お知らせなし・リストは開かない)に倒す', () => {
    const closed = { agreed: false, notice: null, listsOpen: false }
    for (const over of [{ notice_doc: 'cookies', notice_version: 1 }, { notice_doc: 'terms', notice_version: 0 }, { notice_doc: 'terms', notice_version: 1.5 }]) {
      assert.deepEqual(parseAgreementState([{ ...base, ...over }]), closed, JSON.stringify(over))
    }
  })
  it('今の web(34278e8)と 2.2.0 と同じ z.object は、知らない鍵 notice_doc・notice_version を捨てて読める(U-16・L1)', async () => {
    const { z } = await import('zod')
    const old = z.object({
      agreed: z.boolean(),
      notice_due: z.boolean(),
      notice_effective_on: z.string().nullable(),
      notice_ja: z.array(z.string()).nullable(),
      notice_en: z.array(z.string()).nullable(),
      lists_open: z.boolean(),
    })
    const parsed = old.parse({ ...base, notice_doc: 'terms', notice_version: 3 })
    assert.equal('notice_doc' in parsed, false)
    assert.equal(agreementStateRowSchema.parse({ ...base, notice_doc: 'terms', notice_version: 3 }).notice_version, 3)
  })
})
