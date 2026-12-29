'use client'

import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { useTranslations } from 'next-intl'
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { SavedPlaceStatus } from '@harema/shared/constants'
import {
  cleanTyped,
  draftFromGoogle,
  draftFromShop,
  draftFromText,
  lineColors,
  sortMemoLists,
  toggleListId,
  type MemoDraft,
  type MemoList,
} from '@harema/shared/memo'
import { searchShops } from '@/lib/shops/search-client'
import { useMemoApp } from '../memo-context'
import { saveMemoShop } from '../memo-shop-actions'
import { MemoIcon } from '../ui/memo-icon'
import { MemoLine, lineColorStyle } from '../ui/memo-line'
import { MemoStroke } from '../ui/memo-stroke'
import { useMemoSave, type SaveMemoShop } from './use-memo-save'
import { useShopCandidates, type SearchShops } from './use-shop-candidates'
import { INSIDE, useWritePlace } from './use-write-place'
import { WriteCandidates, pickKey, type WritePick } from './write-candidates'
import { isImeKey, limitName, typedOf } from './write-core'
import './memo-write.css'

export type MemoWriteProps = {
  lists: readonly MemoList[]
  /** 書き始めた時のタブ(null = 「すべて」)。 */
  listId: string | null
  /** 押した所の行の状態。この状態で書き足す。 */
  status: SavedPlaceStatus
  onCancel: () => void
  /** 保存が通った・前から在る店だった時。その店の行へ移る。 */
  onSaved: (id: string) => void
  /** 「詳細」。保存の前の詳細を重ねる(この部品は外さずに残す)。 */
  onDetail: (draft: MemoDraft) => void
  /** 今、一番前に出ているか(保存の前の詳細・メニューが上に在る時は偽)。偽の間は、位置の直し・外を押した時の扱いを止める。 */
  active: boolean
}

/** 書く行と候補。 */
export function MemoWrite(props: MemoWriteProps) {
  const places = useMapsLibrary('places')
  return <MemoWriteView {...props} places={places} searchShops={searchShops} saveMemoShop={saveMemoShop} />
}

