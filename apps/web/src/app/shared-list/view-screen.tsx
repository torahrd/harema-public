'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { legalPath, matchLocale } from '@harema/shared/i18n'
import { EMBED_REFERRER_POLICY } from '@/lib/shared-lists/embed-url'
import { JpText } from '../_ui/jp-text'
import { BODY, LABEL_JA, META, NUM, heading } from '../text-styles'
import { voteSharedList } from './actions'
import { ImportButton } from './import-button'
import { SharedToastSlot, useSharedToast } from './shared-toast'
import { VoteChangeDialog } from './vote-dialogs'
import { VoteSelectBar } from './vote-select-bar'
import { VoteSheet, type VoteSheetResult } from './vote-sheet'
import { VotersLine } from './voters-line'

/**
 * 一時リストの見る画面の本体(リンクを開いた人・ログインなし)。サーバの `s/[token]/page.tsx` が読んだ値を受けて描く。
 * 並び(承認済みの画像 V-6-1・V-6-w): 頭の札 → 名前 → 件数・期限 → 「投票する」(リストに 1 つ)と説明 → まとめて保存 → 店ごとに
 * [出典 → Google の地図の枠(横いっぱい・高さ 300) → このリスト専用のメモ → 票の数と投票者(投票した順) → 「Google マップで開く」]。
 * 投票の流れ(V-5-flow・ログインなし・ブラウザに何も書かない): 「投票する」→ ニックネームのシート(`vote-sheet.tsx`)→ 新しい名前なら店を 1 つ選ぶ形
 * (各店の右に丸い印・下の帯 `vote-select-bar.tsx`・V-6-3)→ 「投票する」で Server Action `voteSharedList`。前に投票した名前なら、シートの
 * 「投票先を変更する」(今の投票先を選んだ状態の選ぶ形・確認のモーダル `vote-dialogs.tsx`・V-6-5)か「投票を取り消す」(確認のモーダル・V-6-6)。
 * 書き込みが通ったら知らせを出し、`router.refresh()` で読み直して数と名前を DB の値で出す。
 * 状態・普段のメモ・ユーザー名・誰が押したかは持たない(サーバがそもそも渡さない)。名前・メモ・出典の題は React の文字で、`<bdi>` で包む
 * (方向制御の文字で見え方と中身が違う文にならないように)。メモは改行を保ち(`pre-wrap`)・リンクにしない。
 * 出典のリンクは `http(s)://` だけ・`rel="noopener noreferrer nofollow"`・外のリンクと分かるよう矢印とドメインを添える。
 * 地図の枠の `referrerpolicy` は鍵の制限(参照元のドメイン)を効かせるため。Google の API(Places・Maps JavaScript)は呼ばない。
 * 画面の上の知らせの器は `SharedToastSlot`(今の知らせと同じ値)。
 */

export type ViewScreenPlace = {
  position: number
  /**
   * 店の印(`shared_list_view` が返す `google_place_id`・Maps の枠と「Google マップで開く」にも使う値)。投票の時は位置と一緒に DB へ送り、DB が
   * 位置の店の印と照らす(画面を開いた後に作成者が店を入れ替えても、別の店に票が入らない・#388)。選んだ店も、位置でなくこの印で持つ。
   */
  googlePlaceId: string
  /** Maps Embed の枠の URL。鍵の無い環境では null(枠を出さない)。 */
  embedSrc: string | null
  /** 「Google マップで開く」(Maps URLs・place_id 付き)。 */
  mapsHref: string
  sourceUrl: string | null
  sourceTitle: string | null
  memo: string | null
  votes: number
  /** 投票者のニックネーム(投票した順・100 人まで)。 */
  voters: readonly string[]
}

type ViewScreenProps = {
  token: string
  name: string
  /** 画面に出す期限(`2027.01.08 20:00`・日本標準時)。 */
  expiresText: string
  places: readonly ViewScreenPlace[]
}

const EXTERNAL_ARROW = '↗'

function sourceHost(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.host : null
  } catch {
    return null
  }
}

/**
 * 店を選ぶ形(V-6-3・V-6-5)。`current` は投票先を変える時の今の投票先・`selected` は今選んでいる店。どちらも店の印(`googlePlaceId`)で持つ。
 * 位置で持つと、読み直しの後に位置が入れ替わった店へ移り、選んでいない店に票が入る(#388)。印なら、読み直しの後も同じ店が選ばれたまま残り、
 * その店が無くなった時は、どれも選ばれていない形になる(選び直す)。
 */
