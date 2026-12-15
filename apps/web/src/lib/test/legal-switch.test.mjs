// 効力発生の日時の切り替え(lists-policy PR-B・policy-v2): 利用規約とプライバシーポリシーの本文と更新情報の文を、サーバの時刻で選ぶ。
//   (1) legal-switch.ts: 効力発生の日時の 1 ミリ秒前は効力発生の前の本文(posting)・その瞬間は効力発生の後の本文(規約・ポリシー・日本語・英語)。
//       2026.12.15 の改定(規約 2・ポリシー 5)は事前の掲示をしないので、posting も後の本文と同じ新しい文(冒頭に改定のお知らせ)を出す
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
// 2026-12-15 13:00 JST の 1 秒前(12:59:59)と、その瞬間(13:00:00)
const AT = Date.parse('2026-12-15T04:00:00Z')
const JST_13_00_00 = Date.parse('2026-12-15T13:00:00+09:00')
const JST_12_59_59 = JST_13_00_00 - 1000
const DAY = 24 * 3600 * 1000

// 文書ごとの本文(日本語・英語)。この改定は事前の掲示をしないので、posting も after と同じ新しい文(最終改定日 2026.12.15)。
const BODIES = {
  terms: { after: { ja: terms, en: termsEn }, posting: { ja: termsPosting, en: termsPostingEn }, word: { ja: '一時リスト', en: 'temporary list', article: 6 } },
  privacy: { after: { ja: privacy, en: privacyEn }, posting: { ja: privacyPosting, en: privacyPostingEn }, word: { ja: '一時リスト', en: 'temporary list', article: 8 } },
}

