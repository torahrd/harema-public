import { Fragment } from 'react'
import { newsDateTime, newsText, visibleNews } from './news'
import { NewsSentence } from './news-sentence'
import { legalDocument } from './legal-switch'
import { LegalBody, UrlText } from './linkify'
import { splitLinks } from './linkify-core'
import { FOURSQUARE_NOTICE } from './foursquare-notice'
import { BackToTop } from './back-to-top'
import { SiteHeader } from './site-header'
import { SiteFooter } from './site-footer'
import { SiteAnalytics } from './site-analytics'
import { publicCopy, type PublicLocale } from './copy'
import { memoFontClass } from '@/app/memo/fonts'
import './lp/home.css'
import './doc.css'

/**
 * 公開 4 頁(/news・/terms・/privacy・/licenses とその英語版 /en/…)の本体。頁(page.tsx)は metadata を持ち、この部品を言語を引数にして呼ぶ。
 * 言語は要求から決めず引数で受けるので、頁は静的のまま。
 */
export function NewsView({ locale, now }: { locale: PublicLocale; now: number }) {
  const c = publicCopy(locale)
  return <div className={`home doc ${memoFontClass}`}><SiteHeader locale={locale} /><main><div className="top"><BackToTop {...backProps(locale)} /><span className="caption-lead">{c.news.caption}</span><h1>{c.news.heading}</h1></div>
<ol className="news-list">{visibleNews(now).map((item) => { const { title, texts } = newsText(item, locale, now); return <li className="news-item" key={`${item.date}-${item.targets.join()}-${item.title}`}><p className="news-meta"><time className="news-date" dateTime={newsDateTime(item.date)}>{item.date}</time><span className="news-tags">{item.targets.map((t) => <span className="news-tag" key={t}>{t}</span>)}</span></p><div className="news-t"><p className="news-ttl">{title}</p>{texts.length > 1 ? <ul className="news-ul">{texts.map((text) => <li key={text}><NewsSentence text={text} locale={locale} /></li>)}</ul> : texts.map((text) => <p className="news-d" key={text}><NewsSentence text={text} locale={locale} /></p>)}</div></li> })}</ol>
</main><SiteFooter page="news" locale={locale} /><SiteAnalytics /></div>
}

export function TermsView({ locale, now }: { locale: PublicLocale; now: number }) {
  const c = publicCopy(locale)
  const doc = legalDocument('terms', locale, now)
  return <div className={`home doc ${memoFontClass}`}><SiteHeader locale={locale} /><main><div className="top"><BackToTop {...backProps(locale)} /><span className="caption-lead">{c.terms.caption}</span><h1>{doc.title}</h1></div><LegalBody document={doc} name="terms" lang={locale} revised={<p className="public-revised">{c.terms.revised + ' '}{doc.revisedOn}</p>} /></main><SiteFooter page="terms" locale={locale} /><SiteAnalytics /></div>
}

export function PrivacyView({ locale, now }: { locale: PublicLocale; now: number }) {
  const c = publicCopy(locale)
  const doc = legalDocument('privacy', locale, now)
  return <div className={`home doc ${memoFontClass}`}><SiteHeader locale={locale} /><main><div className="top"><BackToTop {...backProps(locale)} /><span className="caption-lead">{c.privacy.caption}</span><h1>{doc.title}</h1></div><LegalBody document={doc} name="privacy" lang={locale} revised={<p className="public-revised">{c.privacy.revised + ' '}{doc.revisedOn}</p>} /></main><SiteFooter page="privacy" locale={locale} /><SiteAnalytics /></div>
}

/** 折らない塊(「」で囲んだ名前と、URL を含まない「(…)」とその後の句読点)と、URL の前に残る「(」。 */
const UNBROKEN = /(「[^「」]*」|\([^()]*\)[、。，．,.]*|\()/
/**
 * データの出典とライセンスの 1 文。リンクは `Linkify` と同じで、折ってよい位置に `<wbr />` を足し、括弧の塊は折らない(字は変えない)。
 * 公開の文書は語の間でしか折らないので、版の数字と URL が長い 1 語につながり、「2.」と「0」の間などで折れるため。
 */
function SourceText({ text }: { text: string }) {
  return splitLinks(text).map((part, index) => {
    if (part.kind === 'url') return <a key={index} href={part.value} target="_blank" rel="noopener"><UrlText url={part.value} /></a>
    // 奇数番目が UNBROKEN に当たった字。
    return <span key={index}>{part.value.split(UNBROKEN).map((piece, n) => n % 2 === 0 ? piece : <Fragment key={n}>{piece.startsWith('(') && <wbr />}{piece === '(' ? piece : <span className="nw">{piece}</span>}{piece.endsWith(')') && <wbr />}</Fragment>)}</span>
  })
}

/**
 * データの出典とライセンス。骨組みは規約・ポリシーと同じで、見出しが「第 N 条」になる `LegalBody` は使わない。
 * Foursquare の告知文は、文末の「.」が URL に入るのでリンクにしない(空の行は、段の間が作るので描かない)。
 */
export function LicensesView({ locale }: { locale: PublicLocale }) {
  const c = publicCopy(locale).licenses
  return <div className={`home doc ${memoFontClass}`}><SiteHeader locale={locale} /><main><div className="top"><BackToTop {...backProps(locale)} /><span className="caption-lead">{c.caption}</span><h1>{c.heading}</h1></div><div className="public-legal-body">
<p>{c.lead}</p>
<section><h2>{c.places.heading}</h2><div className="bd"><p><SourceText text={c.places.source} /></p><p>{c.places.providersLead}</p><ul>{c.places.providers.map((text) => <li key={text}><SourceText text={text} /></li>)}</ul><p><NewsSentence text={c.places.changes} locale={locale} /></p></div></section>
<section><h2>{c.notice.heading}</h2><div className="bd"><p><SourceText text={c.notice.lead} /></p><blockquote lang="en">{FOURSQUARE_NOTICE.map((line, n) => line.trim() === '' ? null : <p key={n}>{line}</p>)}</blockquote></div></section>
<section><h2>{c.stations.heading}</h2><div className="bd"><p><SourceText text={c.stations.source} /></p><p><SourceText text={c.stations.note} /></p></div></section>
<section><h2>{c.towns.heading}</h2><div className="bd"><p><SourceText text={c.towns.source} /></p><p><SourceText text={c.towns.note} /></p></div></section>
</div></main><SiteFooter page="licenses" locale={locale} /><SiteAnalytics /></div>
}

/** 戻る道。日本語は今までどおり(既定の語と `/`)、英語は英語の語と `/en`。 */
function backProps(locale: PublicLocale): { label?: string; href?: string } {
  return locale === 'en' ? { label: publicCopy('en').nav.backToTop, href: '/en' } : {}
}
