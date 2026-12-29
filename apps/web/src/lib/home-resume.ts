import { SHARE_MAP_PATH } from './home-path'
import { hasPendingShare } from './share-pending'
import { takePendingSharedListReturn } from './shared-lists/pending-return'

type GetStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * ログイン・登録を挟んだ続きの移り先(無ければ null)。最初の画面が、開いた時に 1 回だけ呼ぶ。順は今までの地図と同じで、
 * 一時リストの見る画面(`/s/<token>`)へ戻るのが先・共有の続きが後。共有の中身はここでは消さず、共有の地図が受け取る。
 */
export function takeHomeResume(getStorage?: GetStorage, now?: number): string | null {
  return takePendingSharedListReturn(getStorage, now) ?? (hasPendingShare(getStorage, now) ? SHARE_MAP_PATH : null)
}
