// 「設定」から進んだ画面と、戻った時の控え。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, it } from 'node:test'
import ts from 'typescript'
import { dropGone, keepAfterSend, topLayer } from '../../../../../../packages/shared/memo/index.ts'
import { TEMP_SEND } from '../../../lib/shared-lists/draft-flow.ts'
import { MAP_START, MAP_VIEW_START, mapEvents, runEvents } from '../../../../../../packages/shared/memo-map/index.ts'
import { INITIAL_SORT, applyNear, chooseSort, startNear } from '../list/list-model.ts'
import {
  HOURS_PARAM,
  fromHistoryState,
  fromSearch,
  hasHoursMark,
  hasUnsent,
  isAtHours,
  isHoursKept,
  isLeavingMemo,
  keepHoursEntry,
  leaveHours,
  outerState,
  pushHours,
  resetHistory,
  restoreHours,
  setRereading,
  stepsBack,
  subscribePop,
  toHistoryState,
  toSearch,
  writeHistory,
} from '../memo-history.ts'
import { dropKeep, hasKeep, keepSort, putKeep, readKeep, returnToMemo, startMap, startReturn } from '../memo-keep.ts'

const HERE = { lat: 35, lng: 139 }
const NEAR = applyNear(startNear({ ...INITIAL_SORT, epoch: 3 }), { kind: 'here', here: HERE })
const LIST = {
  sort: NEAR,
  placed: { epoch: NEAR.epoch, items: [] },
  noThanksOpen: new Set(['all']),
  controlsOpen: true,
  menu: null,
  tops: new Map([['all', 420]]),
}
const KEEP = { sub: 'a', settingsKey: 7, search: '?view=map&list=x', genres: ['そば'], settingsTop: 210, list: LIST, map: null }
const settings = (key, depth) => ({ layers: [{ kind: 'settings', key }], depth })

beforeEach(() => dropKeep())

describe('控えの読み方', () => {
  it('ブラウザの戻る: 設定の番号が合えば、履歴の重なりのまま', () => {
    putKeep(KEEP)
    const saved = settings(7, 1)
    assert.deepEqual(readKeep('a', saved), { keep: { ...KEEP, returning: false }, history: saved })
  })
  it('画面の「戻る」: 印が在れば、設定だけを重ねて開く(戻る履歴は無い)', () => {
    putKeep(KEEP)
    assert.equal(startReturn(), KEEP.search)
    assert.deepEqual(readKeep('a', null)?.history, settings(7, 0))
  })
  it('印が在っても、番号の合う履歴を先に見る', () => {
    putKeep(KEEP)
    startReturn()
    assert.equal(readKeep('a', settings(7, 1))?.history.depth, 1)
  })
  it('番号が違う・印も履歴も無い時は使わない', () => {
    putKeep(KEEP)
    assert.equal(readKeep('a', settings(8, 1)), null)
    assert.equal(readKeep('a', { layers: [{ kind: 'shop', key: 7, id: 'x' }], depth: 1 }), null)
    assert.equal(readKeep('a', null), null)
  })
  it('別の人の控えは使わない', () => {
    putKeep(KEEP)
    assert.equal(readKeep('b', settings(7, 1)), null)
    startReturn()
    assert.equal(readKeep('b', null), null)
  })
  it('捨てた後は空。控え直すと、前の印は残らない', () => {
    putKeep(KEEP)
    startReturn()
    putKeep(KEEP)
    assert.equal(readKeep('a', null), null)
    dropKeep()
    assert.equal(hasKeep(), false)
    assert.equal(startReturn(), null)
    assert.equal(readKeep('a', settings(7, 1)), null)
  })
})

