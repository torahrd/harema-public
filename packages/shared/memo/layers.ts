/**
 * メモの外枠の重なり(書く行・保存の前の詳細・店・設定・リスト・一時リストの画面)と、一覧と地図のどちらが前かの決まり(純粋)。
 * web と iPhone の外枠が同じ答えにするための正本。履歴と URL の読み書きは web の `memo-history.ts` が持つ。
 */
import type { MemoList, MemoRow, MemoWriteAt } from './rows'
import type { MemoDraft } from './write'

export type MemoView = 'list' | 'map'

export type MemoLayerInput =
  | { readonly kind: 'write'; readonly at: MemoWriteAt }
  | { readonly kind: 'draft'; readonly draft: MemoDraft }
  | { readonly kind: 'shop'; readonly id: string }
  | { readonly kind: 'settings' }
  /** リストを作る(null)・直す画面。 */
  | { readonly kind: 'list'; readonly id: string | null }
  /**
   * 一時リストの「店を選択」(一覧と地図の中の形)。`into` は足す先の一時リスト(作る時は null)、`from` は入る前に前に出ていた方(閉じたら戻す)。
   * 印と書きかけは重なりでなく下書き(`temp.ts`)が持つ。
   */
  | { readonly kind: 'tempPick'; readonly into: string | null; readonly from: MemoView }
  /** 送る前の確かめ。 */
  | { readonly kind: 'tempSend' }
  /** 一時リストに店を書く(ペン)。`into` は足す先(作る時は null = 下書き)。 */
  | { readonly kind: 'tempWrite'; readonly into: string | null }
  /** 設定の「一時リスト」。 */
  | { readonly kind: 'temps' }
  /** 作った一時リストを開いた所。 */
  | { readonly kind: 'temp'; readonly id: string }
/** `key` は開いた回ごとに違う番号。閉じた後に届いた保存の答えで、別に開いた画面を閉じないために照らす。 */
export type MemoLayer = MemoLayerInput & { readonly key: number }

export type MemoHistory = {
  readonly layers: readonly MemoLayer[]
  /** 積んだ履歴の数。0 の時は、閉じる時に戻る先が無い(web で URL から直に開いた)。 */
  readonly depth: number
}

/**
 * その種類の重なりのうち、一番後に開いた物。無くなった店の項目が下に残っていても(削除の後に「進む」・消した店の URL)、
 * 後から開いた方を出す。
 */
export function topLayer<K extends MemoLayer['kind']>(
  layers: readonly MemoLayer[],
  kind: K,
): Extract<MemoLayer, { kind: K }> | undefined {
  return layers.findLast((layer): layer is Extract<MemoLayer, { kind: K }> => layer.kind === kind)
}

/**
 * 今見えうる重なり。「店を選択」は一覧と地図そのものなので、その下の重なり(設定・開いた所)は隠れ、上の重なりだけが一覧と地図を覆う。
 */
export function layersOverViews(layers: readonly MemoLayer[]): readonly MemoLayer[] {
  return layers.slice(layers.findLastIndex((layer) => layer.kind === 'tempPick') + 1)
}

// ── 行・リストが消えた時 ──────────────────────────────────────────────────────

type Ids = readonly { readonly id: string }[]

/** 一時リストの重なりを残すかを決める物。`lists` は手元の要約(`TempLists.lists`)、`draft` は今の下書き(無ければ null)。 */
export type MemoTempState = {
  readonly lists: Ids
  readonly draft: { readonly into: string | null } | null
}

/** 渡さない時は、一時リストの重なりを残さない(閉じる側)。 */
const NO_TEMP: MemoTempState = { lists: [], draft: null }

/** 店・リスト・一時リストの重なりのうち、今の行・リスト・下書きに無い物か。 */
function isGone(layer: MemoLayer, rows: Ids, lists: Ids, temp: MemoTempState): boolean {
  const has = (id: string) => temp.lists.some((list) => list.id === id)
  switch (layer.kind) {
    case 'shop':
      return !rows.some((row) => row.id === layer.id)
    case 'list':
      return layer.id !== null && !lists.some((list) => list.id === layer.id)
    case 'temp':
      return !has(layer.id)
    case 'tempPick':
      return temp.draft === null || temp.draft.into !== layer.into || (layer.into !== null && !has(layer.into))
    case 'tempSend':
      return temp.draft === null || temp.draft.into !== null
    case 'tempWrite':
      // 作った一時リストに書く時は、選んだ 1 店をその場で足すので下書きを持たない。
      return layer.into === null ? temp.draft === null || temp.draft.into !== null : !has(layer.into)
    default:
      return false
  }
}

