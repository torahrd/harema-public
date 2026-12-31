import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import type { ImportSharedListDeps } from './import-core'
import type { OwnerDeps } from './owner-core'
import type { SharedListDeps } from './share-core'
import { toSharedListsState, type SharedListsState, type TempListSummary } from './summary'
import type { VoteDbOutcome, VoteDeps } from './vote-core'

/**
 * `share-core.ts`・`owner-core.ts`・`vote-core.ts`・`import-core.ts` の DB の依存の実体と、一時リストの入口の判定・作った人の読み。
 * 作った人の側は、要求ごとに作った client(`createUserSupabase()`・RLS の下)を受け取る。投票は cookie を読まない anon の client
 * (`createAnonSupabase()`)を受け取る。どちらも module scope に置かない。ニックネームをログに出さない(この中に `console` を使わない)。
 * `userId` は核が検証済みの利用者から呼び出しごとに渡す物を `.eq('user_id', userId)` に写すだけ(止める時)。
 * RPC の引数に利用者の ID を入れない(持ち主は DB が JWT の `sub` から決める)。admin client は使わない。Google は呼ばない。
 */
const ABORT_AFTER_MS = 5_000

const timeout = () => AbortSignal.timeout(ABORT_AFTER_MS)

export function createSharedListDeps(supabase: SupabaseClient<Database>): SharedListDeps {
  return {
    createSharedList: async ({ name, days, items }) => {
      // 親と店の行は DB の関数が 1 つのトランザクションで作る。token と期限は DB が決める(日数だけを送る)。
      const { data, error } = await supabase
        .rpc('create_shared_list', {
          p_name: name,
          p_days: days,
          p_items: items,
        })
        .abortSignal(timeout())
      // DB の答えが届かなかった時(時間切れ・通信の失敗)の `code` は空の字。作れているかもしれないので、ほかの失敗と分ける。
      if (error) return { ok: false, code: error.code === '' ? null : (error.code ?? null) }
      const row = Array.isArray(data) ? data[0] : undefined
      if (
        row === undefined ||
        typeof row.id !== 'string' ||
        typeof row.token !== 'string' ||
        typeof row.expires_at !== 'string'
      ) {
        return { ok: false, code: null }
      }
      return { ok: true, row: { id: row.id, token: row.token, expires_at: row.expires_at } }
    },
    deleteSharedList: async ({ userId, sharedListId }) => {
      const { error } = await supabase
        .from('shared_lists')
        .delete()
        .eq('id', sharedListId)
        .eq('user_id', userId)
        .abortSignal(timeout())
      return { ok: error === null }
    },
  }
}

/** 作った人の期限・メモ・票の数・店を入れる・外す(RLS の下。`userId` は使わない)。 */
export function createOwnerDeps(supabase: SupabaseClient<Database>): OwnerDeps {
  return {
    setExpiry: async ({ sharedListId, days }) => {
      const { data, error } = await supabase
        .rpc('set_shared_list_expiry', { p_shared_list_id: sharedListId, p_days: days })
        .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
      if (typeof data !== 'string') return { ok: false, code: null }
      return { ok: true, expiresAt: data }
    },
    updateMemo: async ({ sharedListId, position, memo }) => {
      const { data, error } = await supabase
        .from('shared_list_places')
        .update({ memo })
        .eq('shared_list_id', sharedListId)
        .eq('position', position)
        .select('position')
        .abortSignal(timeout())
      if (error) return { ok: false }
      return { ok: true, found: data.length > 0 }
    },
    voteCounts: async ({ sharedListId }) => await readVoteCounts(supabase, sharedListId),
    readPlaces: async ({ sharedListId }) => {
      const list = await supabase
        .from('shared_lists')
        .select('id')
        .eq('id', sharedListId)
        .abortSignal(timeout())
        .maybeSingle()
      if (list.error) return { ok: false }
      if (!list.data) return { ok: true, found: false, places: [] }
      const places = await supabase
        .from('shared_list_places')
        .select('position, saved_place_id, place_id, shop_id, shop_name, area, saved_places(place_id, shop_id)')
        .eq('shared_list_id', sharedListId)
        .order('position')
        .abortSignal(timeout())
      if (places.error) return { ok: false }
      return {
        ok: true,
        found: true,
        places: places.data.map((row) => ({
          position: row.position,
          savedPlaceId: row.saved_place_id,
          // 行を入れた後に保存した店へ番号が付くことがあるので、保存した店の今の番号も見る。
          placeId: row.place_id ?? row.saved_places?.place_id ?? null,
          shopId: row.shop_id ?? row.saved_places?.shop_id ?? null,
          shopName: row.shop_name,
          area: row.area,
        })),
      }
    },
    readSavedPlaceRefs: async ({ savedPlaceIds }) => {
      // 自分の保存した店だけ返る(RLS)。番号は重なりを除くためだけに使う
      const { data, error } = await supabase
        .from('saved_places')
        .select('id, place_id, shop_id')
        .in('id', savedPlaceIds)
        .abortSignal(timeout())
      if (error) return { ok: false }
      return {
        ok: true,
        refs: data.map((row) => ({ savedPlaceId: row.id, placeId: row.place_id, shopId: row.shop_id })),
      }
    },
    insertPlaces: async ({ sharedListId, rows }) => {
      const { data, error } = await supabase
        .from('shared_list_places')
        .insert(rows.map(({ position, place }) => ({ shared_list_id: sharedListId, position, ...place })))
        .select('position')
        .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
      return { ok: true, added: data.length }
    },
    readSavedMemos: async ({ savedPlaceIds }) => {
      const { data, error } = await supabase
        .from('saved_places')
        .select('id, memo')
        .in('id', savedPlaceIds)
        .abortSignal(timeout())
      if (error) return { ok: false }
      const memos: { savedPlaceId: string; memo: string }[] = []
      for (const row of data) {
        if (typeof row.memo === 'string' && row.memo.trim() !== '') memos.push({ savedPlaceId: row.id, memo: row.memo })
      }
      return { ok: true, memos }
    },
    deletePlace: async ({ sharedListId, position }) => {
      const { data, error } = await supabase
        .from('shared_list_places')
        .delete()
        .eq('shared_list_id', sharedListId)
        .eq('position', position)
        .select('position')
        .abortSignal(timeout())
      if (error) return { ok: false }
      return { ok: true, found: data.length > 0 }
    },
  }
}

