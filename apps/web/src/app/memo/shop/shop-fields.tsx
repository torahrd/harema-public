'use client'

import { useTranslations } from 'next-intl'
import {
  useLayoutEffect,
  useRef,
  useState,
  type CompositionEvent,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'
import {
  AREA_MAX_LENGTH,
  GENRE_MAX_LENGTH,
  MEMO_MAX_LENGTH,
  SAVED_PLACE_STATUSES,
  SHOP_NAME_MAX_LENGTH,
  SOURCE_TEXT_MAX_LENGTH,
  type SavedPlaceStatus,
} from '@harema/shared/constants'
import { MEMO_SHOP, lineColors, toggleListId, type MemoIconName, type MemoList } from '@harema/shared/memo'
import { useReducedMotion } from '../../map/use-reduced-motion'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoIcon } from '../ui/memo-icon'
import { MemoLine, lineColorStyle } from '../ui/memo-line'
import { MemoStroke } from '../ui/memo-stroke'
import { dropLineBreaks, isLeaveEnter, limitEdit, orderShopLists } from './shop-text'
import './memo-shop.css'

export type ShopFieldsValue = {
  shopName: string
  genre: string
  area: string
  status: SavedPlaceStatus
  memo: string
  sourceText: string
  listIds: string[]
}

export type ShopTextField = 'shopName' | 'genre' | 'area' | 'memo' | 'sourceText'

export type ShopFieldsProps = {
  value: ShopFieldsValue
  onChange: (patch: Partial<ShopFieldsValue>) => void
  /** 欄を離れた時(保存の時機)。 */
  onCommit?: (field: ShopTextField) => void
  /**
   * 名前を持っていない店の、店名の欄の見本の字(Google の店名。取っている間は空の字)。欄に居ない間は店名と同じ濃さで出す。
   * 保存する値には入れない。渡さなければ「店の名前」。
   */
  namePlaceholder?: string
  /** null = リストの行を出さない。 */
  lists: readonly MemoList[] | null
  /** 渡した時だけ、リストの最後に「＋」を出す。 */
  onNewList?: () => void
  onBack: () => void
  /** 「営業時間・電話・website」を押した時(行はいつも出す)。 */
  onHours: () => void
  /** 在る時だけ、「Google マップで開く」の行を出す。 */
  mapsHref?: string | null
  /** 渡した時だけ、「シェア」の行を出す。 */
  onShare?: () => void
  /** 店名を Google から取る店か(行の下に「Google Maps」の印を出す)。 */
  google?: boolean
  /** 下の段。一番外に `memo-shop-foot` を付ける(画面が余れば下端へ寄る)。 */
  footer: ReactNode
  /** 店名・ジャンル・場所を書けなくし、押すと `onLockedPress` を呼ぶ(改定に同意していない人)。 */
  locked?: boolean
  onLockedPress?: () => void
  /** 出典が URL の時の、開く先とサイトの名前。在れば開く字、無ければ欄を出す(書いている間に欄を消さないよう、渡す時機は呼ぶ側が決める)。 */
  sourceLink?: { url: string; name: string } | null
  /** 開く字の外を押した時。呼ぶ側は、その場で `sourceLink` を null にする(押した手の中で欄を描いて、カーソルを入れる)。 */
  onSourceEdit?: () => void
  /** 偽の間(メモと出典をまだ読めていない間)は、その 2 つに書けず、見本の字も出さない。 */
  textReady?: boolean
  /** 真の間は、「営業時間・電話・website」の字を薄くし、押しても `onHours` を呼ばない。 */
  hoursBusy?: boolean
}

type TextElement = HTMLInputElement | HTMLTextAreaElement

