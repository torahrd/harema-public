import type { CSSProperties } from 'react'
import heroMap from '@/app/_public/lp/hero-map.svg'
import { publicCopy, type PublicLocale } from '@/app/_public/copy'
import { SAMPLE_SHOPS } from '@/app/_public/copy/ja'
import '@/app/_public/lp/hero-picture.css'

/** 地図の線。後の物ほど上に重なる(縁 → 道 → 線路)。形は hero-map.svg、色と太さは hero-picture.css。 */
const LAYERS = [
  ['gr', 'park'], ['wa', 'water'], ['e1', 'b'], ['e2', 'a'], ['d0', 'c'], ['d1', 'b'], ['d2', 'a'], ['xr', 'rail'],
] as const

/** 今いる所(地図の座標)。 */
const HERE = { '--x': 119, '--y': 371 } as CSSProperties

/** 書いた店 4 つ。x は地図の座標(y は 382 から 10 ずつ)、walk は今いる所からの徒歩の分、c はリストの色。 */
const SHOPS = [
  { name: SAMPLE_SHOPS.hazure, area: 'shibuya', x: 113, walk: 7, c: 'var(--h-c2)', pin: 'want' },
  { name: SAMPLE_SHOPS.tsuki, area: 'daikanyama', x: 122, walk: 12, c: 'var(--h-c1)', pin: 'want' },
  { name: SAMPLE_SHOPS.yonaga, area: 'ebisu', x: 129, walk: 19, c: 'var(--h-c1)', pin: 'again' },
  { name: SAMPLE_SHOPS.mado, area: 'nakameguro', x: 113, walk: 24, c: 'var(--h-c2)', pin: 'again' },
] as const

/**
 * LP のトップの絵(Instagram の投稿 → 書いた店 → 地図のピン)。
 * 地図の線・縦棒・点・地名は読み上げない。店の行の字は読み上げる。
 */
export function HeroPicture({ locale }: { locale: PublicLocale }) {
  const h = publicCopy(locale).home.hero
  return (
    <div className="pic">
      <div className="plate">
        <svg className="m" viewBox="70 300 120 150" preserveAspectRatio="none" aria-hidden="true">
          {LAYERS.map(([look, id]) => <use key={look} className={look} href={`${heroMap.src}#${id}`} />)}
        </svg>
        <span className="cr"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, <span className="nw">Overture Maps</span></span>
      </div>
      <span className="at tn" style={{ '--x': 113.4, '--y': 373.4 } as CSSProperties} aria-hidden="true">{h.areas.shibuya}</span>
      <span className="at tn out" style={{ '--x': 135.1, '--y': 408.8 } as CSSProperties} aria-hidden="true">{h.areas.ebisu}</span>
      <i className="at me" style={HERE} aria-hidden="true" />
      <span className="at tn men" style={HERE} aria-hidden="true">{h.here}</span>
      <div className="r src" style={{ '--i': 0, '--c': 'var(--h-c2)' } as CSSProperties}>
        <span className="n">Instagram</span>
        <div className="p"><i /><span>{h.from}</span><i /></div>
      </div>
      {SHOPS.map((shop, i) => (
        <div key={shop.name} className="r" style={{ '--i': i, '--x': shop.x, '--c': shop.c } as CSSProperties}>
          <span className="n" lang="ja">{shop.name}{i === 0 && <i className="car" aria-hidden="true" />}</span>
          <div className="p"><i /><span>{h.areas[shop.area]}{'\u3000'}{h.walk.replace('{n}', String(shop.walk))}</span><i /></div>
          <svg className="pin" viewBox="0 0 24 30" aria-hidden="true">
            <path className={shop.pin} d="M12 1.3 C6 1.3 1.7 5.7 1.7 11 C1.7 18 12 28.6 12 28.6 C12 28.6 22.3 18 22.3 11 C22.3 5.7 18 1.3 12 1.3 Z" />
            <circle cx="12" cy="11" r="5.6" />
          </svg>
        </div>
      ))}
    </div>
  )
}