describe('並べ替えの控え', () => {
  it('近い順は今いる所ごと戻る', () => {
    assert.deepEqual(keepSort(NEAR), { sort: 'near', here: HERE, epoch: 4, denied: false })
    // 戻した後に、ほかの並びと近い順を選び直せる
    assert.equal(chooseSort(keepSort(NEAR), 'oldest').sort, 'oldest')
  })
  it('位置を待っている途中は、番号を変えずに新しい順', () => {
    const waiting = startNear(chooseSort(chooseSort(INITIAL_SORT, 'oldest'), 'newest'))
    assert.deepEqual(keepSort(waiting), { sort: 'newest', here: null, epoch: waiting.epoch, denied: false })
    assert.equal(waiting.epoch, 2)
  })
  it('ほかの並びはそのまま', () => {
    const oldest = chooseSort(INITIAL_SORT, 'oldest')
    assert.equal(keepSort(oldest), oldest)
  })
  it('一覧は、並べ替えの今の値を全部控える', () => {
    const list = readFileSync(new URL('../list/memo-list.tsx', import.meta.url), 'utf8')
    assert.match(list, /sort: keepSort\(\{ sort, here, epoch, denied \}\)/)
    assert.match(list, /initial: kept\?\.sort/)
  })
})

describe('地図の控え', () => {
  const row = (id, genre) => ({
    id, googlePlaceId: null, shopName: id, genre, area: null, note: '', url: null, website: null, phone: null, lastVisitedOn: null,
    status: 'want_to_go', listIds: [], position: HERE, createdAt: `2026-01-0${id.length}T00:00:00Z`,
  })
  const rows = [row('a', 'そば'), row('bb', '寿司')]
  const seen = { rows, listId: null, genres: [], open: true, here: null, active: false, front: true, openedAt: 0, freshId: null }
  const keepOf = (state) => ({ state: { ...MAP_START, ...state }, place: { fix: null, permission: 'idle', failed: 0 }, dismissed: false, camera: null, tops: new Map() })

  it('控えが無ければ、始めの状態', () => {
    assert.equal(startMap(null, seen), MAP_VIEW_START)
  })
  it('選んだ店・「徒歩圏内だけ」・並びの位置から始め、地図は動かさない', () => {
    const { state, camera, scroll, tops } = startMap(keepOf({ selectedId: 'a', walkOnly: true, orderAt: HERE, moved: true }), seen)
    assert.deepEqual([state.selectedId, state.walkOnly, state.orderAt, state.moved], ['a', true, HERE, true])
    assert.deepEqual([camera, scroll, tops], [null, null, 0])
    assert.equal(startMap(keepOf({}), seen).camera, null)
  })
  it('離れている間に消えた店の選びは外す', () => {
    assert.equal(startMap(keepOf({ selectedId: 'gone' }), seen).state.selectedId, null)
  })
  it('位置と同意の答えは、待ち直さない', () => {
    assert.equal(startMap(keepOf({ wantsWalk: 'place' }), seen).state.wantsWalk, null)
  })
  it('一覧へ戻ってから地図を開いた時は、いつもの開き直し(選びを消し、範囲を合わせ直し、徒歩圏内だけは残る)', () => {
    const view = startMap(keepOf({ selectedId: 'a', walkOnly: true, orderAt: HERE }), seen)
    const now = { ...seen, active: true, openedAt: 1 }
    const next = runEvents(view, mapEvents({ ...now, openedAt: 0 }, now, {}), now).view
    assert.deepEqual([next.state.selectedId, next.state.walkOnly], [null, true])
    assert.deepEqual([next.camera?.to, next.camera?.animated], ['range', false])
    assert.deepEqual(mapEvents({ ...seen, openedAt: 0 }, seen, {}), [])
  })
})

const click = (over = {}) => {
  const event = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, ...over }
  event.preventDefault = () => {
    event.defaultPrevented = true
  }
  return event
}

