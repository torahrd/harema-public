// 効力発生の日時の切り替え(lists-policy PR-B・policy-v2): 利用規約とプライバシーポリシーの本文と更新情報の文を、サーバの時刻で選ぶ。
//   (1) legal-switch.ts: 効力発生の日時の 1 ミリ秒前は効力発生の前の本文(posting)・その瞬間は効力発生の後の本文(規約・ポリシー・日本語・英語)。
//       規約 3・ポリシー 6 の改定(適用の日時 2026-12-18 00:00 JST)と、ポリシー 7 の改定(規約は改定しない・適用の日時 2026-12-22 00:00 JST)も、2026.12.15 の改定(規約 2・ポリシー 5)と同じく事前の掲示をしないので、posting も後の本文と同じ新しい文(冒頭に改定のお知らせ)を出す。
//       規約とポリシーは適用の日時が違う(規約は 12-18 のまま・ポリシーは 12-22 0:00 JST)ので、文書ごとに見る
//   (2) news.ts: after の仕組み(今は持つ件が無いので作り物の件で見る)と、改定の件(from・notice)・機能の件(from なし)
//   (3) 日時の写し(LEGAL_REVISIONS の最新の行・news.ts の from・DB の行)が同じ瞬間
//   (4) 規約・ポリシーの 4 つの頁と /news と LP が、要求ごとに描く(requestTime() = await connection() の後の Date.now())・時刻を渡す・ISR(revalidate)を持たない
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { LEGAL_REVISIONS } from '@harema/shared/constants'
import { privacy, privacyEn, privacyPosting, privacyPostingEn, terms, termsEn, termsPosting, termsPostingEn } from '../../app/_public/legal.ts'
import { effectiveAt, isEffective, legalDocument } from '../../app/_public/legal-switch.ts'
import { NEWS, newsPhrases, newsText, noticeNewsItem } from '../../app/_public/news.ts'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
// 規約 3(と、ポリシー 6)の適用の日時 2026-12-18 00:00 JST の 1 秒前(12-17 23:59:59)と、その瞬間(12-18 00:00:00)
const AT = Date.parse('2026-12-17T15:00:00Z')
const JST_00_00_00 = Date.parse('2026-12-18T00:00:00+09:00')
const JST_23_59_59 = JST_00_00_00 - 1000
const DAY = 24 * 3600 * 1000
// ポリシー 7 の適用の日時 2026-12-22 00:00 JST(= 2026-12-21T15:00:00Z)
const AT_V7 = Date.parse('2026-12-21T15:00:00Z')
// 2026.12.15 の改定(規約 2・ポリシー 5)の適用の日時(2026-12-15 13:00 JST)
const AT_V5 = Date.parse('2026-12-15T04:00:00Z')

// 文書ごとの本文(日本語・英語)。この改定は事前の掲示をしないので、posting も after と同じ新しい文(最終改定日は、規約が 2026.12.18・ポリシーが 2026.12.22)。
// at は文書ごとの適用の日時。word は、その改定で足した語(条の中に出る)。
const BODIES = {
  terms: { at: AT, revisedOn: '2026.12.18', after: { ja: terms, en: termsEn }, posting: { ja: termsPosting, en: termsPostingEn }, word: { ja: '一時リスト', en: 'temporary list', article: 6 } },
  privacy: { at: AT_V7, revisedOn: '2026.12.22', after: { ja: privacy, en: privacyEn }, posting: { ja: privacyPosting, en: privacyPostingEn }, word: { ja: '地図の表示の設定', en: 'Map display settings', article: 1 } },
}