const VOTE_OUTCOMES: readonly VoteDbOutcome[] = [
  'cast',
  'changed',
  'unchanged',
  'cancelled',
  'taken',
  'missing',
  'no_place',
  'place_changed',
]

/**
 * 投票(ログインなし)。anon の client で `shared_list_vote_status`(前に投票したかの判定)・`shared_list_vote_row`(投票・変更)・`shared_list_vote`(取り消し)を呼ぶ。
 * 引数は token・ニックネーム・操作と、投票・変更では画面に出していた店の行の id だけ(利用者の ID・時刻は送らない)。形の違う戻りは `code: null` の失敗(核が `failed` にする)。
 */
export function createVoteDeps(anon: SupabaseClient<Database>): VoteDeps {
  return {
    status: async ({ token, nickname }) => {
      const { data, error } = await anon
        .rpc('shared_list_vote_status', { p_token: token, p_nickname: nickname })
        .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
      const row = Array.isArray(data) ? data[0] : undefined
      if (row === undefined) return { ok: false, code: null }
      if (row.state === 'new' || row.state === 'full') return { ok: true, state: row.state }
      if (row.state === 'voted' && typeof row.position === 'number') {
        return { ok: true, state: 'voted', position: row.position }
      }
      return { ok: false, code: null }
    },
    vote: async ({ token, nickname, action, rowId }) => {
      const { data, error } =
        rowId === null
          ? await anon
              .rpc('shared_list_vote', { p_token: token, p_nickname: nickname, p_action: action })
              .abortSignal(timeout())
          : await anon
              .rpc('shared_list_vote_row', { p_token: token, p_nickname: nickname, p_action: action, p_row: rowId })
              .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
      const outcome = VOTE_OUTCOMES.find((candidate) => candidate === data)
      if (outcome === undefined) return { ok: false, code: null }
      return { ok: true, outcome }
    },
  }
}

export function createImportSharedListDeps(supabase: SupabaseClient<Database>): ImportSharedListDeps {
  return {
    importSharedList: async ({ token }) => {
      const { data, error } = await supabase
        .rpc('import_shared_list', { p_token: token })
        .abortSignal(timeout())
      if (error !== null) {
        if (error.code === 'P0002') return { ok: false, reason: 'unavailable' }
        return { ok: false, reason: error.code === '42501' && error.message === 'consent_required' ? 'consent_required' : 'failed' }
      }
      const row = Array.isArray(data) ? data[0] : undefined
      if (row === undefined || typeof row.added !== 'number' || typeof row.already !== 'number') {
        return { ok: false, reason: 'failed' }
      }
      return { ok: true, added: row.added, already: row.already }
    },
  }
}

/** 一時リストの入口を出してよいか(DB の `shared_lists_open()`)。失敗・拒否・形の違いは false(閉じる側)。投げない。 */
export async function readSharedListsOpen(client: Pick<SupabaseClient<Database>, 'rpc'>): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('shared_lists_open').abortSignal(timeout())
    return error === null && data === true
  } catch {
    return false
  }
}

