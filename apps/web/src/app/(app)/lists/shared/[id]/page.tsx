import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { sharedListIdSchema } from '@harema/shared/validations'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { HOME_PATH } from '@/lib/home-path'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { requestTime } from '@/app/_public/request-time'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import {
  readOwnSharedListDetail,
  readSharedListsOpen,
  readSharedListsSearchOpen,
  readVoteCounts,
} from '@/lib/shared-lists/share-deps'
import { SharedDetailScreen } from '@/app/lists/shared/shared-detail-screen'

type SharedDetailPageProps = {
  params: Promise<{ id: string }>
}

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない。リンクの値(token)を含む頁なので載せない。
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } }

/**
 * 作った人の一時リストの詳細(Server Component・`/lists/shared/[id]`)。`(app)/lists/page.tsx` の鏡像でガードする:
 * `getVerifiedUser()`(無ければ `SessionEndedRedirect`)→ profiles(無ければ /onboarding)→ 同意の判定(`listsOpen` が偽は最初の画面)→
 * 一時リストの門(`shared_lists_open()` が偽は /lists へ・入口を出さない)→ id の形(uuid でなければ 404)→
 * 詳細の読み(期限の残る自分の行だけ。無い・期限切れ・持ち主でないは区別せず 404)→ 票の数。読みの失敗は throw(error.tsx)。
 * リンクの値(token)はこの画面だけが client へ受ける(一覧には渡さない)。client は要求ごとに作る。admin client は使わない。
 */
export default async function SharedDetailPage({ params }: SharedDetailPageProps) {
  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  const { data: profile } = await supabase.from('profiles').select('id').eq('id', user.id).maybeSingle()
  if (!profile) redirect('/onboarding')

  const agreement = await readAgreementState(supabase)
  if (!agreement.listsOpen) redirect(HOME_PATH)
  if (!(await readSharedListsOpen(supabase))) redirect('/lists')

  const { id } = await params
  const parsed = sharedListIdSchema.safeParse(id)
  if (!parsed.success) notFound()

  const read = await readOwnSharedListDetail(supabase, parsed.data)
  if (!read.ok) throw new Error('shared list detail read failed')
  if (read.detail === null) notFound()

  const counts = await readVoteCounts(supabase, read.detail.id)
  if (!counts.ok) throw new Error('shared list vote counts read failed')

  // 新しい入口(店の後の 2 行)の門(`shared_lists_search_open()`)・改定のお知らせの中身(保存していない店を入れる時に先に出す。出さない人は null)。
  const searchOpen = await readSharedListsSearchOpen(supabase)
  const consentNotice = buildConsentNoticeContent(agreement, await getLocale(), await requestTime())

  return (
    <SharedDetailScreen
      detail={read.detail}
      counts={counts.counts}
      searchOpen={searchOpen}
      userId={user.id}
      consentNotice={consentNotice}
    />
  )
}
