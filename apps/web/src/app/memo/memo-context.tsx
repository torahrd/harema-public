'use client'

import { createContext, useContext } from 'react'
import type { MemoList } from '@harema/shared/memo'
import type { MemoShopKeep } from '@harema/shared/memo-shop'

/** 知らせ。文は呼ぶ側が辞書から渡す。`tail` は失敗の次の一手(薄い字)。 */
export type MemoNoteInput = { tone: 'done' | 'error'; body: string; tail?: string }

export type MemoAppValue = {
  /**
   * 今度の改定に同意した人か(店の名前などの保存・店のデータの検索・近い順・徒歩圏内だけを動かしてよいか)。
   * 偽の時に押されたら `ensureConsent()` を待ち、真になったら続ける。
   */
  open: boolean
  /** リストを使ってよい人か(偽の時は、リストの行と「＋」を出さない。真で 0 件の人と見分けるため)。 */
  listsOpen: boolean
  /** 下の帯の上に字で出す(2.6 秒で消える・押せない)。画面を閉じた後に呼んでもよい。 */
  note: (input: MemoNoteInput) => void
  /** 改定のお知らせを出し、同意したら真。出すお知らせが無い・読めない時は偽。受け口が `consent_required` を返した時にも使う。 */
  ensureConsent: () => Promise<boolean>
  /** 店とリストを読み直す(リストを作った・直した後に呼ぶ。店の保存・書き直し・削除は `onSaved`・`onChanged`・`onDeleted` が読み直す)。 */
  refresh: () => void
  /** 店の画面の、書きかけの字の控え。画面を閉じても持ち、`MemoScreens` が外れる(本人が替わる)と捨てる。 */
  shopKeep: MemoShopKeep
  /**
   * リストを作る(null)・直す画面を開く。作れたら、画面を閉じ終えてから `onCreated` を 1 回呼び、外枠が読み直す(呼ぶ側は `refresh()` を呼ばない)。
   * 戻る・消した時は `onCreated` を呼ばない。
   */
  editList: (list: MemoList | null, onCreated?: (list: MemoList) => void) => void
}

export const MemoAppContext = createContext<MemoAppValue | null>(null)

export function useMemoApp(): MemoAppValue {
  const value = useContext(MemoAppContext)
  if (value === null) throw new Error('MemoApp is missing')
  return value
}
