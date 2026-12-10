import type { MetadataRoute } from 'next'
import { SITE_ORIGIN } from '@/lib/site'

// 全体を巡回してよい(ログインの要る 5 画面は、ログインが無いと中身の無い頁が画面の側で /login へ移り、その頁に noindex が付く。Coming soon も noindex)。サイトマップの場所を知らせる。
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  }
}
