'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { readPlaceImportFiles, type PlaceImportList } from '@harema/shared/place-import'
import { FullViewportShell } from '@/app/full-viewport-shell'
import { asLines } from '@/i18n/lines'
import { HOME_MAP_PATH } from '@/lib/home-path'
import type { ListChoice } from '@/lib/lists/list-selection'
import type { ImportReadError } from '@/lib/place-import/messages'
import { dropImported, initialPick, initialTargetName, mergeSelections, pickMax, type Picked } from '@/lib/place-import/pick'
import type { PlaceImportState } from '@/lib/place-import/read-state'
import { INITIAL_TARGET_FORM, resolveTarget } from '@/lib/place-import/target'
import {
  leavesWhenClosed,
  pickBlocks,
  startWindows,
  toImportInput,
  type FinishedImport,
  type ImportStep,
  type StartWindow,
} from '@/lib/place-import/view'
import type { SharedListSummary } from '@/lib/shared-lists/summary'
import { leaveToLogin } from '@/lib/session-ended'
import { useColorMode } from '../lists/list-mark'
import { ShareConsentWindow } from '../lists/shared/share-consent-window'
import { ConsentNoticeDialog, type ConsentNoticeContent } from '../map/consent-notice-dialog'
import { importPlaces } from './import-actions'
import { ImportPick } from './import-pick'
import { ImportLost, ImportRun, type StartedImport } from './import-run'
import { ImportStart } from './import-start'
import { ImportTarget } from './import-target'

/** 窓の重なり。改定のお知らせ(`consent-notice-dialog.tsx`)と同じ。 */
const WINDOW_Z = 50

const OPEN_FIRST: ReadonlySet<number> = new Set([0])

/**
 * Google マップの保存リストの取り込みの画面(web だけ・`/import`。harema#119)。
 * ファイル → 店 → 追加先 → 取り込み中 → 取り込んだ後。選んだ全部を 1 回で送り、残りは持ち越さない。
 * ファイル・店名・URL は端末の中だけで使う(送るのは Place ID・メモ・追加先。`toImportInput`)。
 *
 * 頁の取り直し(`router.refresh()`)は `refreshPage` の 1 か所だけ。圏外では呼ばない(選んだファイルと選びが消えるため)。
 */
