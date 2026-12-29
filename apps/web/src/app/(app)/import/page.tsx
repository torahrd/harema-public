import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { requestTime } from '@/app/_public/request-time'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import { readLists } from '@/lib/lists/list-read'
import { PinSettingsProvider } from '@/lib/pin-settings/context'
import { readPinSettings } from '@/lib/pin-settings/read'
import { readPlaceImportState, readSavedPlaceIds, readSharedPlaceIds } from '@/lib/place-import/read-state'
import { readSharedListsState } from '@/lib/shared-lists/share-deps'
import { ImportScreen } from '@/app/import/import-screen'

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない。
export const metadata: Metadata = { robots: { index: false } }

// 取り込みの Server Action(`importPlaces`)は、選んだ全部を 1 回で処理する。この頁の値が、その関数の寿命の上限になる。
export const maxDuration = 60

/**
 * Google マップの保存リストの取り込みの頁(web だけ・Server Component。harema#119)。
 * ガードは (app)/lists/page.tsx と同じ順: `getVerifiedUser()`(無ければ /login)→ profiles(無ければ /onboarding)。
 * 取り込みの門(`place_import_state()`)が閉じている時に `/map` へ移すのは画面の側(`leavesWhenClosed`)。ここで移すと、
 * 取り込みの途中・終わった後の取り直しで、結果の画面が消える。
 * リストの面はリストの門(`lists_open`)、一時リストの面は `shared_lists_open()` と `shared_lists_search_open()` の両方が真の人だけに渡す。
 * client は要求ごとに作り、`user_id` の条件は書かず RLS に任せる。admin client は使わない。
 */
export default async function ImportPage() {
  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  // 取り込みの後の取り直しでも読むので、読みの失敗だけでは /onboarding へ送らない(結果の画面を消さない)
  const { data: profile, error } = await supabase.from('profiles').select('id').eq('id', user.id).maybeSingle()
  if (error === null && profile === null) {
    redirect('/onboarding')
  }

  const agreement = await readAgreementState(supabase)
  const [state, lists, sharedLists, savedPlaceIds, sharedPlaceIds, pinSettings] = await Promise.all([
    readPlaceImportState(supabase),
    agreement.listsOpen ? readLists(supabase).catch(() => null) : null,
    readSharedListsState(supabase, agreement.listsOpen),
    readSavedPlaceIds(supabase),
    readSharedPlaceIds(supabase),
    readPinSettings(supabase),
  ])
  // 改定のお知らせ(同意の取り直し)の中身。一時リストに入れる時に、画面が先に出す(出さない人は null)。組みは地図の頁と同じ関数。
  const consentNotice = buildConsentNoticeContent(agreement, await getLocale(), await requestTime())

  return (
    <PinSettingsProvider value={pinSettings}>
      <ImportScreen
        state={state}
        lists={lists}
        sharedLists={sharedLists.open && sharedLists.searchOpen ? sharedLists.lists : null}
        savedPlaceIds={savedPlaceIds}
        sharedPlaceIds={sharedPlaceIds}
        consentNotice={consentNotice}
      />
    </PinSettingsProvider>
  )
}
