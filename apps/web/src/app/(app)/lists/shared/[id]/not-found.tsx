import { getTranslations } from 'next-intl/server'
import NotFoundView from '@/app/_shell/not-found-view'
import { asLines } from '@/i18n/lines'

/**
 * 作った人の一時リストの詳細を見られない時(期限が過ぎた・止めた・持ち主でない・id の形の誤り。理由は区別しない)の 404。
 * 見る画面(`/s/[token]/not-found.tsx`)と同じ文・同じ器で、iPhone の詳細の「見られません」の文とも同じ
 * (`web.sharedList.notice.unavailable*`。承認済みの画像 G-4 の 1)。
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
