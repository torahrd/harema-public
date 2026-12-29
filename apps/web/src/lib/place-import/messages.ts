import { PLACE_IMPORT_BATCH_MAX } from '@harema/shared/constants'
import type { PlaceImportFileError } from '@harema/shared/place-import'
import { formatSharedDate } from '../shared-lists/expiry-format'
import { pickMax } from './pick'
import type { PlaceImportState } from './read-state'
import { endLines, endSections, importLimit, importedCount, type EndLine, type EndSection, type FinishedImport } from './view'

/** 取り込みの画面が、どの時にどの文を出すか(純粋。返すのは辞書の鍵と差し込む値。harema#119)。 */

type PlaceImportKey =
  | `limit.${'day' | 'all' | 'total' | 'capacity' | 'now' | 'again' | 'sameFile' | 'manual'}`
  | `start.errors.${'unsupported' | 'tgz' | 'tooLarge' | 'tooMany' | 'noLists' | 'broken'}`
  | `pick.${'dayMax' | 'dayUsed' | 'allUsers' | 'totalMax' | 'others'}`
  | `run.${'ended' | 'endedPart' | 'finished' | 'memoCut' | 'listGone' | 'sharedGone' | 'listLimit' | 'listNotMade' | 'sharedNotMade' | 'listNotAdded'}`
  | `missed.${'notFood' | 'notFoodNote' | 'notFound' | 'notFoundNote' | 'failed' | 'failedNote' | 'searchNote'}`

/** 辞書の `web.` の下の鍵。`sharedList.` は、今ある文(`create.countLimit` は 2 文の並び)。 */
export type ImportTextKey =
  | `placeImport.${PlaceImportKey}`
  | 'sharedList.notice.importAlready'
  | 'sharedList.create.countLimit'
  | 'sharedList.create.placesLimit'

export type ImportText = { key: ImportTextKey; values?: Record<string, string | number> }

const text = (key: PlaceImportKey, values?: ImportText['values']): ImportText => ({
  key: `placeImport.${key}`,
  ...(values === undefined ? null : { values }),
})

/** 日時の入る文。日時が読めない時(null)は出さない。 */
const dated = (key: 'limit.again' | 'limit.sameFile' | 'pick.others', resetsAt: string | null): ImportText[] =>
  resetsAt === null ? [] : [text(key, { date: formatSharedDate(resetsAt) })]

/** 選べる数が 0 の時に止める文(ファイルを選ぶ前と、店を選ぶ所で同じ)。選べる時は空。 */
export function stopTexts(state: PlaceImportState): ImportText[] {
  if (pickMax(state) > 0) return []
  const { limit } = importLimit(state)
  if (limit === 'total') return [text('limit.total'), text('limit.manual')]
  return [text(limit === 'user_day' ? 'limit.day' : 'limit.all'), ...dated('limit.again', state.resetsAt)]
}

/** 店を選ぶ所の帯の文。選べる数に達した時(超えた時も)だけ、その数を決めている上限の理由と次を出す。 */
export function pickTexts(count: number, state: PlaceImportState): ImportText[] {
  const max = pickMax(state)
  if (max === 0) return stopTexts(state)
  if (count < max) return []
  const limit = importLimit(state)
  const others = dated('pick.others', state.resetsAt)
  if (limit.limit === 'user_day') {
    const reason =
      limit.used === 0 ? text('pick.dayMax', { n: PLACE_IMPORT_BATCH_MAX }) : text('pick.dayUsed', { n: PLACE_IMPORT_BATCH_MAX, u: limit.used })
    return [reason, ...others]
  }
  if (limit.limit === 'all_day') return [text('pick.allUsers', { n: limit.left }), ...others]
  return [text('pick.totalMax', { n: limit.left }), text('limit.manual')]
}

/** ファイルを読めなかった理由。`no_lists` = 保存リストが 1 つも無い。 */
export type ImportReadError = PlaceImportFileError | 'no_lists'

const READ_ERRORS: Record<ImportReadError, ImportText> = {
  unsupported: text('start.errors.unsupported'),
  tgz: text('start.errors.tgz'),
  too_large: text('start.errors.tooLarge'),
  too_many_files: text('start.errors.tooMany'),
  too_many_rows: text('start.errors.tooMany'),
  no_lists: text('start.errors.noLists'),
  broken: text('start.errors.broken'),
}