/**
 * 履歴から戻した重なりから、もう無い店とリストを落とす(落とさないと、消した後の「進む」で、一覧のまま URL に消した店の id が付く)。
 * `depth` は履歴の項目の数なので変えない。毎回新しい物を返す(同じ物だと、履歴を書き直す effect が走らない)。
 */
export function dropGone(
  history: MemoHistory,
  rows: readonly MemoRow[],
  lists: readonly MemoList[],
  temp: MemoTempState = NO_TEMP,
): MemoHistory {
  return { layers: history.layers.filter((layer) => !isGone(layer, rows, lists, temp)), depth: history.depth }
}

/** 読み直しで消えた店・リスト・一時リストの重なりのうち、一番下の物の位置(そこから上を閉じる)。無ければ null。 */
export function goneFrom(
  layers: readonly MemoLayer[],
  rows: Ids,
  lists: Ids,
  temp: MemoTempState = NO_TEMP,
): number | null {
  const at = layers.findIndex((layer) => isGone(layer, rows, lists, temp))
  return at === -1 ? null : at
}

// ── 閉じる ────────────────────────────────────────────────────────────────────
// どれも「下から何枚を残すか」を返す。null は、もう閉じた画面から届いた答え(読み直しだけ行う)。

/** `key` の重なりから上を閉じる。 */
export function keepBelow(layers: readonly MemoLayer[], key: number): number | null {
  const at = layers.findIndex((layer) => layer.key === key)
  return at === -1 ? null : at
}

/** 書く所・保存の前の詳細で保存が済んだ時。詳細のすぐ下に書く行が在れば、それも一緒に閉じる。 */
export function keepAfterSave(layers: readonly MemoLayer[], key: number): number | null {
  const at = keepBelow(layers, key)
  if (at === null) return null
  return layers[at]?.kind === 'draft' && layers[at - 1]?.kind === 'write' ? at - 1 : at
}

/**
 * 保存した店を「書いたばかりの店」として一覧に渡すか。書いている間に、もう閉じた画面から届いた分は渡さない
 * (一覧が見せ終えたと控え、押し直した保存が同じ店を返しても、その行へ動かず印も付かない)。
 */
export function showsSaved(layers: readonly MemoLayer[], key: number): boolean {
  return keepBelow(layers, key) !== null || topLayer(layers, 'write') === undefined
}

/**
 * 店を消した時。番号でなく店の id で照らし、その店の一番下の重なりから上を閉じる
 * (送っている間に戻って同じ店を開き直すと番号が替わり、重なりが残って「戻る」が 1 回空振りする)。
 */
export function keepAfterDelete(layers: readonly MemoLayer[], shopId: string): number | null {
  const at = layers.findIndex((layer) => layer.kind === 'shop' && layer.id === shopId)
  return at === -1 ? null : at
}

const TEMP_MAKING: readonly MemoLayer['kind'][] = ['temps', 'tempPick', 'tempSend', 'tempWrite']

/**
 * 送る前の確かめ(`key`)から送れた時。その下に続く「店を選択」と設定の「一時リスト」も一緒に閉じ、残した所の上に開いた所(`temp`)を置く
 * (残すと、「戻る」で済んだ送る前の画面に戻る)。
 */
export function keepAfterSend(layers: readonly MemoLayer[], key: number): number | null {
  let keep = keepBelow(layers, key)
  if (keep === null) return null
  for (let below = layers[keep - 1]; below !== undefined && TEMP_MAKING.includes(below.kind); below = layers[keep - 1]) {
    keep -= 1
  }
  return keep
}

/** `keep` 枚まで閉じた後の、一覧と地図のどちらか。「店を選択」を閉じる時は、入る前に前に出ていた方へ戻す。 */
export function viewAfterClose(layers: readonly MemoLayer[], keep: number, view: MemoView): MemoView {
  const closed = layers.slice(keep).find((layer) => layer.kind === 'tempPick')
  return closed?.kind === 'tempPick' ? closed.from : view
}

const ESCAPE_KINDS: readonly MemoLayer['kind'][] = ['settings', 'list', 'temps', 'temp', 'tempPick', 'tempSend']

/**
 * 外枠が Escape で閉じるか。書く行・一時リストに書く所・店・詳細・営業時間は、それぞれの画面が自分で受ける
 * (詳細の上では何も閉じず、書いた字を残す)。
 */
export function escapeCloses(layers: readonly MemoLayer[]): boolean {
  const top = layers.at(-1)?.kind
  return top !== undefined && ESCAPE_KINDS.includes(top)
}

