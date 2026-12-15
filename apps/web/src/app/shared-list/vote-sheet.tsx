'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { clipSharedListNicknameInput, sharedListNicknameSchema } from '@harema/shared/validations'
import { asLines } from '@/i18n/lines'
import { JpText } from '../_ui/jp-text'
import { SheetFrame, type SheetFrameApi } from '../lists/list-sheet'
import { fieldStyle } from '../lists/shared/field-style'
import { LABEL_JA, META } from '../text-styles'
import { checkVoteNickname, voteSharedList } from './actions'
import type { SharedToastVariant } from './shared-toast'
import { VoteCancelDialog } from './vote-dialogs'

/**
 * ニックネームを入れるシート(V-6-2・V-6-4・V-6-6・V-6-7 の 1・V-6-w。頭の「投票する」から)。器・欄・ボタンの値は一時リストを作るシート
 * (`lists/shared/create-sheet.tsx`)と同じ。上から: 題「投票する」・欄(薄い字「例: たなか」・補足は辞書の配列を行ごとに)・説明・[ボタンの上の誤りの文]・ボタン。
 * - 欄は入力のたびに `clipSharedListNicknameInput`(保存する形が 15 字に収まる所で切る。見せるのは入力のままの字)。
 *   空・空白だけ(保存する形が 1〜15 字・許す文字でない間)は「次へ」を押せない。
 * - 「次へ」: Server Action `checkVoteNickname`(書かない)。新しい名前(`new`)→ シートを閉じて店を選ぶ形へ(`onClosed`)。
 *   上限(`full`)→ ボタンの上に `vote.full`。前に投票した名前(`voted`)→ 欄の補足と入れ替えて `vote.used`(誤りの文と同じ出し方と色)・
 *   ボタンが「投票先を変更する」(店が 2 つ以上の時だけ)と「投票を取り消す」に替わる。名前を入れ直すと消えて「次へ」に戻る。
 * - 「投票先を変更する」: シートを閉じて、今の投票先を選んだ状態の選ぶ形へ。
 * - 「投票を取り消す」: シートの上に確認のモーダル。「取り消す」→ 取り消しの Server Action → シートを閉じて知らせ。失敗はモーダルを閉じて
 *   シートに戻り、ボタンの上に `vote.failed`。モーダルの「キャンセル」は何も変えずにモーダルとシートを閉じる。
 * - 失敗(通信・形・同じ名前が先に入っていた等)は `vote.failed` 1 文。リストが見られなくなっていたら閉じて `notice.gone` の知らせ。
 * ブラウザには何も書かない(入れた名前は state だけ。Cookie・localStorage を使わない)。ニックネームをログに出さない。
 */

export type VoteSheetResult =
  | { kind: 'none' }
  | { kind: 'pick'; mode: 'cast'; nickname: string }
  | { kind: 'pick'; mode: 'change'; nickname: string; current: number }
  | { kind: 'done'; toast: SharedToastVariant; refresh: boolean }

type Used = { nickname: string; position: number; number: number }

const FIELD_ID = 'vote-nickname'

