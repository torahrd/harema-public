import { PLACE_IMPORT_BATCH_MAX, SHARED_LIST_PLACES_MAX } from '@harema/shared/constants'
import type { ImportLimitReason, ImportPlacesInput } from '@harema/shared/validations'
import type { ImportPlaceOutcome, ImportPlacesResult } from '../places/import-core'
import { needsConsentNotice } from '../shared-lists/draft-flow'
import { pickMax, type ImportRow } from './pick'
import type { PlaceImportState } from './read-state'

/** 取り込みの画面が、どの理由・どの行を出すかの表(純粋。文は画面が辞書から引く。harema#119)。 */

/** 画面の段。`lost` = 送った後に、応答だけが切れた(サーバの処理は続いていることがある)。 */
export type ImportStep = 'start' | 'pick' | 'target' | 'running' | 'lost' | 'ended'

/** 取り込みの門が閉じている時に、地図へ移る段か。始めた後の段では、結果を見せるために移らない。 */
export function leavesWhenClosed(open: boolean, step: ImportStep): boolean {
  return !open && (step === 'start' || step === 'pick' || step === 'target')
}

/** 選べる数を決めている上限。`total` = 合計(1 人と全員を分けない)・`used` = 本人が今日もう使った件数。 */
export type ImportLimit =
  | { limit: 'total' | 'all_day'; left: number }
  | { limit: 'user_day'; left: number; used: number }

/** 4 つの残りのうち、一番小さい物。同じ数なら、合計 → 自分の 1 日 → 全員の 1 日の順。 */
export function importLimit({ totalLeft, userDayLeft, allDayLeft }: PlaceImportState): ImportLimit {
  if (totalLeft <= userDayLeft && totalLeft <= allDayLeft) return { limit: 'total', left: totalLeft }
  if (userDayLeft <= allDayLeft) {
    return { limit: 'user_day', left: userDayLeft, used: PLACE_IMPORT_BATCH_MAX - userDayLeft }
  }
  return { limit: 'all_day', left: allDayLeft }
}

/** 「次へ」を押せない理由。`over` = 選んだ数が、選べる数を超えている(頁の取り直しで残りが減った時)。 */
export type PickBlock = { block: 'empty' | 'total' | 'over' } | { block: 'day'; resetsAt: string | null }

/** 「次へ」を押せない理由の全部。空なら押せる。 */
export function pickBlocks(count: number, state: PlaceImportState): PickBlock[] {
  const blocks: PickBlock[] = []
  if (count === 0) blocks.push({ block: 'empty' })
  if (state.dayLeft <= 0) blocks.push({ block: 'day', resetsAt: state.resetsAt })
  if (state.totalLeft <= 0) blocks.push({ block: 'total' })
  if (count > pickMax(state)) blocks.push({ block: 'over' })
  return blocks
}

/** その一時リストに入りきらないか。既に在る店が混ざっていても引かない。新しい一時リストは `placeCount` 0(いつも入る)。 */
export function sharedListIsFull(placeCount: number, count: number): boolean {
  return placeCount + count > SHARED_LIST_PLACES_MAX
}

type Target = ImportPlacesInput['target']

const kindOf = (target: NonNullable<Target>): 'list' | 'shared' =>
  target.kind === 'shared' || target.kind === 'new_shared' ? 'shared' : 'list'

/** 追加先が一時リストか(今ある物でも、新しい物でも)。 */
export const isSharedTarget = (target: Target): boolean => target !== null && kindOf(target) === 'shared'

/** 始める前に出す窓。`notice` = 改定のお知らせ・`share_consent` = 「共有の前に」。 */
export type StartWindow = 'notice' | 'share_consent'

/** 始める前に出す窓を、出す順に。お知らせは一時リストの時だけ(今ある物でも)、「共有の前に」は新しい一時リストだけ。 */
export function startWindows(target: Target, { noticeDue, agreed }: { noticeDue: boolean; agreed: boolean }): StartWindow[] {
  const windows: StartWindow[] = []
  if (needsConsentNotice({ hasUnsaved: isSharedTarget(target), noticeDue, agreed })) windows.push('notice')
  if (target?.kind === 'new_shared') windows.push('share_consent')
  return windows
}

