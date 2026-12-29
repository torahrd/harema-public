import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@harema/supabase/types'
import type { ImportSharedListDeps } from './import-core'
import type { OwnerDeps } from './owner-core'
import type { SharedListDeps } from './share-core'
import { toSharedListsState, type SharedListsState } from './summary'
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
          // 保存した店は { saved_place_id, memo }・保存していない店は { place_id, memo }(places.id。核が実在を確かめた後の値)
          p_items: items.map((item) =>
            item.kind === 'saved'
              ? { saved_place_id: item.savedPlaceId, memo: item.memo }
              : { place_id: item.placeId, memo: item.memo },
          ),
        })
        .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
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
        .select('position, saved_place_id, place_id')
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
          placeId: row.place_id,
        })),
      }
    },
    readSavedPlaceRefs: async ({ savedPlaceIds }) => {
      // 自分の保存した店だけ返る(RLS)。places.id は重なりを除くためだけに使う
      const { data, error } = await supabase
        .from('saved_places')
        .select('id, place_id')
        .in('id', savedPlaceIds)
        .abortSignal(timeout())
      if (error) return { ok: false }
      // Google と結べていない店(place_id が null)は一時リストに入れられないので落とす
      return {
        ok: true,
        refs: data.flatMap((row) => (row.place_id === null ? [] : [{ savedPlaceId: row.id, placeId: row.place_id }])),
      }
    },
    insertPlaces: async ({ sharedListId, rows }) => {
      const { error } = await supabase
        .from('shared_list_places')
        .insert(
          rows.map((row) => ({
            shared_list_id: sharedListId,
            position: row.position,
            saved_place_id: row.savedPlaceId,
            // 保存した店の行は保存した店の place_id(DB のトリガーが同じ値で上書きする)。保存していない店の行は核が確かめた places.id
            place_id: row.placeId,
          })),
        )
        .abortSignal(timeout())
      if (error) return { ok: false, code: error.code ?? null }
      return { ok: true }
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
 * 投票(ログインなし)。anon の client で `shared_list_vote_status`(「次へ」の判定)と `shared_list_vote`(投票・変更・取り消し)を呼ぶ。
 * 引数は token・ニックネーム・操作と、cast・change では店の位置と画面に出していた店の印(`p_google_place_id`)だけ(利用者の ID・時刻は送らない)。
 * cast・change は 5 引数の関数、cancel は位置も印も使わないので 4 引数の関数(引数 3 つ)を呼ぶ。形の違う戻りは `code: null` の失敗(核が `failed` にする)。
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
    vote: async ({ token, nickname, action, position, googlePlaceId }) => {
      const { data, error } =
        position === null || googlePlaceId === null
          ? await anon
              .rpc('shared_list_vote', { p_token: token, p_nickname: nickname, p_action: action })
              .abortSignal(timeout())
          : await anon
              .rpc('shared_list_vote', {
                p_token: token,
                p_nickname: nickname,
                p_action: action,
                p_position: position,
                p_google_place_id: googlePlaceId,
              })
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
      if (error !== null) return { ok: false, unavailable: error.code === 'P0002' }
      const row = Array.isArray(data) ? data[0] : undefined
      if (row === undefined || typeof row.added !== 'number' || typeof row.already !== 'number') {
        return { ok: false, unavailable: false }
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
 * この単位で足す入口(「+ 一時リストを作成する」の行・作成するシートと詳細の 2 行・保存した店の一覧の下書きの帯・「一時リストに入れる」)を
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

/** 「リスト」の画面の一時リストの段・「リストに入れる」のシートの段の 1 行(店の数と期限)。 */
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
 * 一時リストの入口の状態(`/saved`・`/lists` の頁が読む)。リストの画面が閉じている(`listsOpen` が偽)・一時リストの門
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

export type OwnSharedListPlace = {
  position: number
  /** このリスト専用のメモ(無ければ null)。 */
  memo: string | null
  /** 保存した店から入れた行だけ(保存していない店の行は null。`saved_places` に行が無い)。 */
  savedPlaceId: string | null
  /** 店の名前を今の一覧と同じ読み方(Place Details)で引く時の鍵。 */
  googlePlaceId: string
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
        'id, name, token, expires_at, created_at, shared_list_places(position, memo, saved_place_id, places(google_place_id), saved_places(memo))',
      )
      .eq('id', sharedListId)
      .abortSignal(timeout())
      .maybeSingle()
    if (error) return { ok: false }
    if (!data) return { ok: true, detail: null }
    const places: OwnSharedListPlace[] = []
    for (const row of data.shared_list_places) {
      // 店の鍵は行の place_id(保存した店も保存していない店も同じ)から読む。保存した店のメモは computed relationship `saved_places`
      // (保存した店の行は本物の行・保存していない店の行は作った 1 行で memo は null)から読む
      const googlePlaceId = row.places?.google_place_id
      if (typeof googlePlaceId !== 'string') return { ok: false }
      const savedMemo = row.saved_places?.memo
      places.push({
        position: row.position,
        memo: row.memo,
        savedPlaceId: row.saved_place_id,
        googlePlaceId,
        savedMemo: typeof savedMemo === 'string' && savedMemo.trim() !== '' ? savedMemo : null,
      })
    }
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
