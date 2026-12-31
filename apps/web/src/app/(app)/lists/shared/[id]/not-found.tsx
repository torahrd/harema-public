import { getTranslations } from 'next-intl/server'
import NotFoundView from '@/app/_shell/not-found-view'
import { asLines } from '@/i18n/lines'

/**
 * 作った人の一時リストの、前の道の id の形が誤っている時の 404(形の合う id は、`page.tsx` がメモのアプリへ送る)。
 * 見る画面(`/s/[token]/not-found.tsx`)と同じ文・同じ器(`web.sharedList.notice.unavailable*`。承認済みの画像 G-4 の 1)。
 */
export default async function SharedDetailNotFound() {
  const t = await getTranslations('web.sharedList.notice')
  const notFound = await getTranslations('web.error.notFound')
  return (
    <NotFoundView
      copy={{ heading: asLines(t.raw('unavailableTitle')), lede: t('unavailableBody'), action: notFound('action') }}
    />
  )
}
