import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getLocale } from 'next-intl/server'
import { toMemoRows, withLists } from '@harema/shared/memo'
import { requestTime } from '@/app/_public/request-time'
import type { AccountSnapshot } from '@/app/account/drawer'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { MemoApp } from '@/app/memo/memo-app'
import { localeCookieWritable } from '@/i18n/locale-cookie'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { readListsWithMembers } from '@/lib/lists/list-read'
import { readShopFieldsOpen } from '@/lib/memo-shop/read-open'
import { PinSettingsProvider } from '@/lib/pin-settings/context'
import { readPinSettings } from '@/lib/pin-settings/read'
import { readPlaceImportState } from '@/lib/place-import/read-state'
import { fillShopNames } from '@/lib/places/name-fill'
import { refreshStalePlaces } from '@/lib/places/refresh-stale'
import { refreshTargets } from '@/lib/places/refresh-stale-core'
import { readTempListsState } from '@/lib/shared-lists/share-deps'

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない(単位 web-session-notice)。
export const metadata: Metadata = { robots: { index: false } }

/**
 * メモの画面(一覧・地図・店。harema#454)のガードと読み取り。形は saved/page.tsx・map/page.tsx と同じ
 * (`getVerifiedUser()` で認証・spec §11.1-4 / profiles 未作成 → /onboarding / 本人の行だけを RLS が返す)。
 * 名前・ジャンル・場所は本人の行の物を渡す。名前を持っていない今までの店の Google の店名は、ここでは取らない
 * (見えた行だけクライアントが都度出す・spec §4.3)。`places` の無い行(Google の店と結べていない店)も渡す。
 */
export default async function MemoPage() {
  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  const { data: profile } = await supabase.from('profiles').select('id, username').eq('id', user.id).maybeSingle()
  if (!profile) {
    redirect('/onboarding')
  }
  const account: AccountSnapshot = { username: profile.username, provider: user.provider }

  // もういいも一覧に出すので、3 つの状態の全部を読む(地図の部品がもういいを除く)。
  const { data: saved, error } = await supabase
    .from('saved_places')
    .select(
      'id, status, created_at, shop_id, shop_name, genre, area, shop_latitude, shop_longitude, places(google_place_id, latitude, longitude, cached_at)',
    )
    .order('created_at', { ascending: false })
  // 取得の失敗を「店が 1 つも無い正常な画面」に見せない。error boundary に拾わせる。
  if (error) {
    throw error
  }

  // 判定の失敗は閉じる側(お知らせを出さず・リストを開かず・店データの検索と名前などの保存を動かさない)。
  const agreement = await readAgreementState(supabase)
  const [{ lists, membership }, pinSettings, placeImport, temp, open] = await Promise.all([
    agreement.listsOpen
      ? readListsWithMembers(supabase)
      : { lists: [], membership: new Map<string, string[]>() },
    readPinSettings(supabase),
    readPlaceImportState(supabase),
    // 一時リストの門が閉じている人には、入口を何も出さない(読めない時も閉じる側)。
    readTempListsState(supabase, agreement.listsOpen),
    readShopFieldsOpen(supabase),
  ])

  // 29 日を超えた(座標が消えた)行の取り直しは、応答を送出した後に走らせる(spec §4.3)。対象は 3 つの状態の全部で、店データの座標を持つ行は除く。
  after(() => refreshStalePlaces(supabase, refreshTargets(saved ?? [], 'memo')))
  // 名前の無い今までの店に、店データの名前を付ける(改定に同意した人の行だけ。harema#454)。次に開いた時から出る。
  after(() => fillShopNames(supabase))

  return (
    <PinSettingsProvider value={pinSettings}>
      <MemoApp
        rows={withLists(toMemoRows(saved ?? []), membership)}
        lists={lists}
        listsOpen={agreement.listsOpen}
        account={account}
        userId={user.id}
        // 今度の改定に同意した人だけ真(読めない時は偽)。偽の間、店データの検索・名前などの保存・近い順・徒歩は動かない(harema#454)。
        open={open}
        consentNotice={buildConsentNoticeContent(agreement, await getLocale(), await requestTime())}
        languageSwitch={localeCookieWritable()}
        importOpen={placeImport.open}
        temp={temp}
      />
    </PinSettingsProvider>
  )
}