describe('T-B1 規約とポリシーの本文は、効力発生の日時の瞬間に切り替わる', () => {
  it('効力発生の日時は、規約が 2026-12-18 午前 0 時(日本標準時・規約 3)・ポリシーが 2026-12-22 午前 0 時(日本標準時・ポリシー 7)で、それぞれ最新の改定の行の値として等しい', () => {
    assert.equal(Date.parse(effectiveAt('terms')), AT)
    assert.equal(Date.parse(effectiveAt('privacy')), AT_V7)
    assert.notEqual(effectiveAt('terms'), effectiveAt('privacy'), '規約は改定しないので、規約とポリシーの適用の日時は違う')
    assert.equal(JST_00_00_00, AT)
    assert.equal(JST_23_59_59, AT - 1000)
    assert.equal(Date.parse('2026-12-22T00:00:00+09:00'), AT_V7)
    for (const [name, version] of [['terms', 3], ['privacy', 7]]) {
      const latest = LEGAL_REVISIONS[name][LEGAL_REVISIONS[name].length - 1]
      assert.equal(latest.version, version, name)
      assert.equal(latest.effectiveAt, effectiveAt(name))
      assert.equal(latest.notice, true)
      assert.equal(latest.revisedOn, BODIES[name].revisedOn)
    }
    // ポリシー 6(1 つ前の行)は規約 3 と同じ瞬間
    assert.equal(Date.parse(LEGAL_REVISIONS.privacy.find((r) => r.version === 6).effectiveAt), AT)
  })

  for (const name of ['terms', 'privacy']) {
    const b = BODIES[name]
    it(`${name}: 効力発生の日時の 1 秒前・1 ミリ秒前・3 日前は効力発生の前の本文(日本語・英語)`, () => {
      for (const now of [b.at - 1000, b.at - 1, b.at - 3 * DAY]) {
        assert.equal(isEffective(name, now), false)
        assert.equal(legalDocument(name, 'ja', now), b.posting.ja)
        assert.equal(legalDocument(name, 'en', now), b.posting.en)
      }
    })

    it(`${name}: 効力発生の日時(その瞬間)と 1 ミリ秒後・30 日後は、効力発生の後の本文(日本語・英語)`, () => {
      for (const now of [b.at, b.at + 1, b.at + 30 * DAY]) {
        assert.equal(isEffective(name, now), true)
        assert.equal(legalDocument(name, 'ja', now), b.after.ja)
        assert.equal(legalDocument(name, 'en', now), b.after.en)
      }
    })

    it(`${name}: 効力発生の前の本文(posting)も、後の本文と同じ文で、最終改定日 ${b.revisedOn}・冒頭に改定のお知らせ`, () => {
      for (const locale of ['ja', 'en']) {
        assert.equal(b.posting[locale].revisedOn, b.revisedOn)
        assert.equal(b.after[locale].revisedOn, b.revisedOn)
        assert.deepEqual(b.posting[locale], b.after[locale], `${name} ${locale}: posting が after と同じ文でない`)
      }
      const joined = (doc) => JSON.stringify(doc.preamble)
      const day = b.revisedOn.replaceAll('.', '\\.')
      for (const doc of [b.posting.ja, b.after.ja]) assert.match(joined(doc), new RegExp(`改定のお知らせ\\(${day}\\)`))
      for (const doc of [b.posting.en, b.after.en]) assert.match(joined(doc), new RegExp(`Notice of revision \\(${day}\\)`))
    })

    it(`${name}: 3 日以上前に掲示する定めと、氏名を入れないよう求める文は、どの本文の条にも無い(前文の改定のお知らせは、その定めを削ると書く)`, () => {
      for (const doc of [b.posting.ja, b.after.ja, b.posting.en, b.after.en]) {
        const all = JSON.stringify(doc.articles)
        assert.doesNotMatch(all, /3 日以上/)
        assert.doesNotMatch(all, /at least 3 days/)
        assert.doesNotMatch(all, /氏名など特定の個人を識別できる名前/)
        assert.doesNotMatch(all, /real name/)
      }
    })

    it(`${name}: 効力発生の前の本文も後の本文も、第 ${b.word.article} 条の中に新しい語(${b.word.ja})を持つ(お知らせの文にも同じ語が出るので、前文でなく条の中で比べる)`, () => {
      const article = (doc) => JSON.stringify(doc.articles.find((a) => a.no === b.word.article))
      for (const doc of [b.after.ja, b.posting.ja]) assert.match(article(doc), new RegExp(b.word.ja))
      for (const doc of [b.after.en, b.posting.en]) assert.match(article(doc), new RegExp(b.word.en))
      assert.match(JSON.stringify(b.posting.ja.preamble), new RegExp(b.word.ja))
    })
  }

  it('第 1 条(4)の一時リストは、効力発生の前のポリシーも後のポリシーも持つ(第 1 条の項目として)', () => {
    const items = (doc) => JSON.stringify(doc.articles.find((a) => a.no === 1))
    for (const doc of [privacy, privacyPosting]) assert.match(items(doc), /一時リストに入れた店/)
    for (const doc of [privacyEn, privacyPostingEn]) assert.match(items(doc), /Places in temporary lists/)
  })

  it('規約第 6 条 5 項(一時リスト)は、効力発生の前の規約も後の規約も持つ', () => {
    const paragraphs = (doc) => doc.articles.find((a) => a.no === 6).paragraphs.map((p) => p.no)
    for (const doc of [terms, termsEn, termsPosting, termsPostingEn]) assert.deepEqual(paragraphs(doc), [1, 2, 3, 4, 5])
  })
})