type PickState = { mode: 'cast' | 'change'; nickname: string; current: string | null; selected: string | null }

/** 「選ぶ」の円の印(一覧の「選ぶ」のチェックと同じ 20px・文字の色。1 つしか選べないので丸い印)。 */
const RADIO_STYLE = { flex: 'none', width: 20, height: 20, margin: 0, accentColor: 'var(--fg-1)', pointerEvents: 'none' } as const

const Z_VOTE_LAYER = 50
const Z_VOTE_SHEET = 20
const Z_VOTE_DIALOG = 40

export function ViewScreen({ token, name, expiresText, places }: ViewScreenProps) {
  const t = useTranslations('web.sharedList')
  const vote = useTranslations('web.sharedList.vote')
  const detail = useTranslations('web.placeDetail')
  const drawer = useTranslations('web.drawer')
  const locale = matchLocale([useLocale()])
  const router = useRouter()
  const { toast, visible, show, dismiss } = useSharedToast()

  const [sheetOpen, setSheetOpen] = useState(false)
  const [pick, setPick] = useState<PickState | null>(null)
  const [pickBusy, setPickBusy] = useState(false)
  const [changeConfirmOpen, setChangeConfirmOpen] = useState(false)
  const picking = pick !== null

  const sheetClosed = (result: VoteSheetResult) => {
    setSheetOpen(false)
    if (result.kind === 'pick') {
      // シートが返す今の投票先は DB の位置。その時の画面の店の印に写す(画面に無い位置は null)。
      const currentPosition = result.mode === 'change' ? result.current : null
      const current = places.find((place) => place.position === currentPosition)?.googlePlaceId ?? null
      setPick({ mode: result.mode, nickname: result.nickname, current, selected: current })
    } else if (result.kind === 'done') {
      show(result.toast)
      if (result.refresh) router.refresh()
    }
  }

  const endPick = () => {
    setPick(null)
    setChangeConfirmOpen(false)
  }

  // 選んでいる店(読み直しの後に、その店がもう画面に無ければ undefined = どれも選ばれていない)。
  const selectedPlace = pick === null ? undefined : places.find((place) => place.googlePlaceId === pick.selected)

  const submitPick = async () => {
    if (pick === null || selectedPlace === undefined || pickBusy) return
    setPickBusy(true)
    try {
      const result = await voteSharedList({
        token,
        nickname: pick.nickname,
        action: pick.mode === 'cast' ? 'cast' : 'change',
        position: selectedPlace.position,
        googlePlaceId: selectedPlace.googlePlaceId,
      })
      if (result.ok) {
        show(pick.mode === 'cast' ? 'shared-voted' : 'shared-vote-changed')
        endPick()
        router.refresh()
        return
      }
      if (result.reason === 'limit') {
        // 選んでいる間に 100 人に達した。選び直しても投票できないので、選ぶ形を閉じて普段の画面へ戻る(V-6-7 の 2)。
        show('shared-vote-limit')
        endPick()
        router.refresh()
        return
      }
      if (result.reason === 'gone') {
        show('shared-gone')
        endPick()
        return
      }
      if (result.reason === 'stale') {
        // 開いた後に、作成者が店を外した・入れ替えた(#388)。確認のモーダルは閉じ、画面を読み直す。店を選ぶ形は閉じない
        // (同じ店が残っていればそのまま選ばれ、無ければどれも選ばれず、今出ている店から選び直せる)。
        show('shared-vote-failed')
        setChangeConfirmOpen(false)
        router.refresh()
        return
      }
      // 通信などの失敗・同じ名前が先に入っていた(E13)・票が既に無かった(E14)。選んだまま残す。変更の時は画面を読み直す。
      show('shared-vote-failed')
      setChangeConfirmOpen(false)
      if (pick.mode === 'change') router.refresh()
    } catch {
      show('shared-vote-failed')
      setChangeConfirmOpen(false)
    } finally {
      setPickBusy(false)
    }
  }

  const select = (googlePlaceId: string) => {
    if (pickBusy) return
    setPick((previous) => (previous === null ? previous : { ...previous, selected: googlePlaceId }))
  }

  const pressPickConfirm = () => {
    if (pick === null || selectedPlace === undefined) return
    if (pick.mode === 'change') setChangeConfirmOpen(true)
    else void submitPick()
  }

  return (
    <main
      style={{
        minHeight: '100svh',
        background: 'var(--bg)',
        color: 'var(--fg-1)',
        // 店を選ぶ間は、下の帯に最後の段が隠れないように余白を足す。
        paddingBottom: picking ? 168 : 48,
      }}
    >
      <SharedToastSlot toast={toast} visible={visible} onDismiss={dismiss} />
      <header style={{ padding: 'max(28px, calc(12px + env(safe-area-inset-top))) 20px 0' }}>
        <p style={{ ...LABEL_JA, margin: '0 0 12px' }}>{t('view.header')}</p>
        <h1 style={{ ...heading(24), color: 'var(--fg-1)', margin: 0, overflowWrap: 'anywhere' }}>
          <bdi>{name}</bdi>
        </h1>
        <p style={{ ...META, ...NUM, color: 'var(--fg-2)', margin: '8px 0 0' }}>
          {t('meta', { n: places.length, date: expiresText })}
        </p>
        {/* 投票のボタン(リストに 1 つ・「まとめて保存する」と同じ形)と説明(V-6-1 の 1・2・V-6-w の 1)。説明の続きにプライバシーポリシーのリンク(新しいタブ)。 */}
        <div style={{ marginTop: 24 }}>
          <button
            type="button"
            className="btn-hairline"
            data-testid="vote-open"
            disabled={picking}
            onClick={() => setSheetOpen(true)}
            style={picking ? { opacity: 0.5, cursor: 'default' } : undefined}
          >
            {t('view.vote')} <span className="arrow">→</span>
          </button>
        </div>
        <p data-testid="vote-note" style={{ ...META, color: 'var(--fg-2)', margin: '12px 0 0' }}>
          <JpText text={t('view.voteNote')} />{' '}
          <a
            href={legalPath(locale, 'privacy')}
            target="_blank"
            rel="noopener"
            style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3, whiteSpace: 'nowrap' }}
          >
            {drawer('linkPrivacy')} {EXTERNAL_ARROW}
          </a>
        </p>
        <div style={{ marginTop: 24 }}>
          <ImportButton token={token} onToast={show} disabled={picking} />
        </div>
        <p style={{ ...META, color: 'var(--fg-2)', margin: '12px 0 0' }}>
          <JpText text={t('view.saveAllCount', { n: places.length })} /> <JpText text={t('view.saveAllLogin')} />
        </p>
      </header>

      <div
        role={picking ? 'radiogroup' : undefined}
        aria-label={picking ? vote(pick.mode === 'cast' ? 'pickHint' : 'changeHint') : undefined}
        style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 36 }}
      >
        {places.map((place, index) => {
          const host = place.sourceUrl === null ? null : sourceHost(place.sourceUrl)
          const linkText = place.sourceTitle ?? host
          const selected = picking && selectedPlace?.googlePlaceId === place.googlePlaceId
          // 選んでいる間は、店の段のどこを押しても選ぶことになり、出典のリンクも「Google マップで開く」も開かない(一覧の「選ぶ」の間に行を押すのと同じ)。
          // 地図の枠の中は Google の物なので、押しても選べない。
          const pickProps = picking
            ? {
                role: 'radio',
                'aria-checked': selected,
                tabIndex: 0,
                onClickCapture: (event: { preventDefault: () => void }) => {
                  event.preventDefault()
                  select(place.googlePlaceId)
                },
                onKeyDown: (event: { key: string; preventDefault: () => void }) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault()
                    select(place.googlePlaceId)
                  }
                },
              }
            : null
          return (
            <section
              key={place.position}
              data-testid="shared-place"
              data-selected={picking ? selected : undefined}
              {...pickProps}
              style={{
                // 選んだ店の段全体(番号から「Google マップで開く」まで)を、一覧で行を押して選んだ時の地の色にする(V-6-3 の 5)。
                // 上下の余白と同じ量の負の余白で、段の位置を動かさない。
                ...(selected ? { background: 'var(--bg-sunken)', padding: '12px 0 16px', margin: '-12px 0 -16px' } : null),
                cursor: picking ? 'pointer' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0 20px', marginBottom: 12, minHeight: 24 }}>
                <span
                  aria-hidden="true"
                  style={{
                    ...NUM,
                    flex: 'none',
                    width: 24,
                    height: 24,
                    borderRadius: 'var(--radius-chip)',
                    // 選んだ店の段は地が --bg-sunken になるので、札は地の色(--bg)にして番号を見せる(一覧と同じ)。
                    background: selected ? 'var(--bg)' : 'var(--bg-sunken)',
                    fontSize: 12,
                    lineHeight: '24px',
                    textAlign: 'center',
                    color: 'var(--fg-1)',
                  }}
                >
                  {index + 1}
                </span>
                {place.sourceUrl !== null && host !== null && linkText !== null && (
                  <>
                    <span style={{ ...LABEL_JA, flex: 'none', whiteSpace: 'nowrap' }}>{detail('sourceCaption')}</span>
                    <span style={{ ...BODY, minWidth: 0, overflowWrap: 'anywhere' }}>
                      <a
                        href={place.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        style={{ color: 'var(--fg-1)', textDecoration: 'underline', textUnderlineOffset: 3 }}
                      >
                        <bdi>{linkText}</bdi> {EXTERNAL_ARROW}
                      </a>
                      {place.sourceTitle !== null && (
                        <span style={{ ...META, color: 'var(--fg-2)', marginLeft: 8 }}>
                          <bdi>{host}</bdi>
                        </span>
                      )}
                    </span>
                  </>
                )}
                {picking && (
                  <input
                    type="radio"
                    checked={selected}
                    readOnly
                    tabIndex={-1}
                    aria-hidden="true"
                    style={{ ...RADIO_STYLE, marginLeft: 'auto' }}
                  />
                )}
              </div>

              {place.embedSrc !== null && (
                <iframe
                  src={place.embedSrc}
                  title={name}
                  loading="lazy"
                  referrerPolicy={EMBED_REFERRER_POLICY}
                  style={{ display: 'block', width: '100%', height: 300, border: 0 }}
                />
              )}

              <div style={{ padding: '0 20px' }}>
                {place.memo !== null && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ ...LABEL_JA, marginBottom: 7 }}>{detail('memoCaption')}</div>
                    <div data-testid="shared-memo" style={{ ...BODY, color: 'var(--fg-1)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      <bdi>{place.memo}</bdi>
                    </div>
                  </div>
                )}
                <div style={{ marginTop: 16 }}>
                  <p data-testid="vote-count" style={{ ...META, ...NUM, color: 'var(--fg-1)', margin: 0 }}>
                    {t('view.votes', { n: place.votes })}
                  </p>
                  {place.voters.length > 0 && (
                    <p data-testid="vote-voters" style={{ ...META, color: 'var(--fg-2)', margin: '4px 0 0' }}>
                      <VotersLine names={place.voters} />
                    </p>
                  )}
                </div>
                <a
                  className="btn"
                  href={place.mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    boxSizing: 'border-box',
                    textDecoration: 'none',
                    marginTop: 16,
                  }}
                >
                  {detail('mapsLabel')} <span>{EXTERNAL_ARROW}</span>
                </a>
              </div>
            </section>
          )
        })}
      </div>

      {picking && (
        <VoteSelectBar
          hint={vote(pick.mode === 'cast' ? 'pickHint' : 'changeHint')}
          confirmLabel={pick.mode === 'cast' ? t('view.vote') : vote('toChange')}
          // 投票先を変える時は、今の投票先と違う店を選ぶまで押せない(今の店は選べない)。
          canConfirm={selectedPlace !== undefined && selectedPlace.googlePlaceId !== pick.current}
          busy={pickBusy}
          onCancel={endPick}
          onConfirm={pressPickConfirm}
        />
      )}

      {(sheetOpen || (changeConfirmOpen && picking)) && (
        // 下から出るシートと確認のモーダルの置き場(ビューポートに固定。器は `lists/list-sheet.tsx` の `SheetFrame` が `absolute` で持つ)。
        <div data-testid="vote-layer" style={{ position: 'fixed', inset: 0, zIndex: Z_VOTE_LAYER }}>
          {sheetOpen && <VoteSheet zBase={Z_VOTE_SHEET} token={token} positions={places.map((place) => place.position)} onClosed={sheetClosed} />}
          {changeConfirmOpen && picking && (
            <VoteChangeDialog
              zBase={Z_VOTE_DIALOG}
              name={pick.nickname}
              pending={pickBusy}
              onCancel={endPick}
              onConfirm={() => void submitPick()}
            />
          )}
        </div>
      )}
    </main>
  )
}