/** 字の欄に共通の動き(字数の上限・改行・変換の途中・Enter・書けない時に押した時)。 */
function useTextField({
  value,
  max,
  multiline,
  readOnly,
  onChange,
  onCommit,
  onReadOnlyPress,
  onEnterLeave,
}: {
  value: string
  max: number
  /** 真 = Enter は改行。 */
  multiline: boolean
  readOnly: boolean
  onChange: (value: string) => void
  onCommit: () => void
  onReadOnlyPress?: () => void
  /** Enter で欄を離れた後(`onCommit` より後)。 */
  onEnterLeave?: () => void
}) {
  // 変換の途中の字。途中で切ると変換が壊れるので、上限を越えた分も確定まで欄に残す。
  const [draft, setDraft] = useState<string | null>(null)
  // 変換を始めた時の字(null = 変換していない)。
  const baseRef = useRef<string | null>(null)

  function limited(element: TextElement, before: string) {
    const caret = element.selectionStart ?? element.value.length
    const plain = multiline ? { text: element.value, caret } : dropLineBreaks(element.value, caret)
    return limitEdit(before, plain.text, plain.caret, max)
  }

  function settle(element: TextElement, before: string) {
    const edit = limited(element, before)
    if (edit.text !== element.value) {
      // 欄も同じ字にそろえてから渡す(描き直しに任せると、カーソルが末尾へ飛ぶ)。
      element.value = edit.text
      element.setSelectionRange(edit.caret, edit.caret)
    }
    if (edit.text !== value) onChange(edit.text)
  }

  function endComposition(element: TextElement) {
    const before = baseRef.current
    if (before === null) return
    baseRef.current = null
    setDraft(null)
    settle(element, before)
  }

  return {
    shown: draft ?? value,
    handlers: {
      onChange: (event: FormEvent<TextElement>) => {
        const element = event.currentTarget
        if (baseRef.current === null) {
          settle(element, value)
          return
        }
        setDraft(element.value)
        const { text } = limited(element, baseRef.current)
        if (text !== value) onChange(text)
      },
      onCompositionStart: () => {
        baseRef.current = value
      },
      onCompositionEnd: (event: CompositionEvent<TextElement>) => endComposition(event.currentTarget),
      onKeyDown: (event: KeyboardEvent<TextElement>) => {
        const enter = isLeaveEnter({
          key: event.key,
          keyCode: event.keyCode,
          isComposing: event.nativeEvent.isComposing,
        })
        if (!enter) return
        if (readOnly) {
          event.preventDefault()
          onReadOnlyPress?.()
        } else if (!multiline) {
          event.preventDefault()
          event.currentTarget.blur()
          onEnterLeave?.()
        }
      },
      onClick: (event: MouseEvent<TextElement>) => {
        if (!readOnly) return
        event.preventDefault()
        onReadOnlyPress?.()
      },
      onBlur: (event: FocusEvent<TextElement>) => {
        // 変換の終わりが来ないまま離れた時も、書いた字を確定させる。
        endComposition(event.currentTarget)
        if (!readOnly) onCommit()
      },
    },
  }
}

type FieldProps = {
  label: string
  placeholder: string
  value: string
  max: number
  readOnly: boolean
  onChange: (value: string) => void
  onCommit: () => void
  onReadOnlyPress?: () => void
}

/** 書いた分だけ下へ伸びる欄(店名・メモ)。同じ字の見えない写しを重ね、その高さに合わせる。 */
function GrowingField({
  className,
  multiline,
  strongPlaceholder = false,
  ...field
}: FieldProps & { className: string; multiline: boolean; strongPlaceholder?: boolean }) {
  const { shown, handlers } = useTextField({ ...field, multiline })
  return (
    <label
      className={`memo-shop-grow ${className}`}
      data-copy={shown === '' ? field.placeholder : shown}
      data-strong={strongPlaceholder ? '' : undefined}
    >
      <textarea
        rows={1}
        className="memo-shop-field"
        aria-label={field.label}
        placeholder={field.placeholder}
        readOnly={field.readOnly}
        enterKeyHint={multiline ? undefined : 'done'}
        value={shown}
        {...handlers}
      />
    </label>
  )
}

/** 1 行の小さい字の欄(ジャンル・場所)。字は 16px のまま縮めて見せる(16px 未満だと iOS Safari が画面を拡大する)。 */
function SmallField({ className, ...field }: FieldProps & { className: string }) {
  const { shown, handlers } = useTextField({ ...field, multiline: false })
  return (
    <span className={`memo-shop-small ${className}`}>
      <input
        type="text"
        className="memo-shop-field"
        aria-label={field.label}
        placeholder={field.placeholder}
        readOnly={field.readOnly}
        autoComplete="off"
        enterKeyHint="done"
        value={shown}
        {...handlers}
      />
    </span>
  )
}

/** 出典の欄。 */
function SourceField({
  inputRef,
  ...field
}: FieldProps & { inputRef: Ref<HTMLInputElement>; onEnterLeave: () => void }) {
  const { shown, handlers } = useTextField({ ...field, multiline: false })
  return (
    <input
      ref={inputRef}
      type="text"
      className="memo-shop-field memo-shop-source"
      aria-label={field.label}
      placeholder={field.placeholder}
      readOnly={field.readOnly}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      enterKeyHint="done"
      value={shown}
      {...handlers}
    />
  )
}

/** 左上の「戻る」。 */
export function ShopBack({ onBack }: { onBack: () => void }) {
  const t = useTranslations('memo.shop')
  return (
    <button type="button" className="memo-shop-back memo-press" onClick={onBack}>
      <MemoStroke name="back" />
      {t('back')}
    </button>
  )
}

