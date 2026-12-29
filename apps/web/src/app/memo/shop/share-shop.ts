import { copyText } from '../../lists/shared/copy-text'
import { shareContent } from './shop-text'

export type ShareShopResult = 'shared' | 'copied' | 'dismissed' | 'failed'

/**
 * 店をシェアする。共有の画面が在ればそれを出し、無いブラウザでは URL をコピーする。
 * 共有の画面を閉じただけ(`AbortError`)と、前の共有の画面がまだ出ている時(`InvalidStateError`)は `dismissed`。知らせは呼ぶ側が出す。押した手の中で呼ぶ。
 */
export async function shareShop(shop: { name: string; url: string }): Promise<ShareShopResult> {
  const content = shareContent(shop)
  if (typeof navigator.share !== 'function') return (await copyText(content.url)) ? 'copied' : 'failed'
  try {
    await navigator.share(content)
    return 'shared'
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    return name === 'AbortError' || name === 'InvalidStateError' ? 'dismissed' : 'failed'
  }
}
