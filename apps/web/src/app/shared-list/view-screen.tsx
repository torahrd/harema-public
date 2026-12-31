'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { memoFontClass } from '../memo/fonts'
import { useTempDate } from '../memo/temp/temp-ui'
import { useMemoForm } from '../memo/use-memo-wide'
import { voteSharedList } from './actions'
import { GuestList, type GuestPlace } from './guest-list'
import { GuestShop } from './guest-shop'
import { ImportButton, ImportConfirm } from './import-button'
import { SharedToastSlot, useSharedToast, type SharedToastVariant } from './shared-toast'
import { VoteCancelDialog, VoteChangeDialog } from './vote-dialogs'
import { VoteSheet } from './vote-sheet'
import '../memo/memo.css'
import './guest.css'

/**
 * 一時リストを受け取った人の画面(ログインなし)。サーバの `s/[token]/page.tsx` が読んだ値を受けて描く。
 * 一覧(名前・期限・店ごとの場所と票とメモ・丸)と、押した 1 店の画面(地図・メモ・出典)。広い画面では、左に一覧・右に店。
 * - 投票は、丸か店の画面の「投票する」→ ニックネームの窓(`vote-sheet.tsx`)の 1 回で済む。投票した後は、別の店の丸で変更の確かめ、
 *   「投票を取り消す」で取り消しの確かめが出る。投票した店の丸をもう一度押しても、何も起きない。
 *   書き込みが通ったら、`router.refresh()` で読み直して DB の数と名前を出す。
 * - 投票した店とニックネームは、画面を開いている間だけ覚える。ブラウザには何も残さない(Cookie も端末の保存も使わない)。
 * - 色・字・部品はメモのアプリの物。地図の SDK と店の API は呼ばない(地図は、開いている 1 店の Maps Embed の枠だけ)。
 */

/** 今出ている窓。 */
type Over =
  | { kind: 'vote'; rowId: string }
  /** `rowId` は、変える先の店。 */
  | { kind: 'change'; rowId: string; nickname: string }
  | { kind: 'cancel'; nickname: string }
  | { kind: 'import' }

/** 履歴に置く、開いている店の印(電話の幅だけ。戻る操作で一覧へ戻る)。 */
const SHOP_STATE = 'guestShop'

function shopInHistory(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !(SHOP_STATE in state)) return null
  const id = state[SHOP_STATE]
  return typeof id === 'string' ? id : null
}

