import { HOME_PATH } from '../home-path'

/** メモのアプリの一時リストを、URL で開く道。react・DB・Next・`@/` を import しない純粋な部品(node のテストが直接読む)。 */

/** `/memo?temp=<一時リストの id>`(開いた所)・`/memo?temp=send`(下書きを持って来た時の、送る前の確かめ)。 */
export const TEMP_PARAM = 'temp'
export const TEMP_SEND = 'send'

/** 作った一時リストを開いた所。取り込みの後と、前の道 `/lists/shared/<id>` もここへ来る。 */
export function detailHref(sharedListId: string): string {
  return `${HOME_PATH}?${TEMP_PARAM}=${sharedListId}`
}

/** 送る前の確かめ。下書き(`create-draft.ts`)を置いてから移る。 */
export function sendHref(): string {
  return `${HOME_PATH}?${TEMP_PARAM}=${TEMP_SEND}`
}

/** 改定のお知らせを先に出すか(お知らせの要る人が、まだ同意していない時。`/import` が使う)。 */
export function needsConsentNotice(args: { hasUnsaved: boolean; noticeDue: boolean; agreed: boolean }): boolean {
  return args.hasUnsaved && args.noticeDue && !args.agreed
}