/**
 * 保存していない店を入れる入口(共有の保存のシートの「一時リストに入れる」・一時リストに書く時の Google の候補)を
 * 出してよいか(DB の `shared_lists_search_open()`。規約 3・ポリシー 6 が適用済みの時だけ真。本人の同意は見ない)。
 * 失敗・拒否・形の違いは false(閉じる側)。投げない。web と iPhone は同じ門で出す(適用の日時ちょうどに開く)。
 */
export async function readSharedListsSearchOpen(client: Pick<SupabaseClient<Database>, 'rpc'>): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('shared_lists_search_open').abortSignal(timeout())
    return error === null && data === true
  } catch {
    return false
  }
}

/**
 * Google の番号の無い店を一時リストに入れてよい時期か(DB の `shared_lists_shops_open()`。次の改定が適用済みの時だけ真。本人の同意は見ない)。
 * 失敗・拒否・形の違いは false(閉じる側)。投げない。
 */
async function readSharedListsShopsOpen(client: Pick<SupabaseClient<Database>, 'rpc'>): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('shared_lists_shops_open').abortSignal(timeout())
    return error === null && data === true
  } catch {
    return false
  }
}

/** 店ごとの票の数と投票者のニックネーム(`shared_list_vote_counts`)。失敗は `ok: false`。投げない。持ち主でない・門が閉じている時は空の配列。 */
export async function readVoteCounts(
  supabase: Pick<SupabaseClient<Database>, 'rpc'>,
  sharedListId: string,
): Promise<{ ok: true; counts: { position: number; votes: number; voters: string[] }[] } | { ok: false }> {
  try {
    const { data, error } = await supabase
      .rpc('shared_list_vote_counts', { p_shared_list_id: sharedListId })
      .abortSignal(timeout())
    if (error || !Array.isArray(data)) return { ok: false }
    const counts: { position: number; votes: number; voters: string[] }[] = []
    for (const row of data) {
      if (
        typeof row.position !== 'number' ||
        typeof row.votes !== 'number' ||
        !Array.isArray(row.voters) ||
        !row.voters.every((name: unknown) => typeof name === 'string')
      ) {
        return { ok: false }
      }
      counts.push({ position: row.position, votes: row.votes, voters: row.voters })
    }
    return { ok: true, counts }
  } catch {
    return { ok: false }
  }
}

/** 自分の一時リストの 1 行(店の数と期限)。 */
export type OwnSharedList = {
  id: string
  name: string
  token: string
  /** ISO 8601。 */
  expiresAt: string
  /** 期限の変え方の文(「作成日時から数えて最長 90 日」)に使う。 */
  createdAt: string
  placeCount: number
}

/** 自分の一時リスト(期限の残る物・作った順)。失敗は null。投げない。 */
export async function readOwnSharedLists(supabase: SupabaseClient<Database>): Promise<OwnSharedList[] | null> {
  try {
    const { data, error } = await supabase
      .from('shared_lists')
      .select('id, name, token, expires_at, created_at, shared_list_places(count)')
      .order('created_at', { ascending: true })
      .abortSignal(timeout())
    if (error) return null
    return data.map((row) => ({
      id: row.id,
      name: row.name,
      token: row.token,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      placeCount: row.shared_list_places[0]?.count ?? 0,
    }))
  } catch {
    return null
  }
}

/**
 * 一時リストの入口の状態(`/saved`・`/map`・`/import` の頁が読む)。リストの画面が閉じている(`listsOpen` が偽)・一時リストの門
 * (`shared_lists_open()`)が閉じている・自分の一時リストの読みの失敗は `open: false`(入口を出さない)。投げない。
 * 開いている時は、この単位で足す入口の門(`shared_lists_search_open()`)を `searchOpen` に持つ(失敗は false。今の画面のまま)。
 */
export async function readSharedListsState(
  supabase: SupabaseClient<Database>,
  listsOpen: boolean,
): Promise<SharedListsState> {
  if (!listsOpen || !(await readSharedListsOpen(supabase))) return { open: false }
  const [own, searchOpen] = await Promise.all([readOwnSharedLists(supabase), readSharedListsSearchOpen(supabase)])
  return toSharedListsState(true, own, searchOpen)
}

/** メモのアプリの一時リスト。`open` が偽の間は入口を出さない。 */
export type TempListsState = {
  open: boolean
  /** Google の候補を入れてよいか(`shared_lists_search_open()`)。 */
  searchOpen: boolean
  /** Google の番号の無い店を入れてよい時期か(`shared_lists_shops_open()`)。 */
  shopsOpen: boolean
  lists: readonly TempListSummary[]
}

const TEMP_LISTS_CLOSED: TempListsState = { open: false, searchOpen: false, shopsOpen: false, lists: [] }