export function ViewScreen({
  token,
  name,
  expiresAt,
  places,
}: {
  token: string
  name: string
  /** ISO 8601。 */
  expiresAt: string
  places: readonly GuestPlace[]
}) {
  const t = useTranslations('web.sharedList')
  const router = useRouter()
  const phone = useMemoForm() === 'phone'
  const { until } = useTempDate()
  const { toast, visible, show, dismiss } = useSharedToast()
  const rootRef = useRef<HTMLElement>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [mine, setMine] = useState<{ nickname: string; rowId: string } | null>(null)
  /** 前に書いたニックネーム。取り消した後も、開いている間は残す。 */
  const [nickname, setNickname] = useState('')
  const [over, setOver] = useState<Over | null>(null)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)

  const opened = places.find(({ rowId }) => rowId === openId)
  // 作った人が、投票した店を外したことがある。
  const voted = mine === null ? undefined : places.find(({ rowId }) => rowId === mine.rowId)
  const target = over?.kind === 'vote' ? places.find(({ rowId }) => rowId === over.rowId) : undefined
  const covered = over !== null && (over.kind !== 'vote' || target !== undefined)

  /** 今の履歴の項目が、店を開いて積んだ物か。 */
  const markedRef = useRef(false)
  const open = (rowId: string) => {
    setOpenId(rowId)
    if (!phone) return
    window.history.pushState({ [SHOP_STATE]: rowId }, '')
    markedRef.current = true
  }
  const close = useCallback(() => {
    if (shopInHistory(window.history.state) === null) setOpenId(null)
    else window.history.back()
  }, [])
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const id = shopInHistory(event.state)
      markedRef.current = id !== null
      setOpenId(id)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // 読み直し(router.refresh)は、Next.js が履歴の項目を自分の物だけに書き換えて、店の印を消す。消えたままだと、「戻る」で閉じた後に項目が 1 つ残る。
  useEffect(() => {
    if (openId === null || !markedRef.current || shopInHistory(window.history.state) !== null) return
    window.history.replaceState({ ...window.history.state, [SHOP_STATE]: openId }, '')
  }, [places, openId])

  // 電話の幅では、店が一覧の上に重なる。開いたら焦点を「戻る」へ、閉じたら押した店へ。
  const shownRef = useRef<string | null>(null)
  useEffect(() => {
    if (!phone) return
    const before = shownRef.current
    shownRef.current = openId
    const root = rootRef.current
    if (root === null || before === openId) return
    const next =
      openId !== null
        ? root.querySelector<HTMLElement>('[data-guest-back]')
        : [...root.querySelectorAll<HTMLElement>('[data-open]')].find((row) => row.dataset.open === before)
    next?.focus({ preventScroll: true })
  }, [openId, phone])
  useEffect(() => {
    if (!phone || openId === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phone, openId, close])

  /** 窓を閉じて知らせを出す。`reread` は、DB の今の値を読み直す時。 */
  const end = (variant: SharedToastVariant, reread: boolean) => {
    setOver(null)
    show(variant)
    if (reread) router.refresh()
  }
  const check = (rowId: string) => {
    if (voted === undefined || mine === null) setOver({ kind: 'vote', rowId })
    else if (voted.rowId !== rowId) setOver({ kind: 'change', rowId, nickname: mine.nickname })
  }

  /** 変更と取り消し。確かめの窓の右のボタンから。 */
  const send = async (next: Extract<Over, { kind: 'change' | 'cancel' }>) => {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    try {
      const result = await voteSharedList(
        next.kind === 'change'
          ? { token, nickname: next.nickname, action: 'change', rowId: next.rowId }
          : { token, nickname: next.nickname, action: 'cancel' },
      )
      if (result.ok) {
        setNickname(next.nickname)
        setMine(next.kind === 'change' ? { nickname: next.nickname, rowId: next.rowId } : null)
        end(next.kind === 'change' ? 'shared-vote-changed' : 'shared-vote-cancelled', true)
      } else if (result.reason === 'gone') end('shared-gone', false)
      else {
        // 票が既に無い(同じニックネームの人が取り消した・作った人が店を外した)ことがある。読み直して、今の票を出す。
        end('shared-vote-failed', true)
      }
    } catch {
      end('shared-vote-failed', false)
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }

  const openedOnPhone = phone && opened !== undefined
  return (
    <main ref={rootRef} className={`memo guest ${memoFontClass}`}>
      <SharedToastSlot toast={toast} visible={visible} onDismiss={dismiss} />
      <div className="guest-list" inert={covered || openedOnPhone}>
        <GuestList
          name={name}
          until={until(expiresAt)}
          places={places}
          checkedId={voted?.rowId ?? target?.rowId ?? null}
          onOpen={open}
          onCheck={check}
        >
          {voted !== undefined && mine !== null && (
            <div className="mt-side guest-undo">
              <button
                type="button"
                className="mt-link memo-press"
                data-testid="vote-undo"
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  setOver({ kind: 'cancel', nickname: mine.nickname })
                }}
              >
                {t('vote.undo')}
              </button>
            </div>
          )}
          <div className="mt-side guest-save">
            <ImportButton onPress={() => setOver({ kind: 'import' })} />
          </div>
        </GuestList>
      </div>
      {opened !== undefined && (
        <section key={opened.rowId} className="guest-shop" inert={covered} aria-label={opened.name ?? t('temp.viewOnMap')}>
          <GuestShop
            place={opened}
            voted={voted?.rowId === opened.rowId}
            onBack={close}
            onVote={() => check(opened.rowId)}
          />
        </section>
      )}
      {target !== undefined && (
        <VoteSheet
          key={target.rowId}
          token={token}
          place={target}
          places={places}
          nickname={nickname}
          onClose={() => setOver(null)}
          onVoted={(written) => {
            setNickname(written)
            setMine({ nickname: written, rowId: target.rowId })
            end('shared-voted', true)
          }}
          onGone={() => end('shared-gone', false)}
          onLimit={() => end('shared-vote-limit', true)}
          onStale={() => end('shared-vote-failed', true)}
          onUndo={(written) => setOver({ kind: 'cancel', nickname: written })}
          onChange={(written) => setOver({ kind: 'change', rowId: target.rowId, nickname: written })}
        />
      )}
      {over?.kind === 'change' && (
        <VoteChangeDialog name={over.nickname} pending={pending} onCancel={() => setOver(null)} onConfirm={() => void send(over)} />
      )}
      {over?.kind === 'cancel' && (
        <VoteCancelDialog name={over.nickname} pending={pending} onCancel={() => setOver(null)} onConfirm={() => void send(over)} />
      )}
      {over?.kind === 'import' && (
        <ImportConfirm token={token} count={places.length} onClose={() => setOver(null)} onToast={show} />
      )}
    </main>
  )
}