/** サーバへ送る形(店名は入れない)。一時リストの時は、メモも送らない(リンクを開いた人に見えるため)。 */
export function toImportInput(rows: readonly ImportRow[], target: Target): ImportPlacesInput {
  const withMemo = !isSharedTarget(target)
  return {
    places: rows.map(({ placeId, memo }) => ({ googlePlaceId: placeId, memo: withMemo && memo !== '' ? memo : null })),
    target,
  }
}

/** 終わった取り込み。`rows` と `result.outcomes` は 1 対 1。`target` は送った追加先。 */
export type FinishedImport = {
  rows: readonly ImportRow[]
  target: Target
  result: Pick<Extract<ImportPlacesResult, { ok: true }>, 'outcomes' | 'reason' | 'target'>
}

const rowsOf = ({ rows, result }: FinishedImport, outcome: ImportPlaceOutcome): ImportRow[] =>
  rows.filter((_, index) => result.outcomes[index] === outcome)

/** 取り込んだ数。一時リストの時は、一時リストに在る店の数(「行きたい」には保存していない)。 */
export function importedCount(done: FinishedImport): number {
  return rowsOf(done, isSharedTarget(done.target) ? 'added' : 'saved').length
}

/**
 * 結果の行。`kind` = 追加先がリストか一時リストか。`not_made` = 新しい物を作っていない(入れる店が無い・書込の失敗)・
 * `not_added` = 今あるリストへの書込が失敗した(`count` は、選んだ店のうち、保存済みだった店)。
 */
export type EndLine =
  | { line: 'saved' | 'already' | 'memo_cut'; count: number }
  | { line: 'added' | 'full' | 'gone' | 'limit'; kind: 'list' | 'shared'; count: number }
  | { line: 'not_made'; kind: 'list' | 'shared' }
  | { line: 'not_added'; kind: 'list'; count: number }

/** 結果の行を、上から順に。0 件の行は出さない。 */
export function endLines(done: FinishedImport): EndLine[] {
  const saved = rowsOf(done, 'saved')
  const already = rowsOf(done, 'already').length
  const lines: EndLine[] = [
    { line: 'saved', count: saved.length },
    { line: 'already', count: already },
    { line: 'memo_cut', count: saved.filter((row) => row.memoCut).length },
  ]
  if (done.target !== null) {
    const kind = kindOf(done.target)
    const answer = done.result.target
    if (answer === null) {
      if (!('id' in done.target)) lines.push({ line: 'not_made', kind })
      // 一時リストの時は、どの店も失敗の段に名前が出る
      else if (kind === 'list') lines.push({ line: 'not_added', kind, count: already })
    } else if (answer.state === 'ok') {
      lines.push({ line: 'added', kind, count: answer.added }, { line: 'full', kind, count: answer.full })
    } else {
      // 入れられなかった数。リストの時は「行きたい」に在る店、一時リストの時はどこにも入っていない店
      const missed = kind === 'shared' ? rowsOf(done, 'not_added').length : saved.length + already
      lines.push({ line: answer.state, kind, count: missed })
    }
  }
  return lines.filter((line) => !('count' in line) || line.count > 0)
}

/**
 * 「取り込めなかった店」の段(店の名前つき)。`limit` = 件数の上限(理由は `reason`)・`quota` = Google の上限・
 * `shared_full` = 一時リストの店の数を超えた・`unresolved` = 番号の無い行。
 */
export type EndSection =
  | { section: 'not_food' | 'not_found' | 'failed' | 'quota' | 'shared_full' | 'unresolved'; names: string[] }
  | { section: 'limit'; reason: ImportLimitReason | null; names: string[] }

/** 「取り込めなかった店」の段を、上から順に。0 件の段は出さない。 */
export function endSections(done: FinishedImport, unresolved: readonly string[]): EndSection[] {
  const { reason, target } = done.result
  const names = (outcome: ImportPlaceOutcome): string[] => rowsOf(done, outcome).map((row) => row.name)
  const sections: EndSection[] = [
    { section: 'not_food', names: names('not_food') },
    { section: 'not_found', names: names('not_found') },
    { section: 'failed', names: names('failed') },
    { section: 'limit', reason, names: names('limit') },
    { section: 'quota', names: names('quota') },
    // 一時リストが無くなった・作れなかった時は、数の行(`endLines`)で出す
    { section: 'shared_full', names: target?.state === 'ok' ? names('not_added') : [] },
    { section: 'unresolved', names: [...unresolved] },
  ]
  return sections.filter((section) => section.names.length > 0)
}
