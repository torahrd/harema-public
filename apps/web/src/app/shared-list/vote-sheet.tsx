'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { legalPath, matchLocale } from '@harema/shared/i18n'
import { clipSharedListNicknameInput, sharedListNicknameSchema } from '@harema/shared/validations'
import { TempLines, TempSheet } from '../memo/temp/temp-ui'
import { checkVoteNickname, voteSharedList } from './actions'
import type { GuestPlace } from './guest-list'

/**
 * ニックネームの窓。丸か「投票する」を押すと出て、「〈店〉に投票する」で投票まで済ませる。
 * - 欄は、保存する形が 15 字に収まる所で切る。空・拒む字の間は押せない。
 * - 前に投票したニックネームなら、「投票を取り消す」と「投票先を変更する」に替わる(同じ店に投票していた時は、取り消すだけ)。
 *   ニックネームを書き直すと戻る。どちらも、この窓を閉じて、確かめの窓へ移る。
 * - 100 人に達していたら、その文に替わる。失敗の文は、ボタンの上に出る。
 * ブラウザには何も残さない(書いた名前は画面を開いている間だけ覚える)。ニックネームをログに出さない。
 */
export function VoteSheet({
  token,
  place,
  places,
  nickname: start,
  onClose,
  onVoted,
  onGone,
  onLimit,
  onStale,
  onUndo,
  onChange,
}: {
  token: string
  /** 投票する店。 */
  place: GuestPlace
  places: readonly GuestPlace[]
  /** この画面で前に書いたニックネーム。 */
  nickname: string
  onClose: () => void
  onVoted: (nickname: string) => void
  onGone: () => void
  /** 押した時に 100 人に達した。 */
  onLimit: () => void
  /** 店が、開いた後に外されていた。 */
  onStale: () => void
  onUndo: (nickname: string) => void
  onChange: (nickname: string) => void
}) {
  const t = useTranslations('web.sharedList')
  const drawer = useTranslations('web.drawer')
  const locale = matchLocale([useLocale()])
  const [value, setValue] = useState(start)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [said, setSaid] = useState<'full' | 'failed' | null>(null)
  const [used, setUsed] = useState<{ nickname: string; position: number } | null>(null)
  const parsed = sharedListNicknameSchema.safeParse(value)

  const edit = (next: string) => {
    setValue(clipSharedListNicknameInput(next))
    setSaid(null)
    setUsed(null)
  }
  const press = async () => {
    if (!parsed.success || busyRef.current || used !== null) return
    const nickname = parsed.data
    busyRef.current = true
    setBusy(true)
    setSaid(null)
    try {
      const status = await checkVoteNickname({ token, nickname })
      if (!status.ok) {
        if (status.reason === 'gone') onGone()
        else setSaid('failed')
        return
      }
      if (status.state === 'voted') {
        setUsed({ nickname, position: status.position })
        return
      }
      if (status.state === 'full') {
        setSaid('full')
        return
      }
      const result = await voteSharedList({ token, nickname, action: 'cast', rowId: place.rowId })
      if (result.ok) onVoted(nickname)
      else if (result.reason === 'gone') onGone()
      else if (result.reason === 'limit') onLimit()
      else if (result.reason === 'stale') onStale()
      else setSaid('failed')
    } catch {
      setSaid('failed')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const usedAt = used === null ? undefined : places.find(({ position }) => position === used.position)
  const usedText =
    used === null
      ? ''
      : usedAt === undefined || usedAt.name === null
        ? t('temp.usedUnknown', { name: used.nickname })
        : t('temp.used', { name: used.nickname, shop: usedAt.name })
  const label = place.name === null ? t('temp.voteForThis') : t('temp.voteFor', { shop: place.name })
  return (
    <TempSheet label={label} busy={busy} onClose={onClose}>
      <label className="mt-note">
        {t('vote.nicknameLabel')}
        <input
          className="guest-nickname"
          data-testid="vote-nickname"
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="done"
          value={value}
          readOnly={busy}
          placeholder={t('vote.nicknamePlaceholder')}
          onChange={(event) => edit(event.target.value)}
          onKeyDown={(event) => {
            // Safari は変換を確定する Enter を keyCode 229 で送る。
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault()
            void press()
          }}
        />
      </label>
      {used !== null ? (
        <div role="alert" data-testid="vote-used" className="mt-note guest-info guest-used">
          <TempLines text={usedText} />
        </div>
      ) : said === 'full' ? (
        <div role="alert" data-testid="vote-error" className="mt-note guest-info">
          <TempLines text={t('vote.full')} />
        </div>
      ) : (
        <div className="mt-note guest-info">
          <TempLines text={t('vote.info')} />
        </div>
      )}
      {said === 'failed' && (
        <div role="alert" data-testid="vote-error" className="mt-note guest-strong">
          <TempLines text={t('vote.failed')} />
        </div>
      )}
      {used !== null ? (
        <div className="mt-actions">
          <button type="button" className="mt-sub memo-press" onClick={() => onUndo(used.nickname)}>
            {t('vote.undo')}
          </button>
          {usedAt?.rowId !== place.rowId && (
            <button type="button" className="memo-press" onClick={() => onChange(used.nickname)}>
              {t('vote.toChange')}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-actions" data-end={said === 'full' ? '' : undefined}>
          {said !== 'full' && (
            <a href={legalPath(locale, 'privacy')} target="_blank" rel="noopener" className="mt-link guest-privacy memo-press">
              {drawer('linkPrivacy')}
            </a>
          )}
          <button type="button" className="memo-press" disabled={!parsed.success || busy} aria-busy={busy} onClick={() => void press()}>
            <bdi>{label}</bdi>
          </button>
        </div>
      )}
    </TempSheet>
  )
}