/** 自分の一時リストの要約(id・名前・期限・店の数・票の数)。失敗は null。投げない。 */
export async function readTempListSummaries(supabase: SupabaseClient<Database>): Promise<TempListSummary[] | null> {
  const own = await readOwnSharedLists(supabase)
  if (own === null) return null
  return await Promise.all(
    own.map(async ({ id, name, placeCount, expiresAt, createdAt }) => {
      const counted = await readVoteCounts(supabase, id)
      const votes = counted.ok ? counted.counts.reduce((sum, count) => sum + count.votes, 0) : 0
      return { id, name, placeCount, expiresAt, createdAt, votes }
    }),
  )
}

/** `/memo` の頁が読む、一時リストの要約と門。門が閉じている・読みの失敗は `open: false`。投げない。 */
export async function readTempListsState(supabase: SupabaseClient<Database>, listsOpen: boolean): Promise<TempListsState> {
  if (!listsOpen || !(await readSharedListsOpen(supabase))) return TEMP_LISTS_CLOSED
  const [lists, searchOpen, shopsOpen] = await Promise.all([
    readTempListSummaries(supabase),
    readSharedListsSearchOpen(supabase),
    readSharedListsShopsOpen(supabase),
  ])
  return lists === null ? TEMP_LISTS_CLOSED : { open: true, searchOpen, shopsOpen, lists }
}

export type OwnSharedListPlace = {
  position: number
  /** このリスト専用のメモ(無ければ null)。 */
  memo: string | null
  /** 保存した店から入れた行だけ(保存していない店の行は null。`saved_places` に行が無い)。 */
  savedPlaceId: string | null
  /** 名前の無い店の名前を今の一覧と同じ読み方で引く時の鍵。番号の無い店は null。 */
  googlePlaceId: string | null
  /** 店データの番号(重なりを見るためだけ)。 */
  shopDataId: string | null
  /** 保存した店は本人の値・保存していない店は行の値。 */
  shopName: string | null
  genre: string | null
  area: string | null
  /** 保存した店の普段のメモ(メモのシートの灰色の字と「このメモを使う」。無ければ null)。作った人の画面にだけ渡す(見る画面には渡さない)。 */
  savedMemo: string | null
}

export type OwnSharedListDetail = OwnSharedList & { places: OwnSharedListPlace[] }

/**
 * 自分の一時リスト 1 つの詳細(店は位置の順)。**期限の残る自分の行だけ**(無い・期限切れ・持ち主でない → `detail: null`)。
 * 失敗は `ok: false`。投げない。票の数は `readVoteCounts` で別に読む。
 */
export async function readOwnSharedListDetail(
  supabase: SupabaseClient<Database>,
  sharedListId: string,
): Promise<{ ok: true; detail: OwnSharedListDetail | null } | { ok: false }> {
  try {
    const { data, error } = await supabase
      .from('shared_lists')
      .select(
        'id, name, token, expires_at, created_at, shared_list_places(position, memo, saved_place_id, place_id, shop_id, shop_name, genre, area, saved_places(memo, place_id, shop_id, shop_name, genre, area))',
      )
      .eq('id', sharedListId)
      .abortSignal(timeout())
      .maybeSingle()
    if (error) return { ok: false }
    if (!data) return { ok: true, detail: null }
    // `saved_places` は computed relationship(保存した店の行は本物の行・保存していない店の行は作った 1 行)。
    const rows = data.shared_list_places.map((row) => {
      const saved = row.saved_place_id === null ? null : row.saved_places
      return { row, saved, placeId: row.place_id ?? saved?.place_id ?? null }
    })
    const placeIds = [...new Set(rows.flatMap(({ placeId }) => (placeId === null ? [] : [placeId])))]
    const googleIds = new Map<string, string>()
    if (placeIds.length > 0) {
      const found = await supabase.from('places').select('id, google_place_id').in('id', placeIds).abortSignal(timeout())
      if (found.error) return { ok: false }
      for (const place of found.data) googleIds.set(place.id, place.google_place_id)
    }
    const places: OwnSharedListPlace[] = rows.map(({ row, saved, placeId }) => {
      const shopId = row.shop_id ?? saved?.shop_id ?? null
      const shown = saved ?? row
      return {
        position: row.position,
        memo: row.memo,
        savedPlaceId: row.saved_place_id,
        googlePlaceId: placeId === null ? null : (googleIds.get(placeId) ?? null),
        shopDataId: shopId === null ? null : String(shopId),
        shopName: shown.shop_name,
        genre: shown.genre,
        area: shown.area,
        savedMemo: typeof saved?.memo === 'string' && saved.memo.trim() !== '' ? saved.memo : null,
      }
    })
    places.sort((a, b) => a.position - b.position)
    return {
      ok: true,
      detail: {
        id: data.id,
        name: data.name,
        token: data.token,
        expiresAt: data.expires_at,
        createdAt: data.created_at,
        placeCount: places.length,
        places,
      },
    }
  } catch {
    return { ok: false }
  }
}
