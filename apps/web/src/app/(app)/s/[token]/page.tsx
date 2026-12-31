import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { cache } from 'react'
import { googleMapsPlaceHref } from '@harema/shared/constants'
import { mapsPointHref, memoMapsHref, memoSourceLink } from '@harema/shared/memo-shop'
import { hasForbiddenUsernameCharacter } from '@harema/shared/validations'
import { clientEnv } from '@/env/client'
import { createAnonSupabase } from '@/lib/auth/session'
import { buildEmbedSrc } from '@/lib/shared-lists/embed-url'
import { readSharedListView, type SharedListViewPlace } from '@/lib/shared-lists/view-read'
import { OG_IMAGE } from '@/lib/site'
import type { GuestPlace } from '@/app/shared-list/guest-list'
import { ViewScreen } from '@/app/shared-list/view-screen'

/**
 * 一時リストの見る画面 `/s/[token]`(リンクを開いた人・ログインなし)。
 * - 要求ごとの描画(`force-dynamic`)。応答は Next.js が `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` で返す(測りは W-6)。
 *   リンクの値が URL に入る頁を共有のキャッシュに残さない。
 * - cookie を読まない・書かない(`next/headers` の `cookies` を import しない。投票の人はニックネームで数え、ブラウザに何も残さない)。
 *   `harema_session` も読まない(ログインの有無で中身を変えない)。
 * - 読みは cookie を読まない anon の client(`createAnonSupabase()`)で `shared_list_view(token)` を 1 回(店ごとの票の数と投票者のニックネーム〔投票した順〕を含む)。0 行(期限・停止・退会・形の違う値)は `notFound()`
 *   (理由を区別しない)。`generateMetadata` と本体は `cache()` で同じ読みを共有する(DB を 2 回呼ばない)。
 * - メタ: `robots` noindex・`referrer`(同じサイトの外へ URL を送らない。地図の枠だけは `referrerpolicy` の指定で参照元のドメインを送る)・
 *   `og:*` に名前だけを入れ、メモと票の数は入れない。名前は不可視・方向制御の文字を除いてから入れる。
 * - Google の地図の枠(Maps Embed)の鍵は、今の地図と同じ公開の env(`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`)。無い環境では枠を出さず、落ちない。
 *   Places API・Maps JavaScript API は呼ばない(Embed は無料・上限なし)。
 */
export const dynamic = 'force-dynamic'

type PageProps = { params: Promise<{ token: string }> }

const loadView = cache(async (token: string) => readSharedListView(createAnonSupabase(), token))

/** og:title に入れる名前。名前の CHECK と同じ集合(不可視・方向制御・制御の文字)を除く。 */
function plainName(name: string): string {
  return Array.from(name)
    .filter((character) => !hasForbiddenUsernameCharacter(character))
    .join('')
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params
  const view = await loadView(token)
  const robots = { index: false, follow: false, nocache: true } as const
  if (view === null) return { robots, referrer: 'same-origin' }
  const title = plainName(view.name)
  return {
    title,
    robots,
    referrer: 'same-origin',
    openGraph: { type: 'website', siteName: 'hareMa', title, images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title, images: [OG_IMAGE] },
  }
}

/** 「Google マップで開く」。番号 → 座標 → 書いた字の順。番号も名前も無い店は、指せる物が無い。 */
function mapsHrefOf({ googlePlaceId, shopName, area, location }: SharedListViewPlace): string | null {
  if (googlePlaceId !== null) return googleMapsPlaceHref(googlePlaceId)
  if (shopName === null) return null
  return location === null ? memoMapsHref({ name: shopName, area, googlePlaceId }) : mapsPointHref(location)
}

export default async function SharedListPage({ params }: PageProps) {
  const { token } = await params
  const view = await loadView(token)
  if (view === null) notFound()
  const language = (await getLocale()) === 'en' ? 'en' : 'ja'
  const apiKey = clientEnv.googleMapsApiKey
  const places: GuestPlace[] = view.places.map((place) => {
    const mapsHref = mapsHrefOf(place)
    return {
      position: place.position,
      rowId: place.rowId,
      name: place.shopName,
      genre: place.genre,
      area: place.area,
      embedSrc:
        apiKey && mapsHref !== null
          ? buildEmbedSrc({ apiKey, place: { googlePlaceId: place.googlePlaceId, position: place.location }, language })
          : null,
      mapsHref,
      source: place.sourceUrl === null ? null : memoSourceLink(place.sourceUrl),
      memo: place.memo,
      votes: place.votes,
      voters: place.voters,
    }
  })
  return <ViewScreen token={token} name={view.name} expiresAt={view.expiresAt} places={places} />
}