describe('進んだ先の「戻る」', () => {
  const press = (over) => {
    const pushed = []
    const event = click(over)
    returnToMemo(event, { push: (href) => pushed.push(href) })
    return { pushed, prevented: event.defaultPrevented }
  }
  it('控えが無ければ今の Link のまま', () => {
    assert.deepEqual(press(), { pushed: [], prevented: false })
  })
  it('控えが在れば、印を立てて、控えた query の /memo へ移る', () => {
    putKeep(KEEP)
    assert.deepEqual(press(), { pushed: ['/memo?view=map&list=x'], prevented: true })
    assert.deepEqual(readKeep('a', null)?.history, settings(7, 0))
  })
  it('新しいタブで開く押し方は、Link に任せる', () => {
    putKeep(KEEP)
    for (const over of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      assert.deepEqual(press(over), { pushed: [], prevented: false })
    }
    assert.equal(readKeep('a', null), null)
  })
  it('取り込みの画面の Link が、この hook を使う(控えが無ければ最初の画面へ)', () => {
    const src = readFileSync(new URL('../../import/import-parts.tsx', import.meta.url), 'utf8')
    const link = src.slice(src.indexOf('<Link', src.indexOf('<header')), src.indexOf('</Link>', src.indexOf('<header')))
    assert.ok(link.includes('href={HOME_PATH}'))
    assert.ok(link.includes('onClick={memoBack.onClick}'))
    assert.match(link, /aria-label=\{memoBack\.label \?\? detail\('backLabel'\)\}/)
    assert.match(src, /const memoBack = useMemoBack\(/)
  })
})

describe('外枠と控え', () => {
  const app = readFileSync(new URL('../memo-app.tsx', import.meta.url), 'utf8')
  it('始めの値を作る時に読み、最初の effect で捨てる', () => {
    assert.match(app, /readKeep\(userId, fromHistoryState\(window\.history\.state, userId\)\)/)
    assert.match(app, /useEffect\(\(\) => dropKeep\(\), \[\]\)/)
  })
  it('控えるのは「設定」からほかの画面へ進む時だけ', () => {
    assert.equal(app.split('putKeep({').length - 1, 1)
    assert.match(app, /onLeave=\{\(settingsTop\) => \{\s*startLeaving\(\)\s*putKeep\(\{\s*sub: userId,\s*settingsKey: settings\.key,/)
  })
  it('地図を作っていない間は、前に控えた地図をそのまま渡し直す', () => {
    assert.match(app, /map: readMapRef\.current\?\.\(\) \?\? returned\?\.keep\.map \?\? null,/)
  })
  it('保存も送信もしない', () => {
    const keep = readFileSync(new URL('../memo-keep.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(keep, /sessionStorage|localStorage|document\.cookie|fetch\(|pushState|replaceState/)
  })
})

/** 一時リストは 1 つも無く、下書きも無い(在る時は temp-history.test.mjs)。 */
const TEMP = { TEMP_SEND, topLayer, keepAfterSend, tempStore: { get: () => ({ summaries: { lists: [] }, draft: null }) } }

describe('戻った後の履歴', () => {
  const app = readFileSync(new URL('../memo-app.tsx', import.meta.url), 'utf8')
  /** 外枠の本物の文(履歴の最初の書き込み・popstate・閉じる)を、履歴の代わりの上で動かす。 */
  const cut = (from, to) => {
    const start = app.indexOf(from)
    const end = app.indexOf(to, start)
    assert.ok(start >= 0 && end > start, from)
    return app.slice(start + from.length, end)
  }
  const first = cut("if (resumeRef.current === 'leaving') return\n      if (!restoredRef", '\n    }, 0)')
  const pop = cut('const onPop = (event: PopStateEvent) => {', '\n    }\n    return subscribePop(onPop)')
  const close = cut('const closeTo = useCallback(\n    (keep: number, after: () => void = () => {}) => {', '\n    },\n    [apply],')
  const { outputText } = ts.transpileModule(
    `const goneState${cut('const goneState', '\n/** 替わる直前に')}
    const write = () => { if (!restoredRef${first} }
    const onPop = (event: PopStateEvent) => { ${pop} }
    const closeTo = (keep: number, after: () => void = () => {}) => { ${close} }
    return { write, onPop, closeTo }`,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } },
  )
  /** `entries` の `at` 番目で `/memo` を開く。`stack` は控えの代わりの重なり。 */
  const open = (entries, at, { stack, ...over } = {}) => {
    const url = () => new URL(entries[at].url, 'http://localhost')
    const history = {
      get state() {
        return entries[at].state
      },
      replaceState: (state, _title, href) => (entries[at] = { state, url: href }),
      pushState: (state, _title, href) => {
        entries.splice(at + 1, Infinity, { state, url: href })
        at += 1
      },
      go: (by) => {
        at += by
        parts.onPop({ state: entries[at].state })
      },
    }
    const window = { history, setTimeout: (run) => run(), get location() { return url() } }
    const returned = readKeep('a', fromHistoryState(history.state, 'a'))
    const stackRef = { current: stack ?? returned?.history ?? { layers: [], depth: 0 } }
    const scope = {
      window, returned, stackRef, URLSearchParams, HOME_PATH: '/memo', HOURS_PARAM, userId: 'a', view: 'map', listId: null,
      stack: stackRef.current, restoredRef: { current: false }, afterPopRef: { current: null }, nextRef: { current: null },
      openLater: () => assert.fail('外から開いていない'), flushSync: (run) => run(), rowsRef: { current: [] }, listsRef: { current: [] },
      apply: (next) => (stackRef.current = next),
      writeHistory: (mode, state, href) => history[`${mode}State`](state, '', href),
      ...TEMP, initial: fromSearch(url().searchParams),
      hasUnsent, isLeavingMemo: () => false, restoreHours, dropGone, fromHistoryState, fromSearch, stepsBack, toHistoryState, toSearch,
      ...over,
    }
    const parts = new Function(...Object.keys(scope), outputText)(...Object.values(scope))
    parts.write()
    return { entries, stack: () => stackRef.current, back: () => history.go(-1), close: () => parts.closeTo(0), at: () => entries[at] }
  }
  const SAVED = { state: null, url: '/saved' }

  it('画面の「戻る」: 項目が 2 つになり、ブラウザの「戻る」1 回で重なりが空になる', () => {
    putKeep(KEEP)
    startReturn()
    const page = open([SAVED, { state: null, url: '/memo?view=map' }], 1)
    assert.deepEqual(
      page.entries.map(({ state, url }) => [url, state === null ? null : fromHistoryState(state, 'a')]),
      [['/saved', null], ['/memo?view=map', { layers: [], depth: 0 }], ['/memo?view=map', settings(7, 1)]],
    )
    assert.deepEqual(page.stack(), settings(7, 1))
    page.back()
    assert.deepEqual(page.stack(), { layers: [], depth: 0 })
    assert.equal(page.at().url, '/memo?view=map')
    page.back()
    assert.equal(page.at().url, '/saved')
  })
  it('画面の「戻る」で閉じても、下の画面の項目へ 1 つ戻る', () => {
    putKeep(KEEP)
    startReturn()
    const page = open([SAVED, { state: null, url: '/memo?view=map' }], 1)
    page.close()
    assert.deepEqual(page.stack(), { layers: [], depth: 0 })
    assert.equal(page.at(), page.entries[1])
  })
  it('ブラウザの「戻る」で来た時は、項目を足さない', () => {
    putKeep(KEEP)
    const entries = [
      { state: toHistoryState({ layers: [], depth: 0 }, 'a'), url: '/memo?view=map' },
      { state: toHistoryState(settings(7, 1), 'a'), url: '/memo?view=map' },
      SAVED,
    ]
    const before = [...entries]
    const page = open(entries, 1)
    assert.deepEqual(page.entries, before)
    assert.deepEqual(page.stack(), settings(7, 1))
  })
  it('控えが無ければ、項目を足さない', () => {
    const page = open([SAVED, { state: null, url: '/memo?view=map' }], 1)
    assert.equal(page.entries.length, 2)
  })
  it('ブラウザの「戻る」で `/memo` の外へ出た時: 共有から来た確かめ(`depth` が 0)だけ、下書きを捨てる', () => {
    const PICK = { kind: 'tempPick', key: 0, into: null, from: 'list' }
    const SEND = { kind: 'tempSend', key: 1 }
    const draftAfter = (layers, depth) => {
      let draft = { into: null }
      const stack = { layers, depth }
      const tempStore = { get: () => ({ summaries: { lists: [] }, draft }), setDraft: (next) => (draft = next) }
      const page = open([SAVED, { state: toHistoryState(stack, 'a'), url: '/memo' }], 1, { stack, tempStore })
      assert.deepEqual(page.stack(), stack)
      page.back()
      assert.equal(page.at(), SAVED)
      return draft
    }
    assert.equal(draftAfter([PICK, SEND], 0), null, '捨てる')
    assert.notEqual(draftAfter([PICK, SEND], 1), null, '`depth` が 1 以上なら残す')
    assert.notEqual(draftAfter([PICK], 0), null, '確かめが無ければ残す')
  })
})

describe('広い画面の、外から開く時の履歴', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const cut = (source, from, to) => {
    const start = source.indexOf(from)
    const end = source.indexOf(to, start)
    assert.ok(start >= 0 && end > start, from)
    return source.slice(start + from.length, end)
  }
  const app = read('../memo-app.tsx')
  const shop = read('../shop/memo-shop.tsx')
  const HOURS_START = 'function urlWithHours(on: boolean): string {'
  /** 外枠と店の画面の本物の文。`stack`・`form` は描くたびに替わるので、描くたびに作り直す。 */
  const { outputText } = ts.transpileModule(
    `const goneState${cut(app, 'const goneState', '\n/** 替わる直前に')}
    const write = () => { if (!restoredRef${cut(app, "if (resumeRef.current === 'leaving') return\n      if (!restoredRef", '\n    }, 0)')} }
    const newLayer = (layer: MemoLayerInput, opener: Element | null): MemoLayer => {${cut(app, 'const newLayer = useCallback((layer: MemoLayerInput, opener: Element | null): MemoLayer => {', '\n  }, [])')} }
    const push = (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {${cut(app, 'const push = useCallback(\n    (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {', '\n    },\n    [apply,')} }
    const openFrom = (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {${cut(app, 'const openFrom = useCallback(\n    (layer: MemoLayerInput, opener: Element | null = document.activeElement) => {', '\n    },\n    [form,')} }
    const onPop = (event: PopStateEvent) => {${cut(app, 'const onPop = (event: PopStateEvent) => {', '\n    }\n    return subscribePop(onPop)')} }
    const closeTo = (keep: number, after: () => void = () => {}) => {${cut(app, 'const closeTo = useCallback(\n    (keep: number, after: () => void = () => {}) => {', '\n    },\n    [apply],')} }
    ${HOURS_START}${cut(shop, HOURS_START, '/**\n * 営業時間を、履歴の項目 1 つとして')}
    return { write, push, openFrom, onPop, closeTo, urlWithHours, leaveHoursEntry }`,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 } },
  )
  const ID = (n) => `0b6f2c1e-3f52-4f0e-9a51-1d2c3b4a5f6${n}`
  const [A, B, C] = [1, 2, 3].map((n) => ({ kind: 'shop', id: ID(n) }))
  const SETTINGS = { kind: 'settings' }
  const WRITE = { kind: 'write', at: { afterId: null, status: 'want_to_go' } }

  const offs = []
  /** 履歴の口に残る物を片付ける(次の `window` に受け手を付け直させる)。 */
  const leavePage = () => {
    for (const off of offs.splice(0)) off()
    keepHoursEntry(false)
    resetHistory()
  }
  /**
   * ブラウザの代わり。`go` は後で終わり(終わるまで URL は前のまま)、0ms の用事と順に並ぶ。
   * 描くのは 1 つの用事が終わった後か、`flushSync` の中。
   * Next.js の代わりは、自分の印の無い書き込みと「戻る」だけを知り、読み直しの答えで、今の項目を自分の知る URL と印だけにする。
   */
  const open = ({ form = 'three', shopId = null } = {}) => {
    leavePage()
    const entries = [
      { state: null, url: '/saved' },
      { state: null, url: shopId === null ? '/memo' : `/memo?shop=${shopId}` },
    ]
    let at = 1
    const tasks = []
    const later = (run) => {
      const task = { run }
      tasks.push(task)
      return task
    }
    const goes = []
    const nextSeen = []
    let nextUrl = entries[at].url
    const tell = (href) => {
      nextUrl = href
      nextSeen.push(href)
    }
    const entry = (state, href) => {
      const { pathname, search } = new URL(href, 'http://localhost')
      const url = pathname + search
      if (state.nextMark !== true) tell(url)
      return { state: { ...state, nextMark: true }, url }
    }
    let listeners = [{ run: () => tell(entries[at].url), capture: false }]
    const window = {
      setTimeout: (run) => later(run),
      getComputedStyle: () => ({ display: 'flex' }),
      addEventListener: (_type, run, options) => listeners.push({ run, capture: options?.capture === true }),
      removeEventListener: (_type, run) => (listeners = listeners.filter((one) => one.run !== run)),
      history: {
        get state() {
          return entries[at].state
        },
        replaceState: (state, _title, href) => (entries[at] = entry(state, href)),
        pushState: (state, _title, href) => {
          entries.splice(at + 1, Infinity, entry(state, href))
          at += 1
        },
        back: () => window.history.go(-1),
        go: (by) => {
          goes.push(by)
          later(() => {
            at += by
            let stopped = false
            const event = { state: entries[at].state, stopImmediatePropagation: () => (stopped = true) }
            for (const { run } of [...listeners].sort((a, b) => Number(b.capture) - Number(a.capture))) if (!stopped) run(event)
          })
        },
      },
    }
    Object.defineProperty(window, 'location', { get: () => new URL(entries[at].url, 'http://localhost') })
    globalThis.window = window
    globalThis.document = { body: {} }

    const layers = shopId === null ? [] : [{ kind: 'shop', key: 0, id: shopId }]
    const stackRef = { current: { layers, depth: 0 } }
    const refs = {
      stackRef, restoredRef: { current: false }, afterPopRef: { current: null }, nextRef: { current: null }, openersRef: { current: new Map() },
      rowsRef: { current: [A, B, C] }, listsRef: { current: [] },
    }
    const initial = fromSearch(new URL(entries[at].url, 'http://localhost').searchParams)
    let dirty = false
    let synced
    let mounted = null
    let pressed = 0
    let parts
    const render = () => {
      dirty = false
      const scope = {
        ...refs, window, form, URLSearchParams, HOME_PATH: '/memo', HOURS_PARAM, userId: 'a', view: 'list', listId: null, returned: null,
        document: { activeElement: null }, stack: stackRef.current,
        apply: (next) => {
          stackRef.current = next
          dirty = true
        },
        flushSync: (run) => {
          run()
          if (dirty) render()
        },
        setPressed: (count) => (pressed = count(pressed)),
        openLater: (...given) => parts.openFrom(...given),
        ...TEMP, initial, dropGone, fromHistoryState, fromSearch, stepsBack, toHistoryState, toSearch,
        hasHoursMark, hasUnsent, isAtHours, isLeavingMemo, leaveHours, outerState, restoreHours, writeHistory,
      }
      parts = new Function(...Object.keys(scope), outputText)(...Object.values(scope))
      // 写す effect は、描くたびに前の 0ms を捨てて置き直す。
      const { write } = parts
      if (synced !== undefined) synced.run = () => {}
      synced = later(() => write())
      // 店の画面は、現れた時に `hours` が付いていたら、自分で戻る。
      const top = stackRef.current.layers.findLast((layer) => layer.kind === 'shop')?.id ?? null
      if (top !== mounted) keepHoursEntry(false)
      if (top !== null && top !== mounted) {
        later(() => {
          if (!isHoursKept() && new URLSearchParams(window.location.search).has(HOURS_PARAM)) parts.leaveHoursEntry()
        })
      }
      mounted = top
    }
    offs.push(
      subscribePop((event) => parts.onPop(event)),
      // 店の画面の受け手。
      subscribePop(() => {
        const params = new URLSearchParams(window.location.search)
        keepHoursEntry(mounted !== null && params.has(HOURS_PARAM) && params.get('shop') === mounted)
      }),
    )
    const step = () => {
      tasks.shift().run()
      if (dirty) render()
    }
    const settle = () => {
      while (tasks.length > 0) step()
    }
    const act = (run) => {
      run()
      if (dirty) render()
    }
    render()
    settle()
    goes.length = 0
    const page = {
      goes, settle, step,
      press: (layer) => act(() => parts.openFrom(layer, null)),
      push: (layer) => act(() => parts.push(layer, null)),
      close: (keep = 0, after) => act(() => parts.closeTo(keep, after)),
      go: (by) => window.history.go(by),
      hours: () => pushHours(parts.urlWithHours(true)),
      leaveHours: () => {
        if (!isHoursKept()) return
        keepHoursEntry(false)
        leaveHours()
      },
      nextSeen,
      reread: () => setRereading(true),
      answer: () => {
        entries[at] = { state: { nextMark: true }, url: nextUrl }
        setRereading(false)
        render()
      },
      shown: () => stackRef.current.layers.map((layer) => layer.id ?? layer.kind),
      depth: () => stackRef.current.depth,
      pressed: () => pressed,
      url: () => entries[at].url,
      index: () => at,
      entries: () => entries.map(({ url }) => url),
      state: () => entries[at].state,
    }
    /** 今の項目が、見えている重なりと同じで、「戻る」1 回で横の画面が無くなる。 */
    page.assertOneBack = (label) => {
      assert.deepEqual(fromHistoryState(page.state(), 'a')?.layers.map((layer) => layer.id ?? layer.kind), page.shown(), label)
      assert.equal(page.index(), 2, `${label}: 項目が 2 つ並ばない`)
      page.go(-1)
      settle()
      assert.deepEqual(page.shown(), [], label)
      assert.equal(page.url(), '/memo', label)
    }
    return page
  }
  const later = (run) => () => {
    try {
      run()
    } finally {
      leavePage()
      delete globalThis.window
      delete globalThis.document
    }
  }

  it('店 → 別の店 → 戻る = 空、進む = 後の店', later(() => {
    const page = open()
    page.press(A)
    page.settle()
    page.press(B)
    page.settle()
    assert.deepEqual([page.shown(), page.depth()], [[B.id], 1])
    page.assertOneBack('入れ替え')
    page.go(1)
    page.settle()
    assert.deepEqual(page.shown(), [B.id])
  }))
  it('営業時間から別の店・ペン・「設定」: 1 つ戻し終えてから替わり、項目が 2 つ並ばない', later(() => {
    for (const next of [B, WRITE, SETTINGS]) {
      const page = open()
      page.press(A)
      page.settle()
      page.hours()
      page.press(next)
      assert.deepEqual(page.shown(), [A.id], '戻し終えるまで替わらない')
      page.settle()
      assert.deepEqual(page.goes, [-1])
      assert.deepEqual(page.shown(), [next.id ?? next.kind])
      page.assertOneBack(next.kind)
    }
  }))
  it('戻る途中に押した店が残る', later(() => {
    const page = open()
    page.press(A)
    page.settle()
    page.close()
    page.press(B)
    page.settle()
    assert.deepEqual(page.shown(), [B.id])
    page.assertOneBack('戻る途中')
  }))
  it('営業時間の「戻る」の直後に別の店: 戻るのは 1 つで、メモの外へ出ない(URL で直に開いた店でも)', later(() => {
    for (const shopId of [null, A.id]) {
      const page = open({ shopId })
      if (shopId === null) page.press(A)
      page.settle()
      const depth = page.depth()
      page.hours()
      page.leaveHours()
      page.press(B)
      page.settle()
      assert.deepEqual(page.goes, [-1])
      assert.deepEqual(page.shown(), [B.id])
      assert.equal(page.url(), `/memo?shop=${B.id}`)
      assert.deepEqual([page.depth(), page.index()], [depth, depth + 1])
    }
  }))
  it('待つ間に 2 つ押したら、後の店だけ', later(() => {
    const page = open()
    page.press(A)
    page.settle()
    page.close()
    page.press(B)
    page.press(C)
    page.settle()
    assert.deepEqual(page.shown(), [C.id])
    page.assertOneBack('後の店')
  }))
  it('同じ店・同じ「設定」は、項目を替えない', later(() => {
    for (const layer of [A, SETTINGS]) {
      const page = open()
      page.press(layer)
      page.settle()
      const before = page.state()
      page.press(layer)
      page.settle()
      assert.equal(page.state(), before)
      assert.equal(page.pressed(), layer === A ? 1 : 0)
    }
  }))
  it('自分で戻る途中に別の店: 戻るのは 1 つで、その店が開く', later(() => {
    const page = open()
    page.press(A)
    page.settle()
    page.hours()
    page.press(B)
    page.settle()
    page.goes.length = 0
    page.go(1)
    // 進み終え、現れた A の画面が自分で戻り始めた所まで。
    while (page.goes.length < 2) page.step()
    page.press(C)
    page.settle()
    assert.deepEqual(page.goes, [1, -1])
    assert.deepEqual(page.shown(), [C.id])
    assert.equal(page.url(), `/memo?shop=${C.id}`)
    page.go(-1)
    page.settle()
    assert.deepEqual(page.shown(), [])
  }))
  it('閉じた後にする事が残る: リストの画面を閉じる途中に別の店を押しても、入れ替えの後に 1 回だけ呼ぶ', later(() => {
    const page = open()
    page.press(A)
    page.settle()
    page.push({ kind: 'list', id: null })
    page.settle()
    const seen = []
    page.close(1, () => seen.push(page.shown()))
    page.press(B)
    page.settle()
    assert.deepEqual(seen, [[B.id]])
    assert.deepEqual(page.shown(), [B.id])
  }))
  it('書く行の上に開いた物は積む。詳細・設定からの入れ替えも、「戻る」1 回', later(() => {
    const page = open()
    page.press(SETTINGS)
    page.settle()
    page.press(A)
    page.settle()
    page.assertOneBack('設定 → 店')
    page.press(WRITE)
    page.settle()
    page.press(A)
    assert.deepEqual(page.shown(), ['write', A.id])
  }))
  it('電話の形では、いつも積む', later(() => {
    const page = open({ form: 'phone' })
    page.press(A)
    page.settle()
    page.press(A)
    page.settle()
    page.press(B)
    page.settle()
    assert.deepEqual([page.shown(), page.depth(), page.entries().length], [[A.id, A.id, B.id], 3, 5])
  }))

  /** A を開いて、読み直しを始めた所。 */
  const rereading = () => {
    const page = open()
    page.press(A)
    page.settle()
    page.nextSeen.length = 0
    page.reread()
    return page
  }
  /** 答えが入り、替わった店が Next.js に 1 回だけ渡って、「戻る」1 回で閉じる。 */
  const assertSentOnce = (page, label) => {
    page.answer()
    page.settle()
    assert.deepEqual(page.shown(), [B.id], label)
    assert.deepEqual(page.nextSeen, [`/memo?shop=${B.id}`], label)
    page.assertOneBack(label)
  }
  it('読み直しの途中の入れ替えは Next.js に渡らず、終わった後に 1 回だけ渡る', later(() => {
    const page = rereading()
    page.press(B)
    page.settle()
    assert.deepEqual([page.shown(), page.url(), page.nextSeen], [[B.id], `/memo?shop=${B.id}`, []])
    assertSentOnce(page, '入れ替え')
  }))
  it('読み直しの途中に、閉じる途中・営業時間から別の店: 戻る動きも Next.js に渡らない', later(() => {
    for (const from of ['close', 'hours', 'leaveHours']) {
      const page = rereading()
      if (from !== 'close') page.hours()
      if (from !== 'hours') page[from]()
      page.press(B)
      page.settle()
      assert.deepEqual([page.goes, page.shown(), page.nextSeen], [[-1], [B.id], []], from)
      assertSentOnce(page, from)
    }
  }))
  it('読み直しの答えで URL から `hours` が消えた直後に別の店: 営業時間の項目を書き換えず、1 つ戻してから替わる', later(() => {
    for (const closed of [false, true]) {
      const label = closed ? '「戻る」の直後' : '開いたまま'
      const page = rereading()
      page.hours()
      if (closed) page.leaveHours()
      page.answer()
      assert.deepEqual([page.url(), page.index()], [`/memo?shop=${A.id}`, 3], label)
      page.press(B)
      page.settle()
      assert.deepEqual([page.goes, page.shown()], [[-1], [B.id]], label)
      page.assertOneBack(label)
    }
  }))
})