export function VoteSheet({
  zBase,
  token,
  positions,
  onClosed,
}: {
  zBase: number
  token: string
  /** 画面の店の並び(DB の `position`)。前に投票した店の通し番号(並びの何番目か)を出すのに使う。 */
  positions: readonly number[]
  onClosed: (result: VoteSheetResult) => void
}) {
  const router = useRouter()
  const t = useTranslations('web.sharedList.vote')
  const view = useTranslations('web.sharedList.view')
  const resultRef = useRef<VoteSheetResult>({ kind: 'none' })

  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'full' | 'failed' | null>(null)
  const [used, setUsed] = useState<Used | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)

  const parsed = sharedListNicknameSchema.safeParse(value)
  const canNext = parsed.success && !busy
  const canChange = positions.length >= 2

  const edit = (next: string) => {
    setValue(clipSharedListNicknameInput(next))
    if (error !== null) setError(null)
    if (used !== null) setUsed(null)
  }

  const finish = (api: SheetFrameApi, result: VoteSheetResult) => {
    resultRef.current = result
    api.close()
  }

  const goNext = async (api: SheetFrameApi) => {
    if (!parsed.success || busy) return
    const nickname = parsed.data
    setBusy(true)
    setError(null)
    try {
      const result = await checkVoteNickname({ token, nickname })
      if (result.ok) {
        if ('position' in result) {
          const index = positions.indexOf(result.position)
          setUsed({ nickname, position: result.position, number: (index >= 0 ? index : result.position) + 1 })
        } else if (result.state === 'new') {
          finish(api, { kind: 'pick', mode: 'cast', nickname })
        } else {
          setError('full')
        }
        return
      }
      if (result.reason === 'gone') finish(api, { kind: 'done', toast: 'shared-gone', refresh: false })
      else setError('failed')
    } catch {
      setError('failed')
    } finally {
      setBusy(false)
    }
  }

  const confirmCancel = async (api: SheetFrameApi) => {
    if (used === null || busy) return
    setBusy(true)
    try {
      const result = await voteSharedList({ token, nickname: used.nickname, action: 'cancel' })
      setCancelOpen(false)
      if (result.ok) {
        finish(api, { kind: 'done', toast: 'shared-vote-cancelled', refresh: true })
      } else if (result.reason === 'gone') {
        finish(api, { kind: 'done', toast: 'shared-gone', refresh: false })
      } else {
        // 票が既に無かった(別の人が取り消した・作成者が店を外した)ことがある。画面を読み直し、失敗の文をボタンの上に出す。
        setError('failed')
        router.refresh()
      }
    } catch {
      setCancelOpen(false)
      setError('failed')
    } finally {
      setBusy(false)
    }
  }

  const helpLines = asLines(t.raw('nicknameHelp'))

  return (
    <SheetFrame
      zBase={zBase}
      title={view('vote')}
      onClosed={() => onClosed(resultRef.current)}
      holdBaseline
      lockClose={busy}
      overlay={(api) =>
        cancelOpen && used !== null ? (
          <VoteCancelDialog
            zBase={zBase + 10}
            name={used.nickname}
            pending={busy}
            onCancel={() => {
              setCancelOpen(false)
              api.close()
            }}
            onConfirm={() => void confirmCancel(api)}
          />
        ) : null
      }
      footer={(api) => (
        <>
          {error !== null && (
            <p role="alert" data-testid="vote-error" style={{ margin: '0 0 12px', ...META, color: 'var(--akane-text)' }}>
              <JpText text={error === 'full' ? t('full') : t('failed')} />
            </p>
          )}
          {used === null ? (
            <button
              type="button"
              className="btn-hairline"
              data-testid="vote-next"
              disabled={!canNext}
              aria-busy={busy}
              onClick={() => void goNext(api)}
              style={canNext ? undefined : { opacity: 0.5, cursor: 'default' }}
            >
              {t('next')} <span className="arrow">→</span>
            </button>
          ) : (
            <>
              {canChange && (
                <button
                  type="button"
                  className="btn-hairline"
                  data-testid="vote-to-change"
                  disabled={busy}
                  onClick={() => finish(api, { kind: 'pick', mode: 'change', nickname: used.nickname, current: used.position })}
                  style={busy ? { opacity: 0.5, cursor: 'default' } : undefined}
                >
                  {t('toChange')} <span className="arrow">→</span>
                </button>
              )}
              <button
                type="button"
                className="btn"
                data-testid="vote-undo"
                disabled={busy}
                onClick={() => setCancelOpen(true)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  justifyContent: 'center',
                  marginTop: canChange ? 10 : 0,
                  color: 'var(--akane-text)',
                  ...(busy ? { opacity: 0.5, cursor: 'default' } : null),
                }}
              >
                {t('undo')}
              </button>
            </>
          )}
        </>
      )}
    >
      {(api) => (
        <div style={{ opacity: busy ? 0.5 : 1 }}>
          <label htmlFor={FIELD_ID} style={{ display: 'block', ...LABEL_JA, margin: '4px 0 8px' }}>
            {t('nicknameLabel')}
          </label>
          <input
            id={FIELD_ID}
            className="sheet-field"
            data-testid="vote-nickname"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="next"
            value={value}
            disabled={busy}
            placeholder={t('nicknamePlaceholder')}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(event) => edit(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && used === null) {
                event.preventDefault()
                void goNext(api)
              }
            }}
            style={fieldStyle(focused)}
          />
          {used === null ? (
            <p style={{ margin: '7px 0 0', ...META, color: 'var(--fg-2)' }}>
              {helpLines.map((line) => (
                <span key={line} style={{ display: 'block' }}>
                  <JpText text={line} />
                </span>
              ))}
            </p>
          ) : (
            // 欄の補足と入れ替えて出す(作成するシートの誤りの文と同じ出し方と色)。
            <p role="alert" data-testid="vote-used" style={{ margin: '7px 0 0', ...META, color: 'var(--akane-text)' }}>
              <JpText text={t('used', { name: used.nickname, n: used.number })} />
            </p>
          )}
          <p style={{ margin: '18px 0 12px', ...META, color: 'var(--fg-2)' }}>
            <JpText text={t('info')} />
          </p>
        </div>
      )}
    </SheetFrame>
  )
}
