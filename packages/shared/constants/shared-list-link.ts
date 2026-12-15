import { SHARED_LIST_TOKEN_LENGTH } from './limits'

/**
 * 共有のリストのリンク。見る画面の道は `/s/<token>`(`/share` は Web Share Target の受け口で使用中)。
 * `token` は DB が作る 16 進 64 字(`sharedListTokenSchema` で確かめた値)を渡す。`origin` は `https://harema.app` のような末尾の `/` の無い値。
 */
export const SHARED_LIST_PATH_PREFIX = '/s/'

/** `/s/<token>` の道の形(`token` を取り出す・戻り先の確かめに使う)。大文字・長さ違い・余分な文字は外れる。 */
export const SHARED_LIST_PATH_PATTERN = new RegExp(`^/s/([0-9a-f]{${SHARED_LIST_TOKEN_LENGTH}})$`)

export function sharedListPath(token: string): string {
  return `${SHARED_LIST_PATH_PREFIX}${token}`
}

export function sharedListHref(origin: string, token: string): string {
  return `${origin}${sharedListPath(token)}`
}
