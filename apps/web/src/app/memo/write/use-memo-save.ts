'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { saveInputFromDraft, type MemoDraft, type MemoDraftEdits, type MemoSaveInput } from '@harema/shared/memo'
import type { SaveMemoShopInput, SaveMemoShopResult } from '@harema/shared/validations'
import { asLines } from '@/i18n/lines'
import { runAction } from '@/lib/action-hold'
import { leaveToLogin } from '@/lib/session-ended'
import { useMemoApp } from '../memo-context'
import { editsShopFields, saveOutcome } from './write-core'
import { forgetSave, hasConsented, markConsented, saveIdFor, sessionOf } from './write-session'

export type SaveMemoShop = (input: SaveMemoShopInput) => Promise<SaveMemoShopResult>

/** ログインが切れていた時の行き先。 */
export function useToLogin(): () => void {
  return useCallback(() => leaveToLogin(), [])
}

/** `quiet` = 失敗を知らせずに止めた(同意しなかった・ログインへ移る・外れた)。 */
export type StoreResult = 'saved' | 'failed' | 'quiet'

export type MemoSave = {
  /** 押した物(`hold` の `at`)。null でない間は、ほかの操作を受けない。 */
  held: string | null
  /** `held` を、描き直しを待たずに読む(続けて 2 回押した時)。 */
  isHeld: () => boolean
  /** 印を立てて `work` を行う。真を返すと、部品が外れるまで印を下ろさない(保存できた)。もう立っている時は何もしない。 */
  hold: (at: string, work: () => Promise<boolean>) => Promise<void>
  /** もう外れたか(待っている間に、ブラウザの「戻る」で外れる)。 */
  isGone: () => boolean
  /** 店の名前・ジャンル・場所を書いてよいか(改定に同意した人)。 */
  writable: boolean
  /** 改定のお知らせを出し、同意したら真(外れた後は偽)。 */
  askConsent: () => Promise<boolean>
  /** 保存する。`hold` の中で呼ぶ。保存できたら `onSaved` を呼ぶ。 */
  store: (draft: MemoDraft, edits?: MemoDraftEdits) => Promise<StoreResult>
}

/** 書く行と保存の前の詳細の、保存と同意の扱い。 */
export function useMemoSave({ save, onSaved }: { save: SaveMemoShop; onSaved: (id: string) => void }): MemoSave {
  const { open, note, ensureConsent, refresh, shopKeep } = useMemoApp()
  const session = sessionOf(shopKeep)
  const common = useTranslations('web.common')
  const toLogin = useToLogin()
  const [held, setHeld] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(() => hasConsented(session))
  const heldRef = useRef(false)
  const goneRef = useRef(false)
  useLayoutEffect(() => {
    goneRef.current = false
    return () => {
      goneRef.current = true
    }
  }, [])

  const isHeld = useCallback(() => heldRef.current, [])
  const isGone = useCallback(() => goneRef.current, [])
  const hold = useCallback(async (at: string, work: () => Promise<boolean>) => {
    if (heldRef.current) return
    heldRef.current = true
    setHeld(at)
    let keep = false
    try {
      keep = await work()
    } finally {
      if (!keep) {
        heldRef.current = false
        setHeld(null)
      }
    }
  }, [])

  const askConsent = useCallback(async () => {
    if (!(await ensureConsent())) return false
    markConsented(session)
    setAgreed(true)
    return !goneRef.current
  }, [ensureConsent, session])

  const send = useCallback(
    async (input: MemoSaveInput): Promise<{ result: SaveMemoShopResult; written: boolean }> => {
      const saveId = saveIdFor(session, input)
      const written = Boolean(input.memo?.trim() || input.sourceText?.trim())
      let result: SaveMemoShopResult
      try {
        result = await runAction(() => save({ ...input, saveId }))
      } catch {
        result = { ok: false, reason: 'failed' }
      }
      // 外れた後は消さない。保存できた事が見えずに押し直した時、同じ番号で送って 2 行にしないため。
      if (saveOutcome(result, written) === 'saved' && !goneRef.current) forgetSave(session, saveId)
      return { result, written }
    },
    [save, session],
  )

  const store = useCallback(
    async (draft: MemoDraft, edits: MemoDraftEdits = {}): Promise<StoreResult> => {
      const shopFields = open || hasConsented(session)
      // 書き直した店の名前・ジャンル・場所を、黙って落とさない。
      let input = !shopFields && editsShopFields(edits) ? null : saveInputFromDraft(draft, edits, { shopFields })
      const asked = input === null
      if (input === null) {
        if (!(await askConsent())) return 'quiet'
        input = saveInputFromDraft(draft, edits)
      }
      let { result, written } = await send(input)
      let outcome = saveOutcome(result, written)
      // 聞くのは、1 回の保存で 1 度だけ。
      if (outcome === 'consent' && !asked && !goneRef.current) {
        if (!(await askConsent())) return 'quiet'
        ;({ result, written } = await send(saveInputFromDraft(draft, edits)))
        outcome = saveOutcome(result, written)
      }
      if (outcome === 'saved' && 'id' in result) {
        onSaved(result.id)
        return 'saved'
      }
      if (outcome === 'login') {
        toLogin()
        return 'quiet'
      }
      const [body = '', tail = ''] = asLines(common.raw('errorTryLater'))
      note({ tone: 'error', body, tail })
      if (outcome === 'kept') refresh()
      return 'failed'
    },
    [open, session, askConsent, send, onSaved, toLogin, common, note, refresh],
  )

  return { held, isHeld, hold, isGone, writable: open || agreed, askConsent, store }
}