describe('T-B1 規約とポリシーの本文は、効力発生の日時の瞬間に切り替わる', () => {
  it('効力発生の日時は 2026-12-15 午後 1 時(日本標準時)で、規約 2・ポリシー 5(最新の改定の行)の値として等しい', () => {
    assert.equal(Date.parse(effectiveAt('terms')), AT)
    assert.equal(Date.parse(effectiveAt('privacy')), AT)
    assert.equal(effectiveAt('terms'), effectiveAt('privacy'))
    assert.equal(JST_13_00_00, AT)
    assert.equal(JST_12_59_59, AT - 1000)
    for (const [name, version] of [['terms', 2], ['privacy', 5]]) {
      const latest = LEGAL_REVISIONS[name][LEGAL_REVISIONS[name].length - 1]
      assert.equal(latest.version, version, name)
      assert.equal(latest.effectiveAt, effectiveAt(name))
      assert.equal(latest.notice, true)
    }
  })

  for (const name of ['terms', 'privacy']) {
    const b = BODIES[name]
    it(`${name}: 12:59:59・1 ミリ秒前・3 日前は効力発生の前の本文(日本語・英語)`, () => {
      for (const now of [JST_12_59_59, AT - 1, AT - 3 * DAY]) {
        assert.equal(isEffective(name, now), false)
        assert.equal(legalDocument(name, 'ja', now), b.posting.ja)
        assert.equal(legalDocument(name, 'en', now), b.posting.en)
      }
    })

    it(`${name}: 13:00:00(その瞬間)と 1 ミリ秒後・30 日後は、効力発生の後の本文(日本語・英語)`, () => {
      for (const now of [JST_13_00_00, AT + 1, AT + 30 * DAY]) {
        assert.equal(isEffective(name, now), true)
        assert.equal(legalDocument(name, 'ja', now), b.after.ja)
        assert.equal(legalDocument(name, 'en', now), b.after.en)
      }
    })

    it(`${name}: 効力発生の前の本文(posting)も、後の本文と同じ文で、最終改定日 2026.12.15・冒頭に改定のお知らせ`, () => {
      for (const locale of ['ja', 'en']) {
        assert.equal(b.posting[locale].revisedOn, '2026.12.15')
        assert.equal(b.after[locale].revisedOn, '2026.12.15')
        assert.deepEqual(b.posting[locale], b.after[locale], `${name} ${locale}: posting が after と同じ文でない`)
      }
      const joined = (doc) => JSON.stringify(doc.preamble)
      for (const doc of [b.posting.ja, b.after.ja]) assert.match(joined(doc), /改定のお知らせ\(2026\.12\.15\)/)
      for (const doc of [b.posting.en, b.after.en]) assert.match(joined(doc), /Notice of revision \(2026\.12\.15\)/)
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
    after: { at: '2026-12-15T04:00:00Z', texts: ['後の文。', '同じ文。'], en: { texts: ['After.', 'Same.'] } },
  }
  it('今の NEWS に after を持つ件は無い', () => {
    assert.equal(NEWS.filter((n) => n.after).length, 0)
  })

  it('改定の件(notice 2026.12.15)は、日付 2026.12.15・題「プライバシーポリシーなどの改定」・札は Web・Android・iPhone・from は適用の日時と同じ瞬間', () => {
    const item = NEWS.find((n) => n.notice === '2026.12.15')
    assert.ok(item)
    assert.equal(item.date, '2026.12.15')
    assert.equal(item.title, 'プライバシーポリシーなどの改定')
    assert.deepEqual([...item.targets], ['Web', 'Android', 'iPhone'])
    assert.equal(Date.parse(item.from), AT)
    assert.equal(Date.parse(item.from), Date.parse(effectiveAt('terms')))
    assert.equal(Date.parse(item.from), Date.parse(effectiveAt('privacy')))
    assert.equal(item.texts.length, 4)
    assert.equal(item.en.texts.length, 4)
  })

  it('改定の件の文は、時刻によらず同じ(冒頭に掲載)で、「改定しました」の形', () => {
    const item = NEWS.find((n) => n.notice === '2026.12.15')
    for (const now of [0, JST_12_59_59, AT - 1, AT, AT + 1e12]) {
      assert.deepEqual(newsText(item, 'ja', now).texts, item.texts)
      assert.deepEqual(newsText(item, 'en', now).texts, item.en.texts)
    }
    assert.match(newsPhrases(item.texts[0]).join(''), /^2026\.12\.15 に利用規約とプライバシーポリシーを改定しました。$/)
    assert.match(newsPhrases(item.texts[3]).join(''), /各ページの冒頭に掲載しています。$/)
  })

  it('after の仕組み: at の 1 ミリ秒前までは元の文・その瞬間からは after の文', () => {
    for (const now of [JST_12_59_59, AT - 1]) {
      assert.deepEqual(newsText(sample, 'ja', now).texts, sample.texts)
      assert.deepEqual(newsText(sample, 'en', now).texts, sample.en.texts)
    }
    for (const now of [JST_13_00_00, AT + 1]) {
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
    const item = NEWS.find((n) => n.notice === '2026.12.15')
    for (const text of item.en.texts) {
      assert.ok(!text.includes('/'))
      assert.ok(text.endsWith('.'))
    }
  })
})

describe('T-B2b 改定のお知らせの枠に出す件(notice)は、最新の改定の適用の日と同じ', () => {
  const latest = LEGAL_REVISIONS.privacy[LEGAL_REVISIONS.privacy.length - 1]
  // 適用の日(日本標準時の暦日)= DB の notice_effective_on と同じ YYYY.MM.DD
  const effectiveOn = new Date(Date.parse(latest.effectiveAt) + 9 * 3600 * 1000).toISOString().slice(0, 10).replaceAll('-', '.')
  const withNotice = NEWS.filter((n) => n.notice !== undefined)

  it('notice の値は件ごとに重ならず、最新の適用の日(JST)と同じ値の件が 1 つだけ在る(規約・ポリシーとも同じ日)', () => {
    const values = withNotice.map((n) => n.notice)
    assert.equal(new Set(values).size, values.length, '同じ notice の値の件が 2 つある')
    assert.equal(withNotice.filter((n) => n.notice === effectiveOn).length, 1)
    assert.equal(effectiveOn, '2026.12.15')
    assert.equal(effectiveOn, latest.revisedOn)
    const latestTerms = LEGAL_REVISIONS.terms[LEGAL_REVISIONS.terms.length - 1]
    assert.equal(latestTerms.effectiveAt, latest.effectiveAt)
    assert.equal(latestTerms.revisedOn, effectiveOn)
  })
  it('その件は after を持たず、枠にも件の文がそのまま出る(適用の日時の後)', () => {
    const item = withNotice.find((n) => n.notice === effectiveOn)
    assert.equal(item.after, undefined)
    assert.deepEqual(newsText(item, 'ja', AT).texts, item.texts)
  })
  it('noticeNewsItem は適用の日でその件を引き、無い日は null(枠を出さない)', () => {
    const item = withNotice.find((n) => n.notice === effectiveOn)
    assert.equal(noticeNewsItem(effectiveOn), item)
    assert.equal(noticeNewsItem('2000.01.01'), null)
    const shown = newsText(noticeNewsItem(effectiveOn), 'ja', AT)
    assert.equal(shown.title, 'プライバシーポリシーなどの改定')
    assert.match(newsPhrases(shown.texts[3]).join(''), /冒頭に掲載しています/)
  })
  it('1 つ前の改定(2026.11.29)の件は適用の後の文だけを持つ(after を畳んだ)ので、枠にも適用の後の文が出る', () => {
    const previous = noticeNewsItem('2026.11.29')
    assert.ok(previous)
    assert.equal(previous.after, undefined)
    for (const now of [0, AT]) assert.match(newsText(previous, 'ja', now).texts[2], /本文に反映しています/)
  })
  it('1 文目は、折ってよい位置の印「/」を除くと元の文のまま(日付と「に」の間の空白を落とさない)', () => {
    const item = withNotice.find((n) => n.notice === effectiveOn)
    const plain = '2026.12.15 に利用規約とプライバシーポリシーを改定しました。'
    assert.equal(newsPhrases(item.texts[0]).join(''), plain)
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
