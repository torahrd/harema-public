import { getTranslations } from 'next-intl/server'
import NotFoundView from '@/app/_shell/not-found-view'
import { asLines } from '@/i18n/lines'

/**
 * 一時リストを見られない時(期限が過ぎた・止めた・リンクの値の誤り・退会。理由は区別しない)の 404。
 * 器は今の 404(`NotFoundView`・上の札とボタン「このアプリについて」は今のまま)で、文だけ `web.sharedList.notice`
 * (承認済みの画像 G-4 の 1)。
 */
export default async function SharedListNotFound() {
  const t = await getTranslations('web.sharedList.notice')
  const notFound = await getTranslations('web.error.notFound')
  return (
    <NotFoundView
      copy={{ heading: asLines(t.raw('unavailableTitle')), lede: t('unavailableBody'), action: notFound('action') }}
    />
  )
}
