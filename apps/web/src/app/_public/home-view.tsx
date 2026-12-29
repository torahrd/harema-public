// 静的 import の WebP の型。next-env.d.ts は gitignore で、next build/dev の後にしか無い。無い clean な checkout でも pnpm typecheck が通るよう、同じ参照をここに置く。
/// <reference types="next/image-types/global" />
import { Fragment } from 'react'
import Link from 'next/link'
import { getImageProps } from 'next/image'
import shopLight from '@/app/_public/lp/shop-light.webp'
import shopDark from '@/app/_public/lp/shop-dark.webp'
import listLight from '@/app/_public/lp/list-light.webp'
import listDark from '@/app/_public/lp/list-dark.webp'
import mapLight from '@/app/_public/lp/map-light.webp'
import mapDark from '@/app/_public/lp/map-dark.webp'
import appStoreBadgeJa from '@/app/_public/lp/app-store-badge-ja.svg'
// 英語のページは Apple の英語のバッジ(Download on the App Store・Apple Marketing Tools の en-us の黒・2026-11-21 取得)。バッジは表示の言語に合わせる(Apple の App Store のマーケティングのガイドライン)
import appStoreBadgeEn from '@/app/_public/lp/app-store-badge-en.svg'
import { HeroPicture } from '@/app/_public/lp/hero-picture'
import { SiteAnalytics } from '@/app/_public/site-analytics'
import { LpNotice } from '@/app/_public/lp-notice'
import { LangLinks } from '@/app/_public/lang-links'
import { LP_NEWS_COUNT, visibleNews, newsDateTime, newsText } from '@/app/_public/news'
import { Rich } from '@/app/_public/rich'
import { CONTACT_MAILTO, OPERATOR_X_URL } from '@/app/_public/content'
import { publicCopy, type PublicLocale } from '@/app/_public/copy'
import { SAMPLE_SHOPS } from '@/app/_public/copy/ja'
import { memoFontClass } from '@/app/memo/fonts'
import '@/app/_public/lp/home.css'

// アプリの画面(今のアプリの部品を架空の店で描いて撮った物。tools/lp-shots・786x1704 の WebP)。OS の色の設定で light / dark を替える(next/image の getImageProps の形)。
// 英語の頁も同じ画像(画像の中の文字は日本語のまま。所有者の決定・harema#150)。
const SHOTS = {
  shop: { light: shopLight, dark: shopDark },
  list: { light: listLight, dark: listDark },
  map: { light: mapLight, dark: mapDark },
} as const

function Shot({ name, alt }: { name: keyof typeof SHOTS; alt: string }) {
  const common = { alt, width: 393, height: 852, unoptimized: true }
  const { props: light } = getImageProps({ ...common, src: SHOTS[name].light })
  const { props: dark } = getImageProps({ ...common, src: SHOTS[name].dark })
  return <div className="ph"><picture><source media="(prefers-color-scheme: dark)" srcSet={dark.src} /><img src={light.src} width={393} height={852} alt={alt} loading="lazy" decoding="async" /></picture></div>
}

// iPhone アプリ(App Store で公開 2026-11-07)。バッジは Apple の配布の物をそのまま(日本語版・黒・高さ 40px 以上・周りの余白は高さの 1/4 以上・1 つの画面構成に 1 つなので LP ではトップの 1 か所だけ。所有者の決定 2026-11-07 案「上」)。終わりの段は文字のリンクにする。
const APP_STORE_URL = 'https://apps.apple.com/jp/app/harema/id6830447181'

function AppStoreBadge({ alt, locale }: { alt: string; locale: PublicLocale }) {
  const width = locale === 'en' ? 120 : 109
  const { props } = getImageProps({ alt, width, height: 40, unoptimized: true, src: locale === 'en' ? appStoreBadgeEn : appStoreBadgeJa })
  return <a href={APP_STORE_URL} target="_blank" rel="noopener"><picture><img src={props.src} width={width} height={40} alt={alt} /></picture></a>
}

/** 見出しと頭の文のかたまり。広い幅では 1 つずつ行を分け、狭い幅では入る限り 1 行に並べる(英語は間に空白)。 */
function Chunks({ texts, locale }: { texts: readonly string[]; locale: PublicLocale }) {
  return texts.map((text, i) => <Fragment key={text}>{i > 0 && locale === 'en' && ' '}<span className="ln"><Rich text={text} /></span></Fragment>)
}

/** 1 つずつ行を分ける文。 */
function Lines({ texts }: { texts: readonly string[] }) {
  return texts.map((text) => <span className="lb" key={text}><Rich text={text} /></span>)
}

/**
 * LP の本体(`/` と `/en`)。文は copy/{ja,en}.ts、言語は引数。頁(page.tsx)は metadata を持つ。見た目は lp/home.css。
 * 英語の頁は、ログアウト・退会の後の知らせ(LpNotice)を出さない(印は日本語の LP が読む。英語の頁へは戻らない)。
 */
