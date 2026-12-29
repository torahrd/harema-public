import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { HOME_PATH } from '@/lib/home-path'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { requestTime } from '@/app/_public/request-time'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import { parseListParam } from '@/lib/lists/list-filter-url'
import { readListsWithMembers } from '@/lib/lists/list-read'
import { PinSettingsProvider } from '@/lib/pin-settings/context'
import { readPinSettings } from '@/lib/pin-settings/read'
import { withPlaceCounts } from '@/lib/lists/list-selection'
import { hasSheetMark } from '@/lib/shared-lists/draft-flow'
import { readSharedListsState } from '@/lib/shared-lists/share-deps'
import { ListsScreen } from '@/app/lists/lists-screen'

type ListsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない(単位 web-session-notice)。
export const metadata: Metadata = { robots: { index: false } }

/**
 * 「リスト」の画面(web だけ・Server Component)。リストを作る・名前とアイコンを変える・消す所。
 * (app)/saved/page.tsx の鏡像でガードする: `getVerifiedUser()`(無ければ /login)→ profiles(無ければ /onboarding)→
 * 同意の判定(`agreement_state()` の `lists_open`。偽と読みの失敗は最初の画面〔`HOME_PATH`〕へ送り、リストを読まない)→ リストと所属の読み 1 回。
 * 店の数は、その所属から数える(読みは足さない・saved_places は読まない)。client は要求ごとに作り、module scope に置かない。
 * `user_id` の条件は書かず RLS に任せる(3 つの page の先例)。admin client は使わない。
 * `?list=<id>` は最初の画面・一覧・地図で絞っていたリスト。画面は戻るに引き継ぐだけ(uuid の形の時だけ通す。自分のリストの id かは画面が確かめる)。
 * 単位 lists-screen(所有者の決定 2026-11-25 20:21 JST・harema#152 のコメント 7160942619)。
 */
export default async function ListsPage({ searchParams }: ListsPageProps) {
  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile) {
    redirect('/onboarding')
  }

  // 同意していない人には画面を出さず、同意の取り直しを出す最初の画面へ送る。失敗は閉じる側。
  const agreement = await readAgreementState(supabase)
  const { listsOpen } = agreement
  if (!listsOpen) {
    redirect(HOME_PATH)
  }

  const params = await searchParams
  const rawList = params.list
  const carriedListId = parseListParam(typeof rawList === 'string' ? rawList : null)

  const { lists, membership } = await readListsWithMembers(supabase)
  // ピンの色とリストの分け方の設定(色のモードの時、リストの行の色の丸とリストの色の欄に使う。失敗は閉じる側)。
  const pinSettings = await readPinSettings(supabase)

  // 一時リストの段(`shared_lists_open()` が真の人にだけ・読みの失敗は出さない)。
  const sharedLists = await readSharedListsState(supabase, true)

  // 改定のお知らせ(同意の取り直し)の中身。保存していない店を含めて作る時に、画面が先に出す(出さない人は null)。組みは地図の頁と同じ関数。
  const consentNotice = buildConsentNoticeContent(agreement, await getLocale(), await requestTime())

  return (
    <PinSettingsProvider value={pinSettings}>
      <ListsScreen
        lists={withPlaceCounts(lists, membership)}
        carriedListId={carriedListId}
        sharedLists={sharedLists}
        userId={user.id}
        consentNotice={consentNotice}
        // 作成するシートを開く印(選ぶ形の帯が付ける `?sheet=create`)。無い時は下書きが在ってもシートを開かない。
        openCreateSheet={hasSheetMark(params.sheet)}
      />
    </PinSettingsProvider>
  )
}
