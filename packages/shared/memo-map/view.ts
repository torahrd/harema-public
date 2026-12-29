/**
 * 外から渡る値の替わり → 地図の画面の出来事と、出来事の列 → 状態と命令(純粋。web と iPhone の画面が同じ物を使う)。
 * 1 つの描画で幾つ替わっても、順と、残す命令がここで 1 つに決まる。
 */
import {
  MAP_START,
  mapStep,
  sameGenres,
  type CameraOrder,
  type MapEvent,
  type MapInput,
  type MapState,
  type MapTell,
  type ScrollOrder,
} from './step'

/** 描画 1 回分の、外から渡る値。 */
export type MapSeen = MapInput & {
  readonly openedAt: number
  readonly front: boolean
  readonly freshId: string | null
}

/** こちらから親へ知らせて、まだ props に戻ってきていない値。戻ってきた時に「外から替わった」と読まないため。 */
export type MapTold = { readonly listId?: string | null; readonly genres?: readonly string[] }

function listOutside(before: MapSeen, now: MapSeen, told: MapTold): boolean {
  return now.listId !== before.listId && !(told.listId !== undefined && told.listId === now.listId)
}

function genresOutside(before: MapSeen, now: MapSeen, told: MapTold): boolean {
  return !sameGenres(now.genres, before.genres) && !(told.genres !== undefined && sameGenres(told.genres, now.genres))
}

/** 戻ってきた物を外す。 */
export function stillTold(told: MapTold, now: MapSeen): MapTold {
  const { listId, genres } = told
  return {
    ...(listId === undefined || listId === now.listId ? {} : { listId }),
    ...(genres === undefined || sameGenres(genres, now.genres) ? {} : { genres }),
  }
}

/** 前の描画と比べて起きた事。並びの順に `mapStep` へ渡す(`fresh` は `rows` より先)。 */
export function mapEvents(before: MapSeen, now: MapSeen, told: MapTold): MapEvent[] {
  const events: MapEvent[] = []
  if (before.front && !now.front) events.push({ type: 'left' })
  if (now.openedAt !== before.openedAt) events.push({ type: 'opened' })
  else if (listOutside(before, now, told) || genresOutside(before, now, told)) events.push({ type: 'filterOutside' })
  if (now.freshId !== null && now.freshId !== before.freshId) events.push({ type: 'fresh', id: now.freshId })
  if (now.rows !== before.rows) events.push({ type: 'rows', before: before.rows })
  const shown = !before.active && now.active
  if (shown) events.push({ type: 'activated' })
  // 隠れている間の `here` は `mapStep` が捨てるので、前に出た時にもう一度渡す。
  if (now.here !== null && (shown || now.here !== before.here || now.open !== before.open)) events.push({ type: 'here' })
  return events
}

export type MapView = {
  readonly state: MapState
  /** 最後の命令だけを控える。`seq` は新しい物ほど大きい。 */
  readonly camera: (CameraOrder & { readonly seq: number }) | null
  /** 全部の頁を先頭へ戻した回。増えたら、どの頁も動きなしで戻る。 */
  readonly tops: number
  /** 今の頁を送る命令。先頭へ戻すか頁が替わったら捨てる。 */
  readonly scroll: (Exclude<ScrollOrder, { to: 'allTop' }> & { readonly seq: number }) | null
  readonly seq: number
}

export const MAP_VIEW_START: MapView = { state: MAP_START, camera: null, tops: 0, scroll: null, seq: 0 }

export type MapRun = { readonly view: MapView; readonly input: MapInput; readonly tell: readonly MapTell[] }

/** 出来事を順に当てる。`input` は、知らせたリストとジャンルを当てた後の値(次の出来事が、替わる前の絞りで計算されないため)。 */
export function runEvents(start: MapView, events: readonly MapEvent[], given: MapInput): MapRun {
  let view = start
  let input = given
  const tell: MapTell[] = []
  for (const event of events) {
    const step = mapStep(view.state, event, input)
    const seq = view.seq + 1
    let { camera, tops, scroll } = view
    if (step.camera !== null) {
      // 同じ描画の中で「動きなしで合わせる」が在ったら、後の物も動かさない。
      const jumps = camera !== null && camera.seq > start.seq && !camera.animated
      camera = { ...step.camera, animated: step.camera.animated && !jumps, seq }
    }
    if (event.type === 'page') scroll = null
    if (step.scroll?.to === 'allTop') {
      tops = seq
      scroll = null
    } else if (step.scroll !== null) scroll = { ...step.scroll, seq }
    view = { state: step.state, camera, tops, scroll, seq }
    for (const item of step.tell) {
      if (item.type === 'list') input = { ...input, listId: item.listId }
      if (item.type === 'genres') input = { ...input, genres: item.genres }
      tell.push(item)
    }
  }
  return { view, input, tell }
}