// ── どちらが前か ──────────────────────────────────────────────────────────────

/**
 * 一覧と地図のうち、前に出す方。書いている間は、地図から書き始めた時も一覧を出す(やめる・保存すると地図へ戻る)。
 * 上に店・詳細・設定・リストが重なっていても変わらない。「店を選択」の間は、その下に在る重なりを数えない。
 */
export function frontView(view: MemoView, layers: readonly MemoLayer[]): MemoView {
  return topLayer(layersOverViews(layers), 'write') === undefined ? view : 'list'
}

/** 一覧と地図の上に、別の画面が重なっているか(書く行と「店を選択」は一覧と地図の中に在るので数えない)。 */
export function isCovered(layers: readonly MemoLayer[]): boolean {
  return layersOverViews(layers).some((layer) => layer.kind !== 'write')
}

/** その画面に渡す `front` と `active`。 */
export function viewState(
  of: MemoView,
  view: MemoView,
  layers: readonly MemoLayer[],
): { readonly front: boolean; readonly active: boolean } {
  const front = frontView(view, layers) === of
  return { front, active: front && !isCovered(layers) }
}

/** 前に出た回数。替わった時だけ、出た方が 1 増える(帯の「一覧」「地図」と、地図のペン)。閉じて戻った時は呼ばない。 */
export type MemoOpened = { readonly list: number; readonly map: number }

export function countOpened(opened: MemoOpened, front: MemoView, next: MemoView): MemoOpened {
  return front === next ? opened : { ...opened, [next]: opened[next] + 1 }
}

/**
 * 一覧・地図からタブの選びが届いた時の答え。null は受けない(隠れた方の画面が、前の画面のタブを替えない。詳細を重ねた後に遅れて届いた払いで、
 * 書いた字を捨てない)。書いている間の払いは、書く行を閉じ(`keep` 枚を残す)、地図から書き始めていても一覧に残る。
 */
export function tabChange(
  from: MemoView,
  view: MemoView,
  layers: readonly MemoLayer[],
): { readonly view: MemoView; readonly keep: number | null } | null {
  if (frontView(view, layers) !== from) return null
  // 「店を選択」の下に書く行が在っても、タブの選びでは閉じない。
  const base = layers.length - layersOverViews(layers).length
  const write = layers.findIndex((layer, at) => at >= base && layer.kind === 'write')
  if (write === -1) return { view, keep: null }
  return write === layers.length - 1 ? { view: 'list', keep: write } : null
}

// ── 替わる動きの始め ──────────────────────────────────────────────────────────

/** 替わる時に照らす、1 つの画面の位置(画面の上端から)と濃さ。見出しの行が無い画面では `controls` を null にする。 */
export type MemoSwitchPlace = {
  readonly tabs: number
  readonly controls: number | null
  /** 見出しの行の濃さ(一覧で寄って「＋」が消えている時は 0)。 */
  readonly controlsOpacity: number
}

/** 前に出る画面の、始めの差(自分の位置に足す)と始めの濃さ。 */
export type MemoSwitchStart = {
  readonly tabsY: number
  readonly controlsY: number
  readonly controlsOpacity: number
}

/** タブと見出しの行は、去る画面での位置から自分の位置へ動く。どちらも画面が知らせた値なので、文字の大きさで行が伸びても合う。 */
export function switchStart(leaving: MemoSwitchPlace, entering: MemoSwitchPlace): MemoSwitchStart {
  return {
    tabsY: leaving.tabs - entering.tabs,
    controlsY: leaving.controls === null || entering.controls === null ? 0 : leaving.controls - entering.controls,
    controlsOpacity: leaving.controlsOpacity,
  }
}

// ── 同意 ──────────────────────────────────────────────────────────────────────

/** 改定のお知らせの終わり方。`not_due` は、出すお知らせが無かった時。 */
export type MemoConsentAnswer = 'agreed' | 'declined' | 'failed' | 'not_due'

/**
 * `ensureConsent()` の答え。お知らせが無い時は、読み直した `open` で決める(別のタブ・別の端末で同意した人は真)。
 * `failed` が真なら失敗の知らせを出す。
 */
export function consentResult(
  answer: MemoConsentAnswer,
  open: boolean,
): { readonly agreed: boolean; readonly failed: boolean } {
  switch (answer) {
    case 'agreed':
      return { agreed: true, failed: false }
    case 'declined':
      return { agreed: false, failed: false }
    case 'failed':
      return { agreed: false, failed: true }
    case 'not_due':
      return { agreed: open, failed: !open }
  }
}