export function HomeView({ locale, now }: { locale: PublicLocale; now: number }) {
  const c = publicCopy(locale)
  const h = c.home
  const home = locale === 'en' ? '/en' : '/'
  const xLink = (label: string) => <a href={OPERATOR_X_URL} target="_blank" rel="noopener">{label}</a>
  const mailLink = (label: string) => <a href={CONTACT_MAILTO}>{label}</a>
  const suggestions = [
    { name: SAMPLE_SHOPS.hazure, area: h.suggest.areas.shibuya },
    { name: SAMPLE_SHOPS.mizunowa, area: h.suggest.areas.nishiogi },
    { name: SAMPLE_SHOPS.yoihama, area: h.suggest.areas.kamakura },
  ]
  return (
<>
<div className={`home ${memoFontClass}`}>
<header className="head">
<span className="wm">hareMa</span>
<nav aria-label={c.nav.pageLabel}>
<Link href="/login" prefetch={false} data-ga-event="click_login_header">{c.nav.login}</Link>
<Link href="/login" prefetch={false} data-ga-event="click_start_header">{h.cta}</Link>
</nav>
</header>
{locale === 'ja' && <LpNotice />}

<main>
<section className="hero" aria-labelledby="w-h1">
<div className="msg">
<h1 id="w-h1"><Lines texts={h.h1} /></h1>
<p className="lead"><Chunks texts={h.lead} locale={locale} /></p>
<div className="go">
<Link className="cta" href="/login" prefetch={false} data-ga-event="click_start_top">{h.cta}</Link>
<AppStoreBadge alt={h.appStoreAlt} locale={locale} />
</div>
</div>
<HeroPicture locale={locale} />
</section>

<section className="write" id="about" aria-labelledby="w-h2-write">
<div className="tx">
<h2 id="w-h2-write"><Chunks texts={h.writeHeading} locale={locale} /></h2>
<p className="ld"><Lines texts={h.writeBody} /></p>
</div>
<p className="ty" lang="ja">{SAMPLE_SHOPS.typed}<i className="car" aria-hidden="true" /></p>
<ul className="cd" aria-label={h.suggest.label}>
{suggestions.map(({ name, area }) => <li key={name}><span className="j">{h.suggest.genre}</span><b lang="ja">{name}</b><span className="p"><i />{area}</span></li>)}
</ul>
</section>

<section className="kept">
<Shot name="shop" alt={h.shots.shop} />
<p className="big">{h.keptHeading}</p>
<div className="p"><i /><span><Rich text={h.keptBody} /></span><i /></div>
</section>

<section className="read" aria-labelledby="w-h2-read">
<div className="tx">
<h2 id="w-h2-read"><Chunks texts={h.readHeading} locale={locale} /></h2>
<p><Lines texts={h.readBody} /></p>
</div>
<div className="phs">
<figure><Shot name="list" alt={h.shots.list} /></figure>
<figure><Shot name="map" alt={h.shots.map} /></figure>
</div>
</section>

<section className="end" aria-labelledby="w-h2-end">
<h2 id="w-h2-end">{h.free}</h2>
<div className="go">
<Link className="cta" href="/login" prefetch={false} data-ga-event="click_start_bottom">{h.cta}</Link>
<a href={APP_STORE_URL} target="_blank" rel="noopener">{h.storeLink}</a>
</div>
<p className="fine"><Rich text={h.actNote} /></p>
</section>

<section className="f" aria-labelledby="w-h2-before">
<h2 id="w-h2-before">{h.beforeHeading}</h2>
<dl>
<div><dt>{h.facts.login.name}</dt><dd><Rich text={h.facts.login.text} /></dd></div>
<div><dt>{h.facts.data.name}</dt><dd><Rich text={h.facts.data.text} /></dd></div>
<div><dt>{h.facts.app.name}</dt><dd><Rich text={h.facts.app.text} />{locale === 'en' ? ' ' : <wbr />}<Rich text={h.facts.app.android} /></dd></div>
<div><dt>{h.facts.operator.name}</dt><dd><Rich text={h.facts.operator.text} slots={{ mail: mailLink(h.facts.operator.mailLabel), x: xLink(h.facts.operator.xLabel) }} /></dd></div>
</dl>
</section>

<section className="f" aria-labelledby="w-h2-news">
<h2 id="w-h2-news">{h.newsHeading}</h2>
<ul>
{visibleNews(now).slice(0, LP_NEWS_COUNT).map((item) => <li key={`${item.date}-${item.targets.join()}-${item.title}`} data-lp-feed="news"><time dateTime={newsDateTime(item.date)}>{item.date}</time><p>{newsText(item, locale, now).title}<small>{item.targets.join(' ')}</small></p></li>)}
<li><span /><p><Link href={locale === 'en' ? '/en/news' : '/news'}>{h.newsAll}</Link></p></li>
</ul>
</section>
</main>

<footer className="foot">
<nav aria-label={c.nav.footerLabel}><a href={CONTACT_MAILTO}>{c.nav.contactMail}</a><Link href={locale === 'en' ? '/en/terms' : '/terms'}>{c.nav.terms}</Link><Link href={locale === 'en' ? '/en/privacy' : '/privacy'}>{c.nav.privacy}</Link><LangLinks locale={locale} path={home} /></nav>
<p>© hareMa</p>
<p><Rich text={h.credit} /></p>
</footer>
</div>
<SiteAnalytics />
</>
  )
}
