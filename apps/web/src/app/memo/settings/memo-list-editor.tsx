'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { cutListName, listSaveInput, startListEdit, type MemoList } from '@harema/shared/memo'
import { PIN_SWATCHES } from '@harema/shared/pin-colors'
import { runAction } from '@/lib/action-hold'
import { usePinSettings } from '@/lib/pin-settings/context'
import { leaveToLogin } from '@/lib/session-ended'
import { useMemoApp } from '../memo-context'
import { createMemoList, deleteMemoList, updateMemoList } from '../memo-list-actions'
import { MemoLine, lineColorStyle } from '../ui/memo-line'
import { MemoStroke } from '../ui/memo-stroke'

/**
 * リストを作る(`list` = null)・直す・消す画面。閉じる事と読み直しは外枠が行う。戻ると、書いた物は捨てる。
 * 消す時は確かめの窓を出さない(モックのとおり。店は消えない)。
 */
export function MemoListEditor({
  list,
  lists,
  onBack,
  onSaved,
  onDeleted,
}: {
  list: MemoList | null
  lists: readonly MemoList[]
  onBack: () => void
  /** 保存が通った。作った時だけ、そのリストを渡す。 */
  onSaved: (created: MemoList | null) => void
  onDeleted: (listId: string) => void
}) {
  const t = useTranslations('memo.common')
  const common = useTranslations('web.common')
  const listText = useTranslations('web.lists')
  const display = useTranslations('web.displaySettings')
  const { note, ensureConsent } = useMemoApp()
  const { pinOpen } = usePinSettings()
  const [edit, setEdit] = useState(() => startListEdit(list, lists))
  const composingRef = useRef(false)
  /** 答えを待っている間は 2 回目を受けない。 */
  const busyRef = useRef(false)

  /** 送って、通らなければ知らせる。画面を閉じた後に届いた失敗も知らせる。 */
  const send = async (run: () => Promise<{ ok: true } | { ok: false; reason: string } | null>) => {
    if (busyRef.current) return
    busyRef.current = true
    try {
      const result = await run()
      if (result === null || result.ok) return
      if (result.reason === 'unauthenticated') {
        leaveToLogin()
        return
      }
      note({ tone: 'error', body: result.reason === 'limit' ? listText('limit') : common('actionError') })
    } catch {
      note({ tone: 'error', body: common('actionError') })
    } finally {
      busyRef.current = false
    }
  }

  const save = () =>
    send(async () => {
      const next = listSaveInput(list, edit)
      if (next.kind === 'empty') {
        note({ tone: 'error', body: t('listNameEmpty') })
        return null
      }
      if (next.kind === 'invalid') return { ok: false, reason: 'invalid_input' }
      // 色の書込は、ピンの色の改定に同意した人だけが通る(DB が止める)。
      if (next.input.color !== undefined && !pinOpen && !(await ensureConsent())) return null
      if (next.kind === 'create') {
        const result = await runAction(() => createMemoList(next.input))
        if (result.ok) onSaved(result.list)
        return result
      }
      const result = await runAction(() => updateMemoList(next.input))
      if (result.ok) onSaved(null)
      return result
    })

  const remove = (target: MemoList) =>
    send(async () => {
      const result = await runAction(() => deleteMemoList({ listId: target.id }))
      if (result.ok) onDeleted(target.id)
      return result
    })

  return (
    <div className="memo-over" data-up="">
      <div className="memo-list-edit">
        <div className="memo-head">
          <button type="button" className="memo-head-back memo-press" onClick={onBack}>
            <MemoStroke name="back" />
            {t('back')}
          </button>
          <div className="memo-list-name">
            <input
              type="text"
              value={edit.name}
              placeholder={t('listName')}
              aria-label={t('listName')}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(event) => {
                // 変換の途中で切ると、打っている字が壊れる。確定した時に切る。
                const value = event.target.value
                setEdit((current) => ({ ...current, name: composingRef.current ? value : cutListName(value) }))
              }}
              onCompositionStart={() => {
                composingRef.current = true
              }}
              onCompositionEnd={(event) => {
                composingRef.current = false
                const value = cutListName(event.currentTarget.value)
                setEdit((current) => ({ ...current, name: value }))
              }}
              onKeyDown={(event) => {
                // Safari は変換を確定する Enter を compositionend の後に keyCode 229 で送る(WebKit Bug 165004)。
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
                event.preventDefault()
                event.currentTarget.blur()
              }}
            />
            <MemoLine colors={[edit.color]} />
          </div>
        </div>
        <div className="memo-swatches" role="radiogroup" aria-label={display('listColor')}>
          {PIN_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              className="memo-swatch memo-press"
              aria-checked={edit.color === color}
              // 名前の鍵は `PIN_SWATCHES` の値の `#` を除いた物(今の色を選ぶ部品 `swatch-picker.tsx` と同じ)。
              aria-label={display(`swatchNames.${color.slice(1)}` as Parameters<typeof display>[0])}
              style={lineColorStyle(color)}
              onClick={() => setEdit((current) => ({ ...current, color }))}
            >
              <i />
            </button>
          ))}
        </div>
        {list !== null && (
          <button type="button" className="memo-list-remove memo-press" onClick={() => void remove(list)}>
            {t('deleteList')}
          </button>
        )}
        <button type="button" className="memo-list-done memo-press" onClick={() => void save()}>
          {t('done')}
        </button>
      </div>
    </div>
  )
}
