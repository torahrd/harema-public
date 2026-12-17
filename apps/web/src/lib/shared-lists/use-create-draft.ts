'use client'

import { useMemo, useSyncExternalStore } from 'react'
import type { CreateDraft } from '@harema/shared/validations'
import { parseCreateDraft, readCreateDraftRaw } from './create-draft'

/**
 * 下書きを画面の描画の中で読む(捨てない・書かない)。サーバの描画と最初の描画は null(sessionStorage が無いので)で、その後に保存してある物を読む
 * (描画が食い違わない)。描画のたびに保存の中身を読み直すので、`putCreateDraft` の後の描画で新しい物が見える。
 */
const subscribeNever = () => () => {}
const serverRaw = () => null

export function useCreateDraft(userId: string): CreateDraft | null {
  const raw = useSyncExternalStore(subscribeNever, () => readCreateDraftRaw(), serverRaw)
  return useMemo(() => parseCreateDraft(raw, userId), [raw, userId])
}

/** 最初の描画の後で true(サーバの描画と食い違わせずに、画面だけの物を出すため)。 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  )
}