describe('T-B2 更新情報の文は、適用の日時の瞬間に切り替える仕組み(after)を、今は持つ件が無い', () => {
  // 2026.12.15 の改定の件は after を持たない(適用の後の文と同じ文を最初から出す)。仕組みは残してあるので、作り物の件で見る。
  const sample = {
    date: '2026.12.15', targets: ['Web'], title: '題', texts: ['元の文。', '同じ文。'],
    en: { title: 'Title', texts: ['Original.', 'Same.'] },
    after: { at: new Date(AT).toISOString(), texts: ['後の文。', '同じ文。'], en: { texts: ['After.', 'Same.'] } },
  }
  it('今の NEWS に after を持つ件は無い', () => {
    assert.equal(NEWS.filter((n) => n.after).length, 0)
  })

  it('改定の件(notice 2026.12.15)は、日付 2026.12.15・題「プライバシーポリシーなどの改定」・札は Web・Android・iPhone・from は適用の日時と同じ瞬間', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 5 })
    assert.ok(item)
    assert.equal(item.date, '2026.12.15')
    assert.equal(item.title, 'プライバシーポリシーなどの改定')
    assert.deepEqual([...item.targets], ['Web', 'Android', 'iPhone'])
    assert.equal(Date.parse(item.from), AT_V5)
    assert.equal(Date.parse(item.from), Date.parse(LEGAL_REVISIONS.terms.find((r) => r.version === 2).effectiveAt))
    assert.equal(Date.parse(item.from), Date.parse(LEGAL_REVISIONS.privacy.find((r) => r.version === 5).effectiveAt))
    assert.equal(item.texts.length, 4)
    assert.equal(item.en.texts.length, 4)
  })

  it('改定の件(notice 規約 3・ポリシー 6)は、日付が適用の日の暦日・題「プライバシーポリシーなどの改定」・札は Web・Android・iPhone・from は適用の日時と同じ瞬間・文に日付を書かない', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 6 })
    assert.ok(item)
    assert.equal(noticeNewsItem({ doc: 'terms', version: 3 }), item, '同じ件が規約 3 でも引ける')
    assert.equal(item.date, LEGAL_REVISIONS.privacy.find((r) => r.version === 6).revisedOn)
    assert.equal(item.title, 'プライバシーポリシーなどの改定')
    assert.deepEqual([...item.targets], ['Web', 'Android', 'iPhone'])
    assert.equal(Date.parse(item.from), AT)
    assert.equal(Date.parse(item.from), Date.parse(effectiveAt('terms')))
    // ポリシーの今の適用の日時はポリシー 7(2026-12-22 00:00 JST)。ポリシー 6 の行は規約 3 と同じ瞬間
    assert.equal(Date.parse(item.from), Date.parse(LEGAL_REVISIONS.privacy.find((r) => r.version === 6).effectiveAt))
    assert.equal(item.after, undefined)
    assert.equal(item.texts.length, 4)
    assert.equal(item.en.texts.length, 4)
    // iPhone を組む時に適用の日が決まっていないので、題と文に日付(数字)を書かない
    for (const t of [item.title, ...item.texts, item.en.title, ...item.en.texts]) assert.doesNotMatch(t, /\d/, t)
    assert.match(newsPhrases(item.texts[0]).join(''), /^利用規約とプライバシーポリシーを改定しました。$/)
    // 4 文目は、ポリシーの頁の冒頭のお知らせを次の改定(ポリシー 7)で外したので、「本文に反映しています」に畳んだ(2026.12.15 の件と同じ形)
    assert.match(newsPhrases(item.texts[3]).join(''), /^改定後の内容は利用規約とプライバシーポリシーの本文に反映しています。$/)
    assert.equal(item.en.texts[3], 'The revised content is reflected in the body of the Terms of Use and the Privacy Policy.')
    for (const text of item.en.texts) {
      assert.ok(!text.includes('/'))
      assert.ok(text.endsWith('.'))
    }
  })

  it('改定の件(notice ポリシー 7)は、日付が適用の日の暦日・題「プライバシーポリシーの改定」・札は Web・Android・iPhone・from はポリシーの適用の日時と同じ瞬間・文に日付を書かない・規約の行は持たない', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 7 })
    assert.ok(item)
    assert.equal(noticeNewsItem({ doc: 'terms', version: 3 })?.title, 'プライバシーポリシーなどの改定', '規約 3 の件はポリシー 7 の件と別')
    assert.notEqual(noticeNewsItem({ doc: 'terms', version: 3 }), item)
    assert.equal(item.date, LEGAL_REVISIONS.privacy.find((r) => r.version === 7).revisedOn)
    assert.equal(item.date, '2026.12.22')
    assert.equal(item.title, 'プライバシーポリシーの改定')
    assert.deepEqual([...item.targets], ['Web', 'Android', 'iPhone'])
    assert.deepEqual([...item.notice], [{ doc: 'privacy', version: 7 }])
    assert.equal(Date.parse(item.from), AT_V7)
    assert.equal(Date.parse(item.from), Date.parse(effectiveAt('privacy')))
    assert.equal(item.after, undefined)
    assert.equal(item.texts.length, 4)
    assert.equal(item.en.texts.length, 4)
    for (const t of [item.title, ...item.texts, item.en.title, ...item.en.texts]) assert.doesNotMatch(t, /\d/, t)
    assert.match(newsPhrases(item.texts[0]).join(''), /^プライバシーポリシーを改定しました。$/)
    assert.match(newsPhrases(item.texts[3]).join(''), /ページの冒頭に掲載しています。$/)
    for (const text of item.en.texts) {
      assert.ok(!text.includes('/'))
      assert.ok(text.endsWith('.'))
    }
  })

  it('改定の件の文は、時刻によらず同じ(本文に反映)で、「改定しました」の形', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 5 })
    for (const now of [0, AT_V5 - 1, AT_V5, AT_V5 + 1e12]) {
      assert.deepEqual(newsText(item, 'ja', now).texts, item.texts)
      assert.deepEqual(newsText(item, 'en', now).texts, item.en.texts)
    }
    assert.match(newsPhrases(item.texts[0]).join(''), /^2026\.12\.15 に利用規約とプライバシーポリシーを改定しました。$/)
    assert.match(newsPhrases(item.texts[3]).join(''), /^改定後の内容は利用規約とプライバシーポリシーの本文に反映しています。$/)
    assert.equal(item.en.texts[3], 'The revised content is reflected in the body of the Terms of Use and the Privacy Policy.')
  })

  it('after の仕組み: at の 1 ミリ秒前までは元の文・その瞬間からは after の文', () => {
    for (const now of [JST_23_59_59, AT - 1]) {
      assert.deepEqual(newsText(sample, 'ja', now).texts, sample.texts)
      assert.deepEqual(newsText(sample, 'en', now).texts, sample.en.texts)
    }
    for (const now of [JST_00_00_00, AT + 1]) {
      assert.deepEqual(newsText(sample, 'ja', now).texts, sample.after.texts)
      assert.deepEqual(newsText(sample, 'en', now).texts, sample.after.en.texts)
    }
  })

  it('after を持たない件は、時刻によらず元の文', () => {
    const plain = NEWS.find((n) => !n.after)
    for (const now of [0, AT - 1, AT, AT + 1e12]) {
      assert.deepEqual(newsText(plain, 'ja', now).texts, plain.texts)
      assert.deepEqual(newsText(plain, 'en', now).texts, plain.en.texts)
    }
  })

  it('英語の文は「/」の印を持たず「.」で終わる', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 5 })
    for (const text of item.en.texts) {
      assert.ok(!text.includes('/'))
      assert.ok(text.endsWith('.'))
    }
  })
})

