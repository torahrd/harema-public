'use client'

import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { useTranslations } from 'next-intl'
import { useCallback, useState } from 'react'
import { DEFAULT_MAP_CENTER } from '@harema/shared/constants'
import { SearchSuggestions } from '../../map/search-suggestions'
import { useAutocompleteSuggestions } from '../../map/use-autocomplete-suggestions'
import { GoogleAttribution } from '../../saved/google-attribution'
import { SheetFrame } from '../list-sheet'

/**
 * 「店を検索して入れる」のシート(A4・単位 temp-list-unsaved)。器は作成するシートと同じ(`SheetFrame`・題 = `sharedList.create.searchAdd`)。
 * 欄は地図の検索欄(`map-chrome.tsx`)と同じ値(角 `--radius-control`・枠 1・内 11 / 13・虫眼鏡 16・間 10・入力 16px・影 `--shadow-1`・
 * フォーカス中か入力ありは枠が `--border-accent`・入力ありは右端に ×)。メニューは無い。
 * 候補は地図の検索の候補(`SearchSuggestions`・`mode="store"`・`onModeChange` を渡さない = 飲食店だけ・スイッチ無し)。範囲は web の既定の中心
 * (地図の範囲は無い)。日本全体の 2 本目の寄せ(`searchWithWideFallback`)も `useAutocompleteSuggestions` の中で効く。
 * Google のロゴ(Powered by Google・中央)は候補の枠の最後の行(`footer`)。
 * 1 回に 1 店。候補を押すと `onSelect(googlePlaceId)` を呼んでシートを閉じる(入れる・重なりの扱いは呼ぶ側)。店の詳しい項目は取らない
 * (実在の確かめと places の行は、作る・入れる時にサーバが行う)。`<APIProvider>` の内側で使う。
 */
export function SearchPlaceSheet({
  zBase,
  onSelect,
  onError,
  onClosed,
}: {
  zBase: number
  /** 候補を選んだ(Google の place_id)。 */
  onSelect: (googlePlaceId: string) => void
  /** 候補の取得に失敗した(知らせは呼ぶ側が出す)。 */
  onError: () => void
  onClosed: () => void
}) {
  const t = useTranslations('web.sharedList.create')
  const map = useTranslations('web.map')
  const places = useMapsLibrary('places')
  const [query, setQuery] = useState('')
  const [composing, setComposing] = useState(false)
  const [focused, setFocused] = useState(false)
  const getLocationBias = useCallback(() => DEFAULT_MAP_CENTER, [])
  const { suggestions, discardSessionToken } = useAutocompleteSuggestions({
    places,
    input: query,
    enabled: true,
    composing,
    getLocationBias,
    onError,
  })
  const active = focused || query.length > 0
  const iconStroke = active ? 'var(--fg-1)' : 'var(--fg-muted)'

  return (
    <SheetFrame zBase={zBase} title={t('searchAdd')} holdBaseline onClosed={onClosed}>
      {(api) => (
        <div data-testid="search-place-sheet" style={{ paddingTop: 4, paddingBottom: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'var(--surface)',
              border: `1px solid ${active ? 'var(--border-accent)' : 'var(--border)'}`,
              borderRadius: 'var(--radius-control)',
              padding: '11px 13px',
              boxShadow: 'var(--shadow-1)',
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke={iconStroke}
              strokeWidth="1.6"
              strokeLinecap="round"
              style={{ flex: 'none' }}
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              className="map-search-input"
              data-testid="search-place-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false)
                setQuery(event.currentTarget.value)
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false)
                setComposing(false)
              }}
              type="text"
              size={1}
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder={map('searchPlaceholder')}
              aria-label={map('searchPlaceholder')}
              style={{
                flex: 1,
                minWidth: 0,
                fontFamily: 'var(--ff-sans)',
                fontSize: 16,
                color: 'var(--fg-1)',
                background: 'transparent',
                border: 0,
                borderRadius: 0,
                padding: 0,
                outline: 'none',
                caretColor: 'var(--accent)',
              }}
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={map('searchClear')}
                style={{ flex: 'none', display: 'flex', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--fg-muted)" strokeWidth="1.7" strokeLinecap="round">
                  <path d="M6 6l12 12 M18 6l-12 12" />
                </svg>
              </button>
            )}
          </div>
          <SearchSuggestions
            mode="store"
            suggestions={suggestions}
            footer={<GoogleAttribution />}
            onSelect={(item) => {
              // 1 店だけ。選んだら入れて閉じる。セッションの札はここで捨てる(Details は呼ばない。次の検索は新しいセッション)。
              discardSessionToken()
              onSelect(item.placeId)
              api.close()
            }}
          />
        </div>
      )}
    </SheetFrame>
  )
}