export const readErrorText = (reason: ImportReadError): ImportText => READ_ERRORS[reason]

/** 取り込んだ後の題。 */
export function endTitle(done: FinishedImport): ImportText {
  const n = importedCount(done)
  if (n === 0) return text('run.finished')
  return n === done.rows.length ? text('run.ended', { n }) : text('run.endedPart', { t: done.rows.length, n })
}

function lineText(line: EndLine): ImportText | null {
  switch (line.line) {
    case 'already':
      return { key: 'sharedList.notice.importAlready', values: { m: line.count } }
    case 'memo_cut':
      return text('run.memoCut', { n: line.count })
    case 'gone':
      return text(line.kind === 'list' ? 'run.listGone' : 'run.sharedGone', { n: line.count })
    case 'limit':
      return line.kind === 'list' ? text('run.listLimit') : { key: 'sharedList.create.countLimit' }
    case 'not_made':
      return text(line.kind === 'list' ? 'run.listNotMade' : 'run.sharedNotMade')
    case 'not_added':
      return text('run.listNotAdded', { n: line.count })
    // 題と行で出す(`full` の店は、名前を `missedGroups` で出す)
    case 'saved':
    case 'added':
    case 'full':
      return null
  }
}

/** 取り込んだ後の、題の下の文。 */
export const endTexts = (done: FinishedImport): ImportText[] => endLines(done).flatMap((line) => lineText(line) ?? [])

/**
 * 店の入った所の行。null = 出さない。`counts` = 「行きたい」とリストの数が違うので、済みの印の代わりに件数を出す。
 */
export function endRows(done: FinishedImport): { saved: number | null; added: number | null; counts: boolean } {
  const lines = endLines(done)
  const countOf = (name: 'saved' | 'added') => lines.flatMap((line) => (line.line === name ? [line.count] : []))[0] ?? null
  const saved = countOf('saved')
  const added = countOf('added')
  const intoList = lines.some((line) => line.line === 'added' && line.kind === 'list')
  return { saved, added, counts: intoList && saved !== added }
}

export type MissedGroup = { heading: ImportText | null; texts: ImportText[]; names: string[] }

function sectionTexts(section: EndSection, resetsAt: string | null): ImportText[] {
  switch (section.section) {
    case 'not_food':
      return [text('missed.notFoodNote')]
    case 'not_found':
      return [text('missed.notFoundNote'), text('missed.searchNote')]
    case 'failed':
    case 'unresolved':
      return [text('missed.failedNote'), text('missed.searchNote')]
    case 'shared_full':
      return [{ key: 'sharedList.create.placesLimit' }]
    case 'quota':
      return [text('limit.now'), ...dated('limit.sameFile', resetsAt)]
    case 'limit':
      switch (section.reason) {
        case 'user_day':
          return [text('limit.day'), ...dated('limit.sameFile', resetsAt)]
        case 'all_day':
          return [text('limit.all'), ...dated('limit.sameFile', resetsAt)]
        case 'user_total':
          return [text('limit.total'), text('limit.manual')]
        case 'capacity':
          return [text('limit.capacity'), text('limit.manual')]
        case null:
          return [text('limit.now'), ...dated('limit.sameFile', resetsAt)]
      }
  }
}

/** 取り込めなかった店の段。同じ文になる段は 1 つにまとめ、「取り込めなかった店」の見出しは、初めの 1 つだけに付ける。 */
export function missedGroups(done: FinishedImport, unresolved: readonly string[], resetsAt: string | null): MissedGroup[] {
  const groups: MissedGroup[] = []
  let headed = false
  for (const section of endSections(done, unresolved)) {
    const texts = sectionTexts(section, resetsAt)
    const same = groups.find((group) => group.texts[0]?.key === texts[0]?.key)
    if (same !== undefined) {
      same.names.push(...section.names)
      continue
    }
    let heading: ImportText | null = null
    if (section.section === 'not_food') heading = text('missed.notFood')
    else if (section.section === 'not_found') heading = text('missed.notFound')
    else if (!headed) {
      heading = text('missed.failed')
      headed = true
    }
    groups.push({ heading, texts, names: [...section.names] })
  }
  return groups
}