describe('T-B2b 改定のお知らせの枠に出す件(notice)は、改定の行(文書と番号)で引く(T-N1)', () => {
  const latest = LEGAL_REVISIONS.privacy[LEGAL_REVISIONS.privacy.length - 1]
  const latestTerms = LEGAL_REVISIONS.terms[LEGAL_REVISIONS.terms.length - 1]
  // 適用の日(日本標準時の暦日)= DB の notice_effective_on と同じ YYYY.MM.DD
  const effectiveOn = new Date(Date.parse(latest.effectiveAt) + 9 * 3600 * 1000).toISOString().slice(0, 10).replaceAll('-', '.')
  const withNotice = NEWS.filter((n) => n.notice !== undefined)
  const rowKey = (row) => `${row.doc}:${row.version}`

  it('notice の行は件ごとに重ならず、どれも LEGAL_REVISIONS の「お知らせを出す」改定の行。最新の改定の行(規約・ポリシー)は同じ 1 件が持つ', () => {
    const keys = withNotice.flatMap((n) => n.notice.map(rowKey))
    assert.equal(new Set(keys).size, keys.length, '同じ行を持つ件が 2 つある')
    for (const n of withNotice) {
      assert.ok(n.notice.length >= 1)
      for (const row of n.notice) {
        const revision = LEGAL_REVISIONS[row.doc]?.find((r) => r.version === row.version)
        assert.ok(revision, `${rowKey(row)} が LEGAL_REVISIONS に無い`)
        assert.equal(revision.notice, true, `${rowKey(row)} はお知らせを出す改定ではない`)
      }
    }
    // ポリシー 7(2026.12.22 0:00 JST)は規約を改定しないので、規約の最新の行(規約 3・2026.12.18)は 1 つ前のポリシー 6 と同じ件が持つ
    assert.equal(effectiveOn, '2026.12.22')
    assert.equal(effectiveOn, latest.revisedOn)
    assert.equal(latestTerms.revisedOn, '2026.12.18')
    assert.equal(latestTerms.effectiveAt, LEGAL_REVISIONS.privacy.find((r) => r.version === 6).effectiveAt)
    const holder = withNotice.filter((n) => n.notice.some((row) => rowKey(row) === `privacy:${latest.version}`))
    assert.equal(holder.length, 1)
    assert.deepEqual(holder[0].notice.map(rowKey), ['privacy:7'], 'ポリシー 7 の件は規約の行を持たない')
    const termsHolder = withNotice.filter((n) => n.notice.some((row) => rowKey(row) === `terms:${latestTerms.version}`))
    assert.equal(termsHolder.length, 1)
    assert.ok(termsHolder[0].notice.some((row) => rowKey(row) === 'privacy:6'), '規約 3 の件はポリシー 6 も持つ')
  })
  it('その件は after を持たず、枠にも件の文がそのまま出る(適用の日時の後)', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: latest.version })
    assert.ok(item)
    assert.equal(item.after, undefined)
    assert.deepEqual(newsText(item, 'ja', AT_V7).texts, item.texts)
  })
  it('T-N1 noticeNewsItem は doc と version で件を引き、無ければ null(枠を出さない)。規約 2・ポリシー 5 と ポリシー 4 の件も引ける', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 5 })
    assert.ok(item)
    assert.equal(noticeNewsItem({ doc: 'terms', version: 2 }), item, '同じ件が規約 2 でも引ける')
    const previous = noticeNewsItem({ doc: 'privacy', version: 4 })
    assert.ok(previous)
    assert.notEqual(previous, item)
    assert.equal(previous.date, '2026.11.25', '2026.11.29 に適用するポリシー 4 の件(掲示の日 2026.11.25)')
    // 文書だけ・番号だけでは引かない(B18)
    assert.equal(noticeNewsItem({ doc: 'privacy', version: 99 }), null)
    assert.equal(noticeNewsItem({ doc: 'terms', version: 5 }), null)
    assert.equal(noticeNewsItem({ doc: 'terms', version: 4 }), null)
    assert.equal(noticeNewsItem({ doc: 'privacy', version: 3 }), null, '件を持たない改定は null')
    // 行が無い(旧い DB・旧い応答)・日付は引かない
    assert.equal(noticeNewsItem(null), null)
    assert.equal(noticeNewsItem(undefined), null)
    assert.equal(noticeNewsItem('2026.12.15'), null)
    const shown = newsText(noticeNewsItem({ doc: 'privacy', version: 5 }), 'ja', AT)
    assert.equal(shown.title, 'プライバシーポリシーなどの改定')
    assert.match(newsPhrases(shown.texts[3]).join(''), /本文に反映しています/)
  })
  it('1 つ前の改定(ポリシー 4・2026.11.29)の件は適用の後の文だけを持つ(after を畳んだ)ので、枠にも適用の後の文が出る', () => {
    const previous = noticeNewsItem({ doc: 'privacy', version: 4 })
    assert.ok(previous)
    assert.equal(previous.after, undefined)
    for (const now of [0, AT]) assert.match(newsText(previous, 'ja', now).texts[2], /本文に反映しています/)
  })
  it('1 文目は、折ってよい位置の印「/」を除くと元の文のまま(日付と「に」の間の空白を落とさない)', () => {
    const item = noticeNewsItem({ doc: 'privacy', version: 5 })
    const plain = '2026.12.15 に利用規約とプライバシーポリシーを改定しました。'
    assert.equal(newsPhrases(item.texts[0]).join(''), plain)
    const latestItem = noticeNewsItem({ doc: 'privacy', version: latest.version })
    assert.equal(newsPhrases(latestItem.texts[0]).join(''), 'プライバシーポリシーを改定しました。')
    const previousItem = noticeNewsItem({ doc: 'privacy', version: 6 })
    assert.equal(newsPhrases(previousItem.texts[0]).join(''), '利用規約とプライバシーポリシーを改定しました。')
  })
})

