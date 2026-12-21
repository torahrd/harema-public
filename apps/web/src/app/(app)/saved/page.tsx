import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getLocale } from 'next-intl/server'
import {
  SAVED_PLACE_STATUSES,
  type SavedPlaceStatus,
} from '@harema/shared/constants'
import { savedPlaceStatusSchema } from '@harema/shared/validations'
import { refreshStalePlaces } from '@/lib/places/refresh-stale'
import { refreshTargets } from '@/lib/places/refresh-stale-core'
import { createUserSupabase, getVerifiedUser } from '@/lib/auth/session'
import { SessionEndedRedirect } from '@/app/login/session-ended-redirect'
import { requestTime } from '@/app/_public/request-time'
import { readAgreementState } from '@/lib/auth/consent-notice'
import { buildConsentNoticeContent } from '@/lib/auth/consent-notice-content'
import { readListsWithMembers } from '@/lib/lists/list-read'
import { PinSettingsProvider } from '@/lib/pin-settings/context'
import { readPinSettings } from '@/lib/pin-settings/read'
import { parsePickParam } from '@/lib/shared-lists/draft-flow'
import { readSharedListsState } from '@/lib/shared-lists/share-deps'
import { toListPosition } from '@/app/saved/list-map-layout'
import { SavedListScreen } from '@/app/saved/saved-list-screen'
import type { SavedListCounts, SavedListRow } from '@/app/saved/types'

/**
 * 既定タブは 1 つ目の状態(spec §6.3)。状態値のリテラルを再宣言しないので、生成 enum
 * (DB の saved_place_status)の先頭から取る —— design D-3 のタブの並びと同じ順序。
 */
const DEFAULT_STATUS: SavedPlaceStatus = SAVED_PLACE_STATUSES[0]

type SavedPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** 3 状態の件数を 1 度の走査で数える。追加クエリを撃たない(spec §4.2 に「件数」の行は無い)。 */
function countByStatus(rows: readonly { status: SavedPlaceStatus }[]): SavedListCounts {
  const tally = new Map<SavedPlaceStatus, number>()
  for (const row of rows) {
    tally.set(row.status, (tally.get(row.status) ?? 0) + 1)
  }
  const [first, second, third] = SAVED_PLACE_STATUSES
  return {
    [first]: tally.get(first) ?? 0,
    [second]: tally.get(second) ?? 0,
    [third]: tally.get(third) ?? 0,
  }
}

// ログインの無い要求は 200 の中身の無い頁(`SessionEndedRedirect`)を返すので、検索に載せない(単位 web-session-notice)。
export const metadata: Metadata = { robots: { index: false } }

/**
 * 保存した店の一覧(⑤・Server Component)。map/page.tsx の鏡像でガードし(getVerifiedUser() で認証・
 * spec §11.1-4 / profiles 未作成 → /onboarding)、保存行を 1 クエリで取って client へ渡す。
 *
 * 本 WP は読み取りのみ。表示用の店名・住所は**サーバでは取らない** —— クライアント側で、
 * 画面に見えた行だけメモリキャッシュ経由で取る(spec §4.3・ユーザー裁定 2026-08-12)。
 * 座標は一覧の地図のピンのために select する(/map と同じ列の名前。自分の行だけ client へ渡す)。
 * 地図画面は もういい を select しないので、もういいの座標の 30 日の取り直し(spec §4.3)は
 * ここで、もういいの行だけを応答の後に走らせる(行きたい・また行きたいは /map の担当)。
 */
export default async function SavedPage({ searchParams }: SavedPageProps) {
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

  // 不正値・欠落は既定タブに落とす(エラー画面にしない)。検証は共有スキーマで行う。
  const params = await searchParams
  const requestedStatus = savedPlaceStatusSchema.safeParse(params.status)
  const initialStatus = requestedStatus.success ? requestedStatus.data : DEFAULT_STATUS

  // 3 タブ分を 1 度に取る(タブ切替でサーバへ戻らない)。user_id の明示フィルタは書かない ——
  // own-only RLS が境界を担保する(map/page.tsx と同じ前例)。
  const { data: rows, error } = await supabase
    .from('saved_places')
    .select('id, status, created_at, places(google_place_id, latitude, longitude, cached_at)')
    .order('created_at', { ascending: false })
  // 取得失敗を「保存 0 件の正常画面」に化けさせない。error boundary に拾わせる。
  if (error) {
    throw error
  }

  // リストは、ポリシー 4 回目の改定に同意した人(DB の agreement_state() の lists_open)にだけ読む・出す。失敗は閉じる側。
  const agreement = await readAgreementState(supabase)
  const listsOpen = agreement.listsOpen

  // 自分のリストの全行と、店ごとの所属(失敗は投げる)。閉じている間は読まない。
  const { lists, membership } = listsOpen
    ? await readListsWithMembers(supabase)
    : { lists: [], membership: new Map<string, string[]>() }

  // ピンの色とリストの分け方の設定(失敗は閉じる側 = 既定のピン・アイコンのモード)。
  const pinSettings = await readPinSettings(supabase)

  // 一時リスト(リンクで共有するリスト)の入口。`shared_lists_open()` が真の人にだけ、今ある自分の一時リストを読む。
  // 偽・読みの失敗は入口を出さない(閉じる側)。
  const sharedLists = await readSharedListsState(supabase, listsOpen)

  // 選ぶ形の印(`?pick=create|add`。「リスト」の画面・詳細の「+ 保存した店から選ぶ」が付ける)。新しい入口の門(`searchOpen`)が偽の人には無いものとして扱う。
  const initialPick = sharedLists.open && sharedLists.searchOpen ? parsePickParam(params.pick) : null

  // 改定のお知らせ(同意の取り直し)の中身。保存していない店を含めて作る時に、画面が先に出す(出さない人は null)。
  const consentNotice = buildConsentNoticeContent(agreement, await getLocale(), await requestTime())

  // 29 日を超えた(座標が消えた)もういいの行を取り直す(Google の規約の 30 日・place-refresh #39)。応答を送出した後に走らせる。
  // cookies() は上で読み終えている(Next.js の `after` の制約)。
  after(() => refreshStalePlaces(supabase, refreshTargets(rows ?? [], 'saved')))

  const savedRows: SavedListRow[] = (rows ?? []).flatMap((row) => {
    const place = row.places
    if (!place) return []
    return [
      {
        id: row.id,
        status: row.status,
        googlePlaceId: place.google_place_id,
        position: toListPosition(row.status, place.latitude, place.longitude),
        listIds: membership.get(row.id) ?? [],
      },
    ]
  })

  return (
    <PinSettingsProvider value={pinSettings}>
      <SavedListScreen
        rows={savedRows}
        // 件数は DB の行そのものから数える(join の防御で落ちた行があっても真値を出す)。
        counts={countByStatus(rows ?? [])}
        initialStatus={initialStatus}
        lists={lists}
        listsOpen={listsOpen}
        sharedLists={sharedLists}
        userId={user.id}
        consentNotice={consentNotice}
        initialPick={initialPick}
      />
    </PinSettingsProvider>
  )
}
