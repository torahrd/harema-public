'use client'

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import {
  applyTempRead,
  initTempLists,
  putTempList,
  removeTempList,
  startTempRead,
  tempAddInput,
  type MemoList,
  type MemoRow,
  type TempDraft,
  type TempDraftItem,
  type TempLists,
  type TempPlaceIds,
} from '@harema/shared/memo'
import { addTempPlaces } from '@/app/shared-list/actions'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import { discardCreateDraft, putCreateDraft, readCreateDraft } from '@/lib/shared-lists/create-draft'
import type { OwnSharedListDetail } from '@/lib/shared-lists/share-deps'
import type { TempListSummary } from '@/lib/shared-lists/summary'
import type { MemoAppValue } from '../memo-context'
import type { TempNotes } from './temp-parts'

/** 開いた一時リスト 1 つの中身と、店ごとの票。 */
export type TempOpened = {
  readonly detail: OwnSharedListDetail
  readonly counts: readonly { readonly position: number; readonly votes: number; readonly voters: readonly string[] }[]
}

export type TempState = {
  /** 作る途中・足す途中の下書き。 */
  readonly draft: TempDraft | null
  /** 手元の要約。作った・変えた答えを、頁の読み直しを待たずに写す。 */
  readonly summaries: TempLists<TempListSummary>
  /** 開いた一時リストの控え(戻った時に、読み終えるまで空にしない)。 */
  readonly opened: ReadonlyMap<string, TempOpened>
}

/**
 * メモのアプリの一時リストの、画面をまたいで持つ物。外枠が 1 つ作り、本人が替わると作り直す。
 * 下書きは sessionStorage にも置く(読み直しで残る)。保存が使えない環境では、記憶の中だけで動く。
 */
export type TempStore = {
  readonly get: () => TempState
  /** サーバの描画と、画面を受け継ぐ描画の値(下書きを読まない)。 */
  readonly getServer: () => TempState
  readonly subscribe: (listener: () => void) => () => void
  /** 下書きを置く。null は捨てる。 */
  readonly setDraft: (draft: TempDraft | null) => void
  readonly putList: (list: TempListSummary) => void
  readonly removeList: (id: string) => void
  /** 頁の読み直しを始める時に呼ぶ。 */
  readonly startRead: () => void
  /** 頁の読み直しで届いた要約を受ける。 */
  readonly receive: (lists: readonly TempListSummary[]) => void
  readonly putOpened: (opened: TempOpened) => void
}

export function createTempStore(userId: string, lists: readonly TempListSummary[]): TempStore {
  const first: TempState = { draft: null, summaries: initTempLists(lists), opened: new Map() }
  let state = first
  let read = false
  const listeners = new Set<() => void>()
  const set = (next: Partial<TempState>) => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }
  const get = () => {
    if (!read && typeof window !== 'undefined') {
      read = true
      const draft = readCreateDraft(userId)
      if (draft !== null) state = { ...state, draft }
    }
    return state
  }
  return {
    get,
    getServer: () => first,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    setDraft: (draft) => {
      if (get().draft === draft) return
      if (draft === null) discardCreateDraft()
      else putCreateDraft(userId, draft)
      set({ draft })
    },
    putList: (list) => set({ summaries: putTempList(get().summaries, list) }),
    removeList: (id) => {
      const opened = new Map(get().opened)
      opened.delete(id)
      set({ summaries: removeTempList(state.summaries, id), opened })
    },
    startRead: () => set({ summaries: startTempRead(get().summaries).state }),
    receive: (answer) => {
      const { summaries } = get()
      // 待っている読み直しが無い時(操作の答えと一緒に届いた物)は、今始めた物として受ける。
      const waiting = summaries.started > summaries.applied ? summaries : startTempRead(summaries).state
      set({ summaries: applyTempRead(waiting, waiting.started, answer) })
    },
    putOpened: (opened) => set({ opened: new Map(get().opened).set(opened.detail.id, opened) }),
  }
}

export function useTempState(store: TempStore): TempState {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer)
}

/** 開いた一時リストに入っている店の、重なりを見る番号。まだ読んでいない時は空。 */
export function placesOf(state: TempState, id: string | null): readonly TempPlaceIds[] {
  return id === null ? [] : (state.opened.get(id)?.detail.places ?? [])
}

/** 作った一時リストに店を足す。足せた(か、もう入っていた)時だけ真。失敗は、ここで知らせる。 */
export async function addToTemp(
  into: string,
  items: readonly TempDraftItem[],
  {
    store,
    shopsOpen,
    shopsGate,
    notes,
    note,
    ensureConsent,
    refresh,
  }: Pick<MemoAppValue, 'note' | 'ensureConsent' | 'refresh'> & {
    readonly store: TempStore
    readonly shopsOpen: boolean
    readonly shopsGate: boolean
    readonly notes: TempNotes
  },
): Promise<boolean> {
  const send = (names: boolean) => runAction(() => addTempPlaces(tempAddInput(into, items, names)))
  try {
    let result = await send(shopsOpen)
    if (!result.ok && result.reason === 'consent_required') {
      if (!(await ensureConsent())) return false
      result = await send(shopsGate)
    }
    if (result.ok) {
      const before = store.get().summaries.lists.find((list) => list.id === into)
      if (before !== undefined) store.putList({ ...before, placeCount: before.placeCount + result.added })
      refresh()
      note(notes.added)
      return true
    }
    if (result.reason === 'unauthenticated') leaveToLogin()
    else if (result.reason === 'gone') {
      store.removeList(into)
      refresh()
      note(notes.changeGone)
    } else note(result.reason === 'limit' ? notes.placesLimit : notes.failed)
  } catch {
    note(notes.failed)
  }
  return false
}

/** 一時リストの画面に、外枠が渡す物。 */
export type TempValue = {
  readonly store: TempStore
  readonly rows: readonly MemoRow[]
  readonly lists: readonly MemoList[]
  /** Google の候補を入れてよいか。 */
  readonly searchOpen: boolean
  /** Google の番号の無い店(店データの候補・書いた字のまま)と、名前を入れてよいか(門が開いていて、改定に同意した人)。 */
  readonly shopsOpen: boolean
  /** 門だけ(往復の途中で同意した人に使う)。 */
  readonly shopsGate: boolean
}

export const TempContext = createContext<TempValue | null>(null)

/** `canWrite` は、ペンで店を足せるか。Google の候補も番号の無い店も入れられない間は、書いても選ぶ物が出ない。 */
export function useTemp(): TempValue & { readonly state: TempState; readonly canWrite: boolean } {
  const value = useContext(TempContext)
  if (value === null) throw new Error('MemoApp is missing')
  return { ...value, state: useTempState(value.store), canWrite: value.searchOpen || value.shopsOpen }
}

/** 別のタブやアプリから戻って、頁がまた見えた時に走らせる(その間に、票が入る・別の画面で変わることがある)。 */
export function useTabBack(run: () => void): void {
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'visible') run()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [run])
}