describe('T-B2c 機能の件(地図・一時リスト)は同じ日・同じ対象で 1 件にまとまり、from を持たない(公開の時から出る)', () => {
  it('2026.12.15 の Web・Android の件は 1 件で、題「機能の追加・改善と不具合の修正」・文は 7 つ(5 つめは 12:48 の公開の後に直した一時リストの投票の不具合・harema#388、6 つめは英語の数の文・harema#405、7 つめは地図の検索の不具合・harema#411)・from なし', () => {
    const items = NEWS.filter((n) => n.date === '2026.12.15' && n.targets.join() === 'Web,Android')
    assert.equal(items.length, 1)
    assert.equal(items[0].title, '機能の追加・改善と不具合の修正')
    assert.equal(items[0].en.title, 'Features, improvements and fixes')
    assert.equal(items[0].texts.length, 7)
    assert.equal(items[0].en.texts.length, 7)
    assert.equal(items[0].from, undefined)
  })
  it('並びは機能の件が先・改定の件がその次', () => {
    const i = NEWS.findIndex((n) => n.title === '機能の追加・改善と不具合の修正')
    assert.equal(NEWS[i + 1].title, 'プライバシーポリシーなどの改定')
  })
  it('2026.12.22 の Web・Android の件(ピンの色とリストの色分け)は 1 件で、題「機能の追加」・文は 4 つ・from はポリシー 7 の適用の日時と同じ瞬間(機能の門が開く瞬間から出す)・先頭で、iPhone 2.4.0 の公開の件がその次、改定の件がその次', () => {
    const items = NEWS.filter((n) => n.date === '2026.12.22' && n.targets.join() === 'Web,Android')
    assert.equal(items.length, 1)
    assert.equal(NEWS[0], items[0])
    assert.equal(items[0].title, '機能の追加')
    assert.equal(items[0].en.title, 'New features')
    assert.equal(items[0].texts.length, 4)
    assert.equal(items[0].en.texts.length, 4)
    assert.equal(Date.parse(items[0].from), AT_V7)
    assert.equal(Date.parse(items[0].from), Date.parse(effectiveAt('privacy')))
    assert.equal(items[0].notice, undefined)
    // 次が iPhone 2.4.0 の公開の件(配信の前は審査中の件)(文は同じ 4 行・from なし)、その次が改定の件(所有者 2026-12-21 22:03・22:21 JST に承認した画像の印 1〜3 の並び)
    assert.equal(NEWS[1].title, 'バージョン 2.4.0 を公開')
    assert.deepEqual(NEWS[1].targets, ['iPhone'])
    assert.deepEqual(NEWS[1].texts, items[0].texts)
    assert.deepEqual(NEWS[1].en.texts, items[0].en.texts)
    assert.equal(NEWS[1].en.title, 'Version 2.4.0 released')
    assert.equal(NEWS[1].from, undefined)
    assert.equal(NEWS[1].date, items[0].date)
    assert.equal(NEWS[2].title, 'プライバシーポリシーの改定')
    // 英語の「表示の設定」の名は、アプリのメニューの行(packages/shared/i18n/en.ts の drawer.itemDisplay)と同じ
    assert.match(items[0].en.texts.join(' '), /“Display settings”/)
    assert.match(items[0].texts.join(''), /「表示の設定」/)
  })
})

