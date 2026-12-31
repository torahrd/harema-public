'use client'

import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { useTranslations } from 'next-intl'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  cleanTyped,
  tempItemFromGoogle,
  tempItemFromShop,
  tempItemFromText,
  type TempDraftItem,
} from '@harema/shared/memo'
import { searchShops } from '@/lib/shops/search-client'
import { MemoAppContext, useMemoApp } from '../memo-context'
import { MemoGoogleMark } from '../ui/memo-google'
import { MemoLine } from '../ui/memo-line'
import { MemoRowText } from '../ui/memo-row-text'
import { useShopCandidates, type SearchShops } from '../write/use-shop-candidates'
import { pickKey, type WritePick } from '../write/write-candidates'
import { isImeKey, limitName, typedOf } from '../write/write-core'
import '../write/memo-write.css'
import { TempHead } from './temp-parts'
import { TempLines } from './temp-ui'
import { useTemp } from './use-temp-draft'

export type TempWriteProps = {
  onBack: () => void
  /** 選んだ店。下書きに足すか、作った一時リストにその場で足す。終わるまで、ほかを押させない。 */
  onPick: (item: TempDraftItem) => Promise<void>
  /** 一番前に出ているか(改定のお知らせが上に在る間は偽)。 */
  active: boolean
}

/** 一時リストに店を書く所(ペン)。候補は一覧の「書く」と同じ物で、保存した店には入れない。 */
export function TempWrite(props: TempWriteProps) {
  const places = useMapsLibrary('places')
  const app = useMemoApp()
  const { shopsOpen } = useTemp()
  // 番号の無い店を入れられない間は、店データを引かず、Google の候補だけを出す。
  const value = useMemo(() => ({ ...app, open: shopsOpen }), [app, shopsOpen])
  return (
    <MemoAppContext.Provider value={value}>
      <TempWriteView {...props} places={places} searchShops={searchShops} />
    </MemoAppContext.Provider>
  )
}

export function TempWriteView({
  onBack,
  onPick,
  active,
  places,
  searchShops: search,
}: TempWriteProps & { places: google.maps.PlacesLibrary | null; searchShops: SearchShops }) {
  const t = useTranslations('memo.write')
  const shared = useTranslations('web.sharedList')
  const { lists, searchOpen, shopsOpen } = useTemp()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [composing, setComposing] = useState(false)
  const [held, setHeld] = useState<string | null>(null)
  const heldRef = useRef(false)
  const goneRef = useRef(false)
  useLayoutEffect(() => {
    goneRef.current = false
    return () => {
      goneRef.current = true
    }
  }, [])
  // 押した手の中で入力に入る(iPhone の Safari は、押した手の外で入ると、キーボードを出さない)。
  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])
  const text = cleanTyped(value)
  const { shown, search: answer, waitAnswer, discardSessionToken } = useShopCandidates({
    text,
    composing,
    // Google の候補を入れられない間は引かない。
    places: searchOpen ? places : null,
    searchShops: search,
  })

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || isImeKey(event) || heldRef.current) return
      event.preventDefault()
      onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onBack])

  /** 入れる形にする。名前は本人が書いた字だけで、Google が返した店名と住所は渡さない。 */
  const itemOf = async (pick: WritePick): Promise<TempDraftItem | null> => {
    if (pick.kind === 'shop') return tempItemFromShop(pick.shop)
    const typed = typedOf(await waitAnswer(text), text)
    return pick.kind === 'google' ? tempItemFromGoogle(pick.googlePlaceId, typed) : tempItemFromText(typed)
  }
  const press = async (pick: WritePick) => {
    if (heldRef.current) return
    heldRef.current = true
    setHeld(pickKey(pick))
    discardSessionToken()
    inputRef.current?.blur()
    try {
      const item = await itemOf(pick)
      // 待っている間に「戻る」で閉じたら、入れない。
      if (item !== null && !goneRef.current) await onPick(item)
    } finally {
      heldRef.current = false
      setHeld(null)
    }
  }
  const google = shown?.kind === 'google' && searchOpen ? shown.items : []

  return (
    <div className="memo-over mt-screen">
      <TempHead
        onBack={onBack}
        held={held !== null}
        title={
          <span className="mt-field mt-write-field">
            <input
              ref={inputRef}
              type="text"
              value={value}
              readOnly={held !== null}
              onChange={(event) => setValue(composing ? event.target.value : limitName(event.target.value))}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false)
                setValue(limitName(event.currentTarget.value))
              }}
              onBlur={() => setComposing(false)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || isImeKey(event.nativeEvent)) return
                event.preventDefault()
                event.currentTarget.blur()
              }}
              aria-label={t('nameLabel')}
              placeholder={t('nameLabel')}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
            />
            <MemoLine colors={['var(--memo-ink)']} />
          </span>
        }
      />
      <div className="mt-side mt-note mt-write-note">
        <TempLines text={shared('share.notSaved')} />
      </div>
      {text !== '' && (
        <div>
          {shown?.kind === 'shops' &&
            shown.shops.map((shop) => (
              <Candidate key={pickKey({ kind: 'shop', shop })} pick={{ kind: 'shop', shop }} held={held} onPress={press}>
                <span className="memo-row-side">{shop.genre}</span>
                <span className="memo-row-main">
                  <MemoRowText name={shop.shopName} row={{ listIds: [], area: shop.area }} lists={lists} />
                </span>
              </Candidate>
            ))}
          {google.map((item) => (
            <Candidate
              key={item.placeId}
              pick={{ kind: 'google', googlePlaceId: item.placeId }}
              held={held}
              onPress={press}
            >
              <span className="memo-row-side" />
              <span className="memo-row-main">
                <MemoRowText name={item.mainText} row={{ listIds: [], area: item.secondaryText }} lists={lists} />
              </span>
            </Candidate>
          ))}
          {google.length > 0 && <MemoGoogleMark className="memo-w-google" />}
          {shopsOpen && (
            <Candidate pick={{ kind: 'raw' }} held={held} onPress={press}>
              <span className="memo-row-side" />
              <span className="memo-row-main memo-w-raw">
                <span>{t('rawQuote', { name: typedOf(answer, text).shopName })}</span>
                <span>{t('rawAdd')}</span>
              </span>
            </Candidate>
          )}
        </div>
      )}
    </div>
  )
}

/** 候補の 1 行。行の全体が押せる。 */
function Candidate({
  pick,
  held,
  onPress,
  children,
}: {
  pick: WritePick
  /** 入れている間の候補の印。 */
  held: string | null
  onPress: (pick: WritePick) => Promise<void>
  children: ReactNode
}) {
  return (
    <div className="memo-w-candidate" data-held={held === pickKey(pick) ? '' : undefined}>
      <button
        type="button"
        className="memo-row mt-candidate memo-press"
        data-raw={pick.kind === 'raw' ? '' : undefined}
        onClick={() => void onPress(pick)}
      >
        {children}
      </button>
    </div>
  )
}
