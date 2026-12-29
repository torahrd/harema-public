import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { SAVED_PLACE_STATUSES, type SavedPlaceStatus } from '@harema/shared/constants'
import { refreshStalePlaces } from '@/lib/places/refresh-stale'
import { refreshTargets } from '@/lib/places/refresh-stale-core'
import { getLocale } from 'next-intl/server'
import { requestTime } from '@/app/_public/request-time'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import { localeCookieWritable } from '@/i18n/locale-cookie'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { HOME_PATH, isShareMap } from '@/lib/home-path'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { parseListParam, pathWithList } from '@/lib/lists/list-filter-url'
import { readLists } from '@/lib/lists/list-read'
import { PinSettingsProvider } from '@/lib/pin-settings/context'
import { readPinSettings } from '@/lib/pin-settings/read'
import { readPlaceImportState } from '@/lib/place-import/read-state'
import { readSharedListsState } from '@/lib/shared-lists/share-deps'
import type { AccountSnapshot } from '@/app/account/drawer'
import { MapScreen } from '@/app/map/map-screen'
import type { SavedPlaceMarker } from '@/app/map/types'

// もういい(no_thanks)は地図に出さない(spec §7)。表示する状態は生成 enum から導出し、
// 状態値のリテラルを再宣言しない。
const HIDDEN_ON_MAP_STATUS: SavedPlaceStatus = 'no_thanks'
const MAP_VISIBLE_STATUSES = SAVED_PLACE_STATUSES.filter(
  (status) => status !== HIDDEN_ON_MAP_STATUS,
)

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない(単位 web-session-notice)。
export const metadata: Metadata = { robots: { index: false } }

type MapPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * 今までの地図の画面。共有から届いた店を保存する時(`?share=1`)だけ開き、ほかは最初の画面へ送る(harema#454)。
 * 地図画面のガード(Server Component)。onboarding/page.tsx の鏡像:getVerifiedUser()(spec §11.1-4)で
 * 認証を確認し(未認証 → /login)、profiles 未作成 → /onboarding。認証済み・登録済みのユーザーの
 * 保存ピン(行きたい / また行きたい)を取得して client の <MapScreen> へ渡す。
 *
 * アカウント管理(WP-11・右ドロワー)の現在値(username)も
 * ここで取り、props で drawer へ渡す(計画 §(c) 単位 1「仕様の既定」・R0-25)。browser 用の
 * Supabase client は使わず、更新後の再取得は Server Action の revalidatePath('/map') と
 * クライアントの router.refresh() で行う。
 *
 * places / saved_places への書込は一切しない。Supabase クライアントは
 * リクエストハンドラ内で生成し(module scope 禁止・spec §11.1-5)、認可は getVerifiedUser() のみ。
 */
export default async function MapPage({ searchParams }: MapPageProps) {
  const params = await searchParams
  // ログインと登録の確かめは、送った先が同じ順で行う。引き継ぐのは、形を確かめたリストの id だけ。
  if (!isShareMap(params.share)) {
    redirect(pathWithList(HOME_PATH, parseListParam(typeof params.list === 'string' ? params.list : null)))
  }

  const user = await getVerifiedUser()
  if (!user) return <SessionEndedRedirect />
  const supabase = await createUserSupabase()

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile) {
    redirect('/onboarding')
  }

  // メールの表示と変更(D2・D3)は撤去した(ログインの識別子が Apple / Google のアカウントになり、hareMa は
  // メールを持たない・login-replace PLAN §0.3)。
  // provider は退会の本人の確認の出し分け用(署名を検証した ID トークンの値・認可には使わない)。
  const account: AccountSnapshot = { username: profile.username, provider: user.provider }

  const { data: rows, error } = await supabase
    .from('saved_places')
    .select(
      'id, status, places(google_place_id, latitude, longitude, cached_at), list_places(list_id)',
    )
    .in('status', MAP_VISIBLE_STATUSES)
  // 取得失敗を「保存 0 件の正常画面」に化けさせない。error boundary に拾わせる。
  if (error) {
    throw error
  }

  // 同意の状態(DB の agreement_state())。リストは、ポリシー 4 回目の改定に同意した人(listsOpen)にだけ読む・出す。
  // 判定の失敗は閉じる側(お知らせを出さず・リストを開かない)。
  const agreement = await readAgreementState(supabase)
  const listsOpen = agreement.listsOpen

  // 自分のリストの全行(失敗は投げる)。リストの絞りの札とピンのアイコンに使う。閉じている間は読まない。
  // 一時リストの入口の状態(共有から開いた保存のシートの「一時リストに入れる」と、入れるリストを選ぶシートに使う。`open` が偽・読みの失敗の時は出さない)。
  const lists = listsOpen ? await readLists(supabase) : []
  // ピンの色とリストの分け方の設定(`pin_settings_state()`・失敗は閉じる側 = 既定のピン・アイコンのモード・設定の入口なし)。
  const pinSettings = await readPinSettings(supabase)
  // 取り込みの門(メニューの入口。失敗は閉じる側)は、一時リストの読みと並べて読む。
  const [sharedLists, placeImport] = await Promise.all([
    readSharedListsState(supabase, listsOpen),
    readPlaceImportState(supabase),
  ])

  // 29 日を超えた(座標が消えた)行の取り直しは、応答を送出した後に走らせる(spec §4.3)。
  // その行はピンにせず、更新結果は次回の表示に出る。cookies() は getVerifiedUser() と createUserSupabase() が上で読み終えて
  // いるので、コールバックの中で request API を触ることはない(Next.js の `after` の制約)。
  after(() => refreshStalePlaces(supabase, refreshTargets(rows ?? [], 'map')))

  const savedPlaces: SavedPlaceMarker[] = (rows ?? []).flatMap((row) => {
    const place = row.places
    // no_thanks はクエリで除外済み。ここで narrowing して型の不変(地図に来ない)を満たす。
    if (!place || row.status === 'no_thanks') return []
    // 29 日を超えて DB が座標を消した行(店は残る)はピンにしない。表示時の取り直しが戻す。
    if (place.latitude === null || place.longitude === null) return []
    return [
      {
        id: row.id,
        googlePlaceId: place.google_place_id,
        status: row.status,
        latitude: place.latitude,
        longitude: place.longitude,
        listIds: listsOpen ? row.list_places.map((entry) => entry.list_id) : [],
      },
    ]
  })

  // 改定のお知らせ: 見ていないお知らせ付き(DB の notice)の改定が適用済みの人だけ。文は DB の行(表示言語の段落・{date} は適用の日で埋めた物)。
  // 適用の前は出ない。判定の失敗・文が無い時は「出さない」(地図を使えなくしない)。
  // 枠の文は、その改定の LP の更新情報の 1 件(news.ts の `notice` が agreement_state() の選んだ改定の行と同じ件)を、LP と同じ切り替え(`newsText`)で選ぶ。
  // 件が無い時は枠を出さない(段落だけ)。組みは `buildConsentNoticeContent`(一時リストの入口の頁と同じ関数)。時計は requestTime() だけが読む(request-time.ts)。
  const consentNotice = buildConsentNoticeContent(agreement, await getLocale(), await requestTime())

  return (
    <PinSettingsProvider value={pinSettings}>
      <MapScreen
        savedPlaces={savedPlaces}
        account={account}
        lists={lists}
        listsOpen={listsOpen}
        sharedLists={sharedLists}
        userId={user.id}
        consentNotice={consentNotice}
        languageSwitch={localeCookieWritable()}
        importOpen={placeImport.open}
      />
    </PinSettingsProvider>
  )
}