describe('T-B3 規約・ポリシー・更新情報の頁と LP は、要求ごとに描き、時刻を渡す(ISR を使わない)', () => {
  const pages = [
    ['(site)/terms', 'TermsView', 'ja'],
    ['en/terms', 'TermsView', 'en'],
    ['(site)/privacy', 'PrivacyView', 'ja'],
    ['en/privacy', 'PrivacyView', 'en'],
    ['(site)/news', 'NewsView', 'ja'],
    ['en/news', 'NewsView', 'en'],
    ['(site)', 'HomeView', 'ja'],
    ['en', 'HomeView', 'en'],
  ]
  for (const [dir, view, locale] of pages) {
    it(`${dir}/page.tsx: async・requestTime()・${view} に now・revalidate なし`, () => {
      const src = read(`../../app/${dir}/page.tsx`)
      assert.match(src, /import \{ requestTime \} from '@\/app\/_public\/request-time'/)
      assert.match(src, /export default async function /)
      const got = src.indexOf('const now = await requestTime()')
      const render = src.search(new RegExp(`<${view}\\s+locale="${locale}"\\s+now=\\{now\\}\\s*/>`))
      assert.ok(got > 0 && render > got, 'requestTime() の後に描く')
      assert.doesNotMatch(src, /revalidate|force-static|generateStaticParams|Date\.now/)
    })
  }

  it('requestTime は await connection() の後に Date.now() を返す(静的に作らせない)', () => {
    const src = read('../../app/_public/request-time.ts').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.match(src, /import \{ connection \} from 'next\/server'/)
    const c = src.indexOf('await connection()')
    const n = src.indexOf('return Date.now()')
    assert.ok(c > 0 && n > c)
  })

  it('本体(document-view・home-view)は now を受け取り、newsText・legalDocument に渡す。時計は読まない', () => {
    const doc = read('../../app/_public/document-view.tsx')
    assert.match(doc, /export function TermsView\(\{ locale, now \}/)
    assert.match(doc, /legalDocument\('terms', locale, now\)/)
    assert.match(doc, /export function PrivacyView\(\{ locale, now \}/)
    assert.match(doc, /legalDocument\('privacy', locale, now\)/)
    assert.match(doc, /newsText\(item, locale, now\)/)
    const home = read('../../app/_public/home-view.tsx')
    assert.match(home, /export function HomeView\(\{ locale, now \}/)
    assert.match(home, /newsText\(item, locale, now\)/)
    assert.doesNotMatch(doc, /Date\.now\(\)|new Date\(/)
    assert.doesNotMatch(home.replace(/\/\/.*$/gm, ''), /Date\.now\(\)/)
  })
})
