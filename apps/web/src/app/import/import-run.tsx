'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { sharedListHref } from '@harema/shared/constants'
import { clientEnv } from '@/env/client'
import { asLines } from '@/i18n/lines'
import { HOME_MAP_PATH } from '@/lib/home-path'
import { endRows, endTexts, endTitle, missedGroups } from '@/lib/place-import/messages'
import type { TargetFace } from '@/lib/place-import/target'
import { isSharedTarget, type FinishedImport } from '@/lib/place-import/view'
import { detailHref } from '@/lib/shared-lists/draft-flow'
import { copyText } from '../lists/shared/copy-text'
import { SMALL_BUTTON_STYLE } from '../lists/shared/field-style'
import { SharedToastSlot, useSharedToast } from '../shared-list/shared-toast'
import { BODY, LABEL_JA, META, heading } from '../text-styles'
import { DoneMark, FootNotes, ImportFoot, ImportFrame, Lead, Note, TargetPicture, useImportTexts } from './import-parts'

const MARK_BOX = { flex: 'none', width: 24, display: 'flex', justifyContent: 'center', color: 'var(--fg-1)' } as const

/** 店の入る所の 1 行(絵は、追加先を選ぶ面と同じ)。 */
function DestRow({ face, name, note, mark, children }: { face: TargetFace; name: string; note?: string; mark: ReactNode; children?: ReactNode }) {
  return (
    <li style={{ borderTop: '1px solid var(--border-subtle)', padding: '10px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <TargetPicture face={face} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...BODY, color: 'var(--fg-1)', display: 'block', fontWeight: 700, lineHeight: '24px', overflowWrap: 'anywhere' }}>{name}</span>
          {note !== undefined && <span style={{ ...META, color: 'var(--fg-2)', display: 'block' }}>{note}</span>}
        </span>
        {mark}
      </div>
      {children}
    </li>
  )
}

/** 始めた時の中身(始めた後は、頁の取り直しで選びが変わるので、ここに写して持つ)。 */
export type StartedImport = Pick<FinishedImport, 'rows' | 'target'> & {
  /** 追加先の名前(追加しない時は null)。 */
  targetName: string | null
  /** 番号の無い行の名前(選んだリストの分)。 */
  unresolved: readonly string[]
}

/**
 * 04 取り込み中と 05 取り込んだ後。同じ組み立てで、題と、行の右の印(待ちの印 → 済みの印)だけが替わる。
 * 途中の数は出さない。結果は、この画面を開いている間だけ出す。
 */
export function ImportRun({
  started,
  result,
  resetsAt,
}: {
  started: StartedImport
  /** null = まだ終わっていない。 */
  result: FinishedImport['result'] | null
  /** 1 日の件数が戻る時刻。 */
  resetsAt: string | null
}) {
  const router = useRouter()
  const t = useTranslations('web.placeImport.run')
  const pickT = useTranslations('web.placeImport.pick')
  const targetT = useTranslations('web.placeImport.target')
  const texts = useImportTexts()
  const status = useTranslations('savedPlaceStatus')
  const shared = useTranslations('web.sharedList')
  const toast = useSharedToast()

  const { rows, target, unresolved } = started
  const intoShared = isSharedTarget(target)
  const done: FinishedImport | null = result === null ? null : { rows, target, result }
  const answer = result?.target?.state === 'ok' ? result.target : null
  const ends = done === null ? null : endRows(done)
  const showWant = !intoShared && ends?.saved !== null
  const showTarget = target !== null && ends?.added !== null

  /** 行の右: 待ちの印 → 済みの印。2 つの行の数が違う時は、済みの印の代わりに件数。 */
  const markOf = (count: number | null | undefined) => {
    if (ends === null) {
      return (
        <span style={MARK_BOX}>
          <span className="spinner" aria-hidden="true" />
        </span>
      )
    }
    if (!ends.counts) return <DoneMark />
    return <span style={{ ...heading(20), color: 'var(--fg-1)', flex: 'none' }}>{pickT('count', { n: count ?? 0 })}</span>
  }
  const link = answer?.kind === 'shared' ? sharedListHref(new URL(clientEnv.appUrl).origin, answer.token) : null
  const next =
    done === null
      ? null
      : !intoShared
        ? { label: t('toMap'), href: HOME_MAP_PATH }
        : answer !== null && answer.added > 0
          ? { label: t('toShared'), href: detailHref(answer.id) }
          : null

  const title = done === null ? t('running', { n: rows.length }) : texts([endTitle(done)]).join('')
  const leads = done === null ? [t('closing')] : texts(endTexts(done))
  const missed = done === null ? [] : missedGroups(done, unresolved, resetsAt)
  return (
    <ImportFrame
      title={title}
      titleMargin="8px 0 8px"
      foot={next !== null && <ImportFoot label={next.label} onPress={() => router.push(next.href)} />}
      overlay={<SharedToastSlot toast={toast.toast} visible={toast.visible} onDismiss={toast.dismiss} />}
    >
      {leads.map((line) => (
        <Lead key={line} text={line} />
      ))}
      {(showWant || showTarget) && (
        <section style={{ marginTop: leads.length > 0 ? 28 : 20 }}>
          <h2 style={{ ...LABEL_JA, margin: 0, padding: '0 0 8px' }}>{intoShared ? t('addedTo') : t('savedTo')}</h2>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', borderBottom: '1px solid var(--border-subtle)' }}>
            {showWant && <DestRow face="none" name={status('want_to_go')} mark={markOf(ends?.saved)} />}
            {showTarget && (
              <DestRow
                face={intoShared ? 'shared' : 'list'}
                name={answer?.name ?? started.targetName ?? ''}
                note={intoShared ? targetT('shared') : targetT('list')}
                mark={markOf(ends?.added)}
              >
                {link !== null && (
                  <button
                    type="button"
                    data-testid="import-copy"
                    onClick={() => void copyText(link).then((ok) => toast.show(ok ? 'shared-copied' : 'shared-copy-failed'))}
                    style={{ ...SMALL_BUTTON_STYLE, display: 'block', width: '100%', height: 44, marginTop: 10, fontSize: 14 }}
                  >
                    {shared('link.copy')}
                  </button>
                )}
              </DestRow>
            )}
          </ul>
        </section>
      )}
      {missed.map((group, index) => (
        <section key={index} data-testid="import-missed" style={{ marginTop: 28 }}>
          {group.heading !== null && <h2 style={{ ...LABEL_JA, margin: 0, padding: '0 0 6px' }}>{texts([group.heading])}</h2>}
          <div style={{ paddingBottom: 6 }}>
            {texts(group.texts).map((line) => (
              <Note key={line} text={line} />
            ))}
          </div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', borderBottom: '1px solid var(--border-subtle)' }}>
            {group.names.map((name, row) => (
              <li
                key={row}
                style={{ ...BODY, color: 'var(--fg-1)', minHeight: 44, display: 'flex', alignItems: 'center', borderTop: '1px solid var(--border-subtle)' }}
              >
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </ImportFrame>
  )
}

/** 送った後に、応答だけが切れた時。サーバの処理は続いていることがあるので、もう一度送る口は置かない。 */
export function ImportLost({ target, offline, onReturn }: { target: StartedImport['target']; offline: boolean; onReturn: () => void }) {
  const t = useTranslations('web.placeImport')
  const offlineT = useTranslations('web.map.offline')
  return (
    <ImportFrame
      title={t('lost.heading')}
      titleMargin="8px 0 8px"
      foot={
        <ImportFoot label={t('lost.back')} onPress={onReturn}>
          <FootNotes error={offline ? [t('lost.offline'), offlineT('body')] : []} />
        </ImportFoot>
      }
    >
      {[...asLines(t.raw('lost.notes')), t('lost.mark', { mark: isSharedTarget(target) ? t('target.shared') : t('pick.saved') })].map((line) => (
        <Lead key={line} text={line} />
      ))}
    </ImportFrame>
  )
}