export function ImportScreen({
  state,
  lists,
  sharedLists,
  savedPlaceIds,
  sharedPlaceIds,
  consentNotice,
}: {
  state: PlaceImportState
  /** 自分のリスト。null = リストの門が閉じている・読めなかった(リストの面を出さない)。 */
  lists: readonly ListChoice[] | null
  /** 自分の一時リスト。null = 門が閉じている(一時リストの面を出さない)。 */
  sharedLists: readonly SharedListSummary[] | null
  savedPlaceIds: readonly string[]
  sharedPlaceIds: readonly string[]
  /** 改定のお知らせの中身(お知らせが要る人だけ)。一時リストに入れる時に、先に出す。 */
  consentNotice: ConsentNoticeContent | null
}) {
  const router = useRouter()
  const t = useTranslations('web.placeImport')
  const common = useTranslations('web.common')
  const colorMode = useColorMode()

  const [step, setStep] = useState<ImportStep>('start')
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState<ImportReadError | null>(null)
  const [file, setFile] = useState<readonly PlaceImportList[]>([])
  const [picked, setPicked] = useState<Picked>(initialPick)
  const [opened, setOpened] = useState(OPEN_FIRST)
  const [form, setForm] = useState(INITIAL_TARGET_FORM)
  const [openWindow, setOpenWindow] = useState<StartWindow | null>(null)
  const [noticeAgreed, setNoticeAgreed] = useState(false)
  const [checked, setChecked] = useState(false)
  const [startFailed, setStartFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  const [started, setStarted] = useState<StartedImport | null>(null)
  const [result, setResult] = useState<FinishedImport['result'] | null>(null)

  // 頁を取り直したら、もう入った店を選びから外す(ほかの選びは残す)
  const [seen, setSeen] = useState({ savedPlaceIds, sharedPlaceIds })
  if (seen.savedPlaceIds !== savedPlaceIds || seen.sharedPlaceIds !== sharedPlaceIds) {
    setSeen({ savedPlaceIds, sharedPlaceIds })
    setPicked(
      dropImported(picked, { shared: new Set(seen.sharedPlaceIds) }, { saved: new Set(savedPlaceIds), shared: new Set(sharedPlaceIds) }),
    )
  }

  const context = useMemo(
    () => ({ saved: new Set(savedPlaceIds), shared: new Set(sharedPlaceIds), max: pickMax(state) }),
    [savedPlaceIds, sharedPlaceIds, state],
  )
  const merged = useMemo(() => mergeSelections(file, picked), [file, picked])
  const firstName = initialTargetName(file, picked)
  const count = merged.rows.length
  const choice = resolveTarget(form, { lists, sharedLists, count, firstName, colorMode })
  const hasTarget = lists !== null || sharedLists !== null
  const blocked = pickBlocks(count, state).length > 0
  const startError = startFailed ? asLines(common.raw('errorTryLater')) : []

  /** 頁を取り直す。圏外なら何もせず false。 */
  const refreshPage = useCallback((): boolean => {
    if (!navigator.onLine) return false
    router.refresh()
    return true
  }, [router])

  // 門が閉じたら地図へ移る。始めた後の段では、結果を見せるために移らない
  const leaves = leavesWhenClosed(state.open, step)
  useEffect(() => {
    if (leaves) router.replace(HOME_MAP_PATH)
  }, [leaves, router])

  // 開いたまま 1 日の件数が戻る時刻を過ぎたら、残りを取り直す
  const { resetsAt } = state
  useEffect(() => {
    if (resetsAt === null) return
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() >= Date.parse(resetsAt)) refreshPage()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [resetsAt, refreshPage])

  const openFiles = async (files: readonly File[]) => {
    if (reading) return
    setReading(true)
    setReadError(null)
    try {
      const read = await readPlaceImportFiles(files)
      if (!read.ok) {
        setReadError(read.reason)
        return
      }
      if (read.lists.length === 0) {
        setReadError('no_lists')
        return
      }
      setFile(read.lists)
      setPicked(initialPick())
      setOpened(OPEN_FIRST)
      setForm(INITIAL_TARGET_FORM)
      setStartFailed(false)
      setStep('pick')
    } catch {
      setReadError('broken')
    } finally {
      setReading(false)
    }
  }

  const targetNameOf = (target: StartedImport['target']): string | null => {
    if (target === null) return null
    if ('name' in target) return target.name
    return [...(lists ?? []), ...(sharedLists ?? [])].find(({ id }) => id === target.id)?.name ?? null
  }

  const run = async () => {
    const { target } = choice
    if (target === undefined) return
    const { rows, unresolved } = merged
    setOpenWindow(null)
    setStartFailed(false)
    setResult(null)
    setStarted({ rows, target, targetName: targetNameOf(target), unresolved })
    setStep('running')
    let answer: Awaited<ReturnType<typeof importPlaces>>
    try {
      answer = await importPlaces(toImportInput(rows, target))
    } catch {
      // 応答だけが切れた。サーバの処理は続いていることがあるので、送り直さない
      setOffline(false)
      setStep('lost')
      return
    }
    if (answer.ok) {
      setResult(answer)
      setStep('ended')
      return
    }
    if (answer.reason === 'unauthenticated') {
      leaveToLogin()
      return
    }
    // 始められなかった。選びと入力は残し、始めた所へ戻る
    setStep(hasTarget ? 'target' : 'pick')
    if (answer.reason === 'consent_required' && consentNotice !== null) {
      // お知らせを出した後に改定が新しくなった。お知らせを出し直す
      setNoticeAgreed(false)
      setOpenWindow('notice')
      return
    }
    setStartFailed(true)
    // 門が閉じた・お知らせの文を頁が持っていない時は、頁を取り直して今の状態にする(閉じていれば、地図へ移る)
    if (answer.reason === 'closed' || answer.reason === 'consent_required') refreshPage()
  }

  /** 始める。要る窓が在れば、先に出す(改定のお知らせ → 「共有の前に」)。 */
  const begin = (agreed: boolean) => {
    if (blocked || choice.target === undefined) return
    const [first] = startWindows(choice.target, { noticeDue: consentNotice !== null, agreed })
    if (first === undefined) {
      void run()
      return
    }
    setChecked(false)
    setOpenWindow(first)
  }

  if (leaves) return <FullViewportShell>{null}</FullViewportShell>

  switch (step) {
    case 'start':
      return (
        <ImportStart
          hasTarget={hasTarget}
          reading={reading}
          state={state}
          readError={readError}
          onFiles={(files) => void openFiles(files)}
        />
      )
    case 'pick':
      return (
        <ImportPick
          hasTarget={hasTarget}
          back={{ label: t('start.heading'), onBack: () => setStep('start') }}
          lists={file}
          picked={picked}
          context={context}
          state={state}
          opened={opened}
          onPicked={setPicked}
          onOpened={setOpened}
          mainLabel={hasTarget ? t('pick.next') : t('target.begin')}
          overlaps={merged.overlaps}
          // 追加先を選ぶ所で出した文は、戻った先のここでは出さない
          startError={hasTarget ? [] : startError}
          onNext={() => {
            if (!hasTarget) {
              begin(noticeAgreed)
              return
            }
            setStartFailed(false)
            setStep('target')
          }}
        />
      )
    case 'target':
      return (
        <ImportTarget
          back={{ label: t('pick.heading'), onBack: () => setStep('pick') }}
          form={form}
          onForm={setForm}
          choice={choice}
          lists={lists}
          sharedLists={sharedLists}
          count={count}
          firstName={firstName}
          colorMode={colorMode}
          blocked={blocked}
          hasMemo={merged.rows.some((row) => row.memo !== '')}
          startError={startError}
          onBegin={() => begin(noticeAgreed)}
          overlay={
            openWindow === 'notice' && consentNotice !== null ? (
              <ConsentNoticeDialog
                notice={consentNotice}
                onAgreed={() => {
                  setNoticeAgreed(true)
                  setOpenWindow(null)
                  begin(true)
                }}
              />
            ) : openWindow === 'share_consent' ? (
              <ShareConsentWindow
                zBase={WINDOW_Z}
                checked={checked}
                busy={false}
                onCheckedChange={setChecked}
                onSubmit={() => void run()}
                onCancel={() => setOpenWindow(null)}
              />
            ) : null
          }
        />
      )
    case 'running':
    case 'ended':
      return started === null ? null : <ImportRun started={started} result={result} resetsAt={state.resetsAt} />
    case 'lost':
      return (
        <ImportLost
          target={started?.target ?? null}
          offline={offline}
          onReturn={() => {
            if (!refreshPage()) {
              setOffline(true)
              return
            }
            setStep('pick')
          }}
        />
      )
  }
}