/** アイコンと中身の 1 行。`behind` は、行の全部を覆って中身の下に敷く、押せる物。 */
export function ShopRow({
  icon,
  children,
  behind = null,
}: {
  icon: MemoIconName
  children: ReactNode
  behind?: ReactNode
}) {
  return (
    <div className="memo-shop-row" data-behind={behind === null ? undefined : ''}>
      <span className="memo-shop-row-icon">
        <MemoIcon name={icon} size={MEMO_SHOP.icon} />
      </span>
      <div className="memo-shop-row-main">{children}</div>
      {behind}
    </div>
  )
}

/** 出典の行。URL の時は、字を押すと外で開き、字の外を押すと同じ行が欄に替わる。 */
function SourceRow({
  link,
  onEdit,
  ...field
}: FieldProps & { link: ShopFieldsProps['sourceLink']; onEdit?: () => void }) {
  const t = useTranslations('memo.shop')
  const inputRef = useRef<HTMLInputElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)

  // 押した手の中で欄を描き終える(iPhone の Safari は、押した手の外で入力に入るとキーボードを出さない)。
  function edit() {
    flushSync(() => onEdit?.())
    const input = inputRef.current
    if (input === null) return
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
    // 長い URL でも、末尾のカーソルが見える所まで送る。
    input.scrollLeft = input.scrollWidth
  }

  // 欄が字に戻る時は、消えた欄の焦点を字へ返す。離れた時の描き替えを終えてから字を探す(欄のままなら、字は無い)。
  function leaveByEnter() {
    flushSync(() => {})
    linkRef.current?.focus({ preventScroll: true })
  }

  if (!link) {
    return (
      <ShopRow icon="link">
        <SourceField {...field} inputRef={inputRef} onEnterLeave={leaveByEnter} />
      </ShopRow>
    )
  }
  return (
    <ShopRow
      icon="link"
      behind={
        field.readOnly || onEdit === undefined ? null : (
          <button
            type="button"
            className="memo-shop-source-edit memo-press"
            aria-label={t('sourceEdit')}
            onClick={edit}
          />
        )
      }
    >
      <a
        ref={linkRef}
        className="memo-shop-link memo-shop-source-link memo-press"
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('sourceLink', { name: link.name })}
      </a>
    </ShopRow>
  )
}

const MOVE_MS = 260
const MOVE_EASING = 'cubic-bezier(0.3, 0.05, 0.1, 1)'

/** リストの行。押すと入り、もう一度押すと外れる。入っているリストが左へ動く。 */
function ShopLists({
  lists,
  listIds,
  onChange,
  onNewList,
}: {
  lists: readonly MemoList[]
  listIds: readonly string[]
  onChange: (listIds: string[]) => void
  onNewList?: () => void
}) {
  const t = useTranslations('web.lists')
  const reducedMotion = useReducedMotion()
  const rowRef = useRef<HTMLDivElement>(null)
  // 押した時の、それぞれの場所。並びが替わったら、そこから今の場所へ動かす。
  const fromRef = useRef<Map<Element, { x: number; y: number }> | null>(null)

  useLayoutEffect(() => {
    const from = fromRef.current
    fromRef.current = null
    if (from === null || reducedMotion) return
    for (const [element, at] of from) {
      if (!(element instanceof HTMLElement) || !element.isConnected) continue
      const x = at.x - element.offsetLeft
      const y = at.y - element.offsetTop
      if (x === 0 && y === 0) continue
      element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: MOVE_EASING,
      })
    }
  }, [listIds, reducedMotion])

  function press(id: string) {
    const from = new Map<Element, { x: number; y: number }>()
    for (const element of rowRef.current?.children ?? []) {
      if (element instanceof HTMLElement) from.set(element, { x: element.offsetLeft, y: element.offsetTop })
    }
    fromRef.current = from
    onChange(toggleListId(listIds, id))
  }

  return (
    <div ref={rowRef} className="memo-shop-lists" role="group" aria-label={t('label')}>
      {orderShopLists(lists, listIds).map(({ list, selected }) => (
        <button
          key={list.id}
          type="button"
          className="memo-shop-list memo-press"
          aria-pressed={selected}
          style={lineColorStyle(list.color)}
          onClick={() => press(list.id)}
        >
          {list.name}
        </button>
      ))}
      {onNewList !== undefined && (
        <button type="button" className="memo-shop-list memo-press" aria-label={t('newList')} onClick={onNewList}>
          ＋
        </button>
      )}
    </div>
  )
}