export function MemoWriteView({
  lists,
  listId,
  status,
  onCancel,
  onSaved,
  onDetail,
  active,
  places,
  searchShops: search,
  saveMemoShop: save,
}: MemoWriteProps & {
  places: google.maps.PlacesLibrary | null
  searchShops: SearchShops
  saveMemoShop: SaveMemoShop
}) {
  const t = useTranslations('memo.write')
  const { listsOpen } = useMemoApp()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  /** 詳細を開いた「詳細」のボタン(null = 詳細を開いていない)。 */
  const detailRef = useRef<HTMLButtonElement | null>(null)
  const savedRef = useRef(false)
  const isSaved = useCallback(() => savedRef.current, [])
  const [value, setValue] = useState('')
  const [composing, setComposing] = useState(false)
  const [listIds, setListIds] = useState<readonly string[]>(() => (listId === null ? [] : [listId]))
  /**
   * 保存に失敗した下書き(店データの候補は番号だけを送るので控えない)。字が変わるまで、押し直しにも同じ物を使う。
   * 遅れて届いた検索の返事で中身が変わると、同じ店が 2 行になる。
   */
  const [failed, setFailed] = useState<{ key: string; draft: MemoDraft } | null>(null)
  // 見えない字が残ると、候補に当たらず、保存も拒まれる。
  const text = cleanTyped(value)

  const { shown, search: answer, waitAnswer, discardSessionToken } = useShopCandidates({
    text,
    composing,
    places,
    searchShops: search,
  })
  const { held, isHeld, hold, isGone, store } = useMemoSave({
    save,
    onSaved: (id) => {
      savedRef.current = true
      onSaved(id)
    },
  })
  const rawName = failed?.key === 'raw' ? failed.draft.shopName : typedOf(answer, text).shopName

  const change = (next: string) => {
    if (cleanTyped(next) !== text) setFailed(null)
    setValue(next)
  }

  /** 下書きを作る。書いた字を名前に使う時は、名前と場所の分け方の返事を待つ。 */
  const draftOf = async (pick: WritePick): Promise<MemoDraft> => {
    const context = { listIds, status }
    if (pick.kind === 'shop') return draftFromShop(pick.shop, context)
    if (failed?.key === pickKey(pick)) return { ...failed.draft, listIds: [...listIds] }
    const typed = typedOf(await waitAnswer(text), text)
    return pick.kind === 'google' ? draftFromGoogle(pick.googlePlaceId, typed, context) : draftFromText(typed, context)
  }
  /** 押した行に印を立て、下書きを作って渡す。 */
  const press = (pick: WritePick, then: (draft: MemoDraft) => boolean | Promise<boolean>) => {
    if (isHeld()) return
    discardSessionToken()
    inputRef.current?.blur()
    void hold(pickKey(pick), async () => {
      const draft = await draftOf(pick)
      return isGone() ? false : then(draft)
    })
  }
  const savePick = (pick: WritePick) =>
    press(pick, async (draft) => {
      const result = await store(draft)
      if (result !== 'quiet') setFailed(result === 'failed' && pick.kind !== 'shop' ? { key: pickKey(pick), draft } : null)
      return result === 'saved'
    })
  const openDetail = (pick: WritePick, button: HTMLButtonElement) =>
    press(pick, (draft) => {
      detailRef.current = button
      onDetail(draft)
      return false
    })
  const cancel = useCallback(() => {
    if (!isHeld()) onCancel()
  }, [isHeld, onCancel])

  useWritePlace({
    rootRef,
    inputRef,
    active,
    isSaved,
    onOutside: () => (text === '' ? cancel() : savePick({ kind: 'raw' })),
    onEscape: cancel,
  })

  // 詳細から戻ったら、押した「詳細」へ焦点を返す(入力へ返すと、戻るたびにキーボードが出る)。
  useLayoutEffect(() => {
    const button = detailRef.current
    if (!active || button === null) return
    detailRef.current = null
    const target = button.isConnected ? button : backRef.current
    target?.focus({ preventScroll: true })
  }, [active])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || isImeKey(event.nativeEvent)) return
    event.preventDefault()
    event.currentTarget.blur()
  }
  const toggle = (id: string) => {
    if (isHeld()) return
    setListIds((now) => toggleListId(now, id))
    inputRef.current?.focus({ preventScroll: true })
  }

  return (
    <div ref={rootRef} className="memo-w-slot" data-memo-write={text === '' ? 'empty' : 'typed'}>
      <div className="memo-row memo-w-row" {...INSIDE}>
        <button ref={backRef} type="button" className="memo-w-back memo-press" onClick={cancel}>
          <MemoStroke name="back" />
          {t('back')}
        </button>
        <div className="memo-w-field">
          <input
            ref={inputRef}
            className="memo-w-input"
            type="text"
            value={value}
            readOnly={held !== null}
            onChange={(event) => change(composing ? event.target.value : limitName(event.target.value))}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(event) => {
              setComposing(false)
              change(limitName(event.currentTarget.value))
            }}
            onBlur={() => setComposing(false)}
            onKeyDown={onKeyDown}
            aria-label={t('nameLabel')}
            placeholder={t('nameLabel')}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <MemoLine colors={lineColors(listIds, lists)} />
        </div>
      </div>
      {listsOpen && (
        <div className="memo-row memo-w-lists">
          <span className="memo-row-side">
            <MemoIcon name="list" size={21} />
          </span>
          <div className="memo-w-tags" role="group" aria-label={t('listsLabel')}>
            {sortMemoLists(lists).map((list) => (
              <button
                key={list.id}
                type="button"
                className="memo-w-tag memo-press"
                aria-pressed={listIds.includes(list.id)}
                style={lineColorStyle(list.color)}
                onClick={() => toggle(list.id)}
                {...INSIDE}
              >
                {list.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {text !== '' && (
        <WriteCandidates
          shown={shown}
          rawName={rawName}
          lists={lists}
          held={held}
          onSave={savePick}
          onDetail={openDetail}
        />
      )}
    </div>
  )
}
