import { sharedListHref } from '@harema/shared/constants'
import { clientEnv } from '@/env/client'
import { copyText } from '../../lists/shared/copy-text'

/** `quiet` は、送り先の一覧を閉じた時と、開けなかった時。一時リストは残っているので、何も知らせない。 */
export type SendLinkResult = 'sent' | 'copied' | 'copyFailed' | 'quiet'

export function tempLink(token: string): string {
  return sharedListHref(new URL(clientEnv.appUrl).origin, token)
}

/**
 * リンクを送る。OS の送り先の一覧を開き、無いブラウザではリンクをコピーする。知らせは呼ぶ側が出す。
 * 開けるのは、押した印が残っている間だけ(作る往復が長いと切れる)。切れていたら `quiet` で終わり、開いた所の「送る」で開ける。
 */
export async function sendLink(list: { readonly name: string; readonly token: string }): Promise<SendLinkResult> {
  const url = tempLink(list.token)
  if (typeof navigator.share !== 'function') return (await copyText(url)) ? 'copied' : 'copyFailed'
  try {
    await navigator.share({ text: list.name, url })
    return 'sent'
  } catch {
    return 'quiet'
  }
}