/**
 * 店の画面の中身(戻る・店名・ジャンル・場所・状態・メモ・5 つの行・下の段)。字を押すとその場で直せる。
 * 通信しない。保存・開く先・知らせは呼ぶ側が持つ。`.memo` の中の、大きさの決まった箱いっぱいに出る(自分の中で送る)。
 */
export function ShopFields({
  value,
  onChange,
  onCommit,
  namePlaceholder,
  lists,
  onNewList,
  onBack,
  onHours,
  mapsHref = null,
  onShare,
  google = false,
  footer,
  locked = false,
  onLockedPress,
  sourceLink = null,
  onSourceEdit,
  textReady = true,
  hoursBusy = false,
}: ShopFieldsProps) {
  const t = useTranslations('memo.shop')
  const tSheet = useTranslations('web.saveSheet')
  const tDetail = useTranslations('web.placeDetail')
  const tStatus = useTranslations('savedPlaceStatus')
  const lockable = { readOnly: locked, onReadOnlyPress: onLockedPress }

  return (
    <div className="memo-shop-page">
      <div className="memo-shop-top">
        <ShopBack onBack={onBack} />
        <GrowingField
          className="memo-shop-name"
          multiline={false}
          label={t('name')}
          placeholder={namePlaceholder ?? t('name')}
          strongPlaceholder={namePlaceholder !== undefined}
          value={value.shopName}
          max={SHOP_NAME_MAX_LENGTH}
          onChange={(shopName) => onChange({ shopName })}
          onCommit={() => onCommit?.('shopName')}
          {...lockable}
        />
      </div>
      <div className="memo-shop-meta">
        <label className="memo-shop-genre">
          <SmallField
            className="memo-shop-small-genre"
            label={t('genre')}
            placeholder={t('genre')}
            value={value.genre}
            max={GENRE_MAX_LENGTH}
            onChange={(genre) => onChange({ genre })}
            onCommit={() => onCommit?.('genre')}
            {...lockable}
          />
        </label>
        <label className="memo-shop-area">
          <MemoLine colors={lineColors(value.listIds, lists ?? [])} />
          <SmallField
            className="memo-shop-small-area"
            label={t('area')}
            placeholder={t('area')}
            value={value.area}
            max={AREA_MAX_LENGTH}
            onChange={(area) => onChange({ area })}
            onCommit={() => onCommit?.('area')}
            {...lockable}
          />
        </label>
      </div>
      <div className="memo-shop-status" role="group" aria-label={tSheet('statusLabel')}>
        {SAVED_PLACE_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className="memo-shop-status-item memo-press"
            aria-pressed={status === value.status}
            onClick={() => onChange({ status })}
          >
            {tStatus(status)}
          </button>
        ))}
      </div>
      <GrowingField
        className="memo-shop-memo"
        multiline
        label={tSheet('memoLabel')}
        placeholder={textReady ? t('memoPlaceholder') : ''}
        value={value.memo}
        max={MEMO_MAX_LENGTH}
        readOnly={!textReady}
        onChange={(memo) => onChange({ memo })}
        onCommit={() => onCommit?.('memo')}
      />
      {lists !== null && (lists.length > 0 || onNewList !== undefined) && (
        <ShopRow icon="list">
          <ShopLists
            lists={lists}
            listIds={value.listIds}
            onChange={(listIds) => onChange({ listIds })}
            onNewList={onNewList}
          />
        </ShopRow>
      )}
      <ShopRow icon="clock">
        <button
          type="button"
          className="memo-shop-link memo-press"
          aria-disabled={hoursBusy}
          onClick={hoursBusy ? undefined : onHours}
        >
          {t('hours')}
        </button>
      </ShopRow>
      <SourceRow
        link={sourceLink}
        onEdit={onSourceEdit}
        label={tSheet('sourceLabel')}
        placeholder={textReady ? t('sourcePlaceholder') : ''}
        value={value.sourceText}
        max={SOURCE_TEXT_MAX_LENGTH}
        readOnly={!textReady}
        onChange={(sourceText) => onChange({ sourceText })}
        onCommit={() => onCommit?.('sourceText')}
      />
      {mapsHref !== null && (
        <ShopRow icon="pin">
          <a className="memo-shop-link memo-press" href={mapsHref} target="_blank" rel="noopener noreferrer">
            {tDetail('mapsLabel')}
          </a>
        </ShopRow>
      )}
      {onShare !== undefined && (
        <ShopRow icon="share">
          <button type="button" className="memo-shop-link memo-press" onClick={onShare}>
            {t('share')}
          </button>
        </ShopRow>
      )}
      {google ? <MemoGoogleMark className="memo-shop-mark" /> : <div className="memo-shop-gap" />}
      {footer}
    </div>
  )
}
