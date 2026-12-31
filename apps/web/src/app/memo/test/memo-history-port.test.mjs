// 履歴の口(`memo-history.ts` の下の半分)。履歴と Next.js の受け手の代役で動かす。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { runAction, subscribeActionsDone } from '../../../lib/action-hold.ts'
import { leaveToLogin } from '../../../lib/session-ended.ts'
import {
  hasHoursMark,
  hasUnsent,
  isLeavingMemo,
  isHoursKept,
  keepHoursEntry,
  leaveHours,
  pushHours,
  resetHistory,
  restoreHours,
  setRereading,
  startLeaving,
  subscribePop,
  writeHistory,
} from '../memo-history.ts'

const before = { window: globalThis.window, document: globalThis.document }
const NEXT = { nextMark: true }
let entries
let at
let listeners
let nextPops
let moves
let hidden
let offs

/** window の受け手を、本物と同じ順(capture が先・付けた順)で呼ぶ。 */
function fire() {
  let stopped = false
  const event = { state: entries[at].state, stopImmediatePropagation: () => (stopped = true) }
  for (const { run } of [...listeners].sort((a, b) => Number(b.capture) - Number(a.capture))) {
    if (stopped) return
    run(event)
  }
}
function go(by) {
  at += by
  fire()
}
const on = (listener) => {
  const off = subscribePop(listener)
  offs.push(off)
  return off
}

beforeEach(() => {
  entries = [{ state: { ...NEXT, memo: 'a' }, url: '/memo' }]
  at = 0
  listeners = []
  nextPops = 0
  moves = []
  hidden = ''
  offs = []
  globalThis.window = {
    history: {
      get state() { return entries[at].state },
      pushState: (state, _title, url) => {
        entries.splice(at + 1, Infinity, { state, url })
        at += 1
      },
      replaceState: (state, _title, url) => (entries[at] = { state, url }),
      back: () => moves.push('back'),
    },
    location: {
      get pathname() { return new URL(entries[at].url, 'http://localhost').pathname },
      get href() { return entries[at].url },
      replace: (to) => moves.push(to),
    },
    sessionStorage: { setItem() {} },
    getComputedStyle: () => ({ display: hidden === '' ? 'flex' : hidden }),
    addEventListener: (type, run, options) => {
      if (type === 'popstate') listeners.push({ run, capture: options?.capture === true })
    },
    removeEventListener: (_type, run) => (listeners = listeners.filter((one) => one.run !== run)),
  }
  globalThis.document = { body: { style: { set display(value) { hidden = value } } } }
  // Next.js の受け手は、メモの画面より先に付いていることがある。
  window.addEventListener('popstate', () => (nextPops += 1))
})
afterEach(() => {
  for (const off of offs) off()
  keepHoursEntry(false)
  resetHistory()
  Object.assign(globalThis, before)
})

describe('履歴を書く', () => {
  it('ふだんは、渡された物だけを URL 付きで書く(今の項目の印を写さない)', () => {
    const mine = { memo: 'b' }
    writeHistory('push', mine, '/memo?shop=1')
    assert.deepEqual(entries, [{ state: { ...NEXT, memo: 'a' }, url: '/memo' }, { state: { memo: 'b' }, url: '/memo?shop=1' }])
    // Next.js は渡された物に印を書き足すので、手元の物をそのまま渡さない。
    assert.notEqual(entries[1].state, mine)
    writeHistory('replace', { memo: 'c' }, '/memo?view=map')
    assert.deepEqual(entries[1], { state: { memo: 'c' }, url: '/memo?view=map' })
    assert.equal(hasUnsent(), false)
  })
  it('読み直しの間は、今の項目の印ごと写す。前の `memo` と `memoHours` は残らない', () => {
    entries[0].state = { ...NEXT, memo: 'a', memoHours: true }
    setRereading(true)
    writeHistory('push', {}, '/memo?view=map')
    assert.deepEqual(entries[1], { state: NEXT, url: '/memo?view=map' })
    writeHistory('replace', { memo: 'b' }, '/memo')
    assert.deepEqual(entries[1], { state: { ...NEXT, memo: 'b' }, url: '/memo' })
  })
  it('渡していない動きは、読み直しが終わった後にだけ「在る」になり、1 回渡すと消える', () => {
    setRereading(true)
    writeHistory('push', { memo: 'b' }, '/memo')
    assert.equal(hasUnsent(), false)
    setRereading(false)
    assert.equal(hasUnsent(), true)
    writeHistory('replace', { memo: 'b' }, '/memo')
    assert.deepEqual([hasUnsent(), entries[1].state], [false, { memo: 'b' }])
  })
})

describe('外枠が外れた時', () => {
  it('読み直しの印も、渡していない印も残らない', () => {
    setRereading(true)
    writeHistory('push', { memo: 'b' }, '/memo')
    resetHistory()
    assert.equal(hasUnsent(), false)
    writeHistory('replace', { memo: 'c' }, '/memo')
    assert.deepEqual(entries[1].state, { memo: 'c' })
    assert.equal(hasUnsent(), false)
  })
})

describe('「戻る」を受ける', () => {
  const settle = () => {
    setRereading(false)
    return hasUnsent()
  }
  it('受け手が付けた順に全部呼ばれ、外した物は呼ばれない。window の受け手は 1 つ', () => {
    const log = []
    on(() => log.push(1))
    const off = on(() => log.push(2))
    on(() => log.push(3))
    assert.equal(listeners.length, 2)
    setRereading(true)
    fire()
    off()
    fire()
    assert.deepEqual(log, [1, 2, 3, 1, 3])
  })
  it('全部外すと、window の受け手も外れる', () => {
    on(() => {})()
    assert.equal(listeners.length, 1)
  })
  it('読み直しの間は Next.js に渡さず、後で渡す', () => {
    on(() => {})
    writeHistory('push', { memo: 'b' }, '/memo?shop=1')
    setRereading(true)
    go(-1)
    assert.equal(nextPops, 0)
    assert.equal(settle(), true)
  })
  it('読み直しの間でなければ渡す', () => {
    on(() => {})
    fire()
    assert.deepEqual([nextPops, settle()], [1, false])
  })
  it('ほかの頁へ戻る時は、読み直しの間でも渡す', () => {
    on(() => {})
    entries = [{ state: NEXT, url: '/saved' }, ...entries]
    at = 1
    setRereading(true)
    go(-1)
    assert.deepEqual([nextPops, settle()], [1, false])
  })
  it('ほかの頁へ進む途中の「戻る」は、渡さない間でも 1 回だけ止めない(Next.js が移動を捨てる)', () => {
    let seen = 0
    on(() => (seen += 1))
    setRereading(true)
    startLeaving()
    writeHistory('replace', { memo: 'b' }, '/memo')
    fire()
    assert.deepEqual([seen, nextPops, isLeavingMemo()], [1, 1, false])
    fire()
    assert.deepEqual([seen, nextPops], [2, 1])
  })
  it('進む途中の印は、外枠が外れた時と、Next.js に渡して書いた時にも下りる', () => {
    startLeaving()
    resetHistory()
    assert.equal(isLeavingMemo(), false)
    startLeaving()
    writeHistory('replace', { memo: 'b' }, '/memo')
    assert.equal(isLeavingMemo(), false)
  })
  it('`/login` へ移る途中は止めない(戻っても、もう 1 度移る)', () => {
    on(() => {})
    setRereading(true)
    leaveToLogin()
    fire()
    assert.deepEqual(moves, ['/login', '/login'])
    assert.equal(nextPops, 1)
  })
  it('控えから戻って読み直す途中(`restore-reload.ts` が CSS で `<body>` を消す)も止めない', () => {
    let again = 0
    on(() => {})
    setRereading(true)
    hidden = 'none'
    window.addEventListener('popstate', () => (again += 1))
    fire()
    assert.equal(again, 1)
  })
})

describe('Server Action の間', () => {
  const tick = () => new Promise((done) => setTimeout(done, 5))
  /** 答えを手で返す受け口。 */
  const action = () => {
    let answer
    let fail
    const gate = new Promise((resolve, reject) => ([answer, fail] = [resolve, reject]))
    return { sent: runAction(() => gate), answer, fail }
  }
  it('書き込みも「戻る」も Next.js に渡さず、全部終わった時に 1 回知らせる(重なっても)', async () => {
    let done = 0
    offs.push(subscribeActionsDone(() => (done += 1)))
    on(() => {})
    const one = action()
    const two = action()
    writeHistory('push', { memo: 'b' }, '/memo?shop=1')
    assert.deepEqual(entries[1].state, { ...NEXT, memo: 'b' })
    go(-1)
    assert.equal(nextPops, 0)
    one.answer('x')
    assert.equal(await one.sent, 'x')
    await tick()
    assert.deepEqual([done, hasUnsent()], [0, false])
    two.answer()
    await two.sent
    // 答えが返った直後は、Next.js がまだ後片付けをしている。
    assert.equal(hasUnsent(), false)
    await tick()
    assert.deepEqual([done, hasUnsent()], [1, true])
    writeHistory('replace', { memo: 'a' }, '/memo')
    assert.deepEqual([entries[0].state, hasUnsent()], [{ memo: 'a' }, false])
  })
  it('投げても終わり、元の誤りを返す', async () => {
    const one = action()
    one.fail(new Error('切れた'))
    await assert.rejects(one.sent, /切れた/)
    await assert.rejects(runAction(() => { throw new Error('すぐ') }), /すぐ/)
    await tick()
    on(() => {})
    fire()
    assert.equal(nextPops, 1)
  })
  it('読み直しが続く時は、その後まで渡さない', async () => {
    const one = action()
    writeHistory('replace', { memo: 'b' }, '/memo')
    one.answer()
    await one.sent
    setRereading(true)
    await tick()
    assert.equal(hasUnsent(), false)
    setRereading(false)
    assert.equal(hasUnsent(), true)
  })
  it('外枠が外れて付け直しても、前の Server Action が終わるまでは渡さない。終われば残らない', async () => {
    const one = action()
    writeHistory('replace', { memo: 'b' }, '/memo')
    resetHistory()
    writeHistory('replace', { memo: 'c' }, '/memo')
    assert.deepEqual(entries[0].state, { ...NEXT, memo: 'c' })
    one.answer()
    await one.sent
    await tick()
    assert.equal(hasUnsent(), true)
    writeHistory('replace', { memo: 'c' }, '/memo')
    assert.deepEqual([entries[0].state, hasUnsent()], [{ memo: 'c' }, false])
  })
  it('ほかの頁へ戻る時と、`/login` へ移る途中は止めない', async () => {
    on(() => {})
    entries = [{ state: NEXT, url: '/saved' }, ...entries]
    at = 1
    const one = action()
    go(-1)
    assert.equal(nextPops, 1)
    at = 1
    leaveToLogin()
    fire()
    assert.deepEqual([nextPops, moves], [2, ['/login', '/login']])
    one.answer()
    await one.sent
    await tick()
  })
})

describe('営業時間の項目', () => {
  it('続けて呼んでも 1 つだけ戻り、戻し終えると次が効く。ほかの受け手も呼ばれる', () => {
    let pops = 0
    on(() => (pops += 1))
    leaveHours()
    leaveHours()
    assert.deepEqual(moves, ['back'])
    fire()
    leaveHours()
    assert.deepEqual([moves, pops], [['back', 'back'], 1])
    fire()
  })
  it('読み直しの間に開いて、答えで項目が URL ごと書き換わっても、開いた時の URL で書き直して渡す', () => {
    setRereading(true)
    pushHours('/memo?shop=1&hours=1')
    assert.deepEqual(entries[1].state, { ...NEXT, memo: 'a', memoHours: true })
    // Next.js が、自分の知っている URL と印だけにする。
    entries[1] = { state: NEXT, url: '/memo' }
    setRereading(false)
    assert.equal(restoreHours(), true)
    assert.deepEqual(entries[1], { state: { memo: 'a', memoHours: true }, url: '/memo?shop=1&hours=1' })
    assert.equal(hasUnsent(), false)
  })
  it('答えが届かず中身が残っていても、読み直しの間の動きは、終わった後に 1 回だけ渡す', () => {
    setRereading(true)
    pushHours('/memo?shop=1&hours=1')
    setRereading(false)
    assert.equal(restoreHours(), true)
    // Next.js の印の無い書き込みだけが、Next.js に届く。
    assert.deepEqual(entries[1], { state: { memo: 'a', memoHours: true }, url: '/memo?shop=1&hours=1' })
    assert.equal(hasUnsent(), false)
  })
  it('中身が残っていて、渡す物が無ければ書かない。閉じた後は何もしない', () => {
    pushHours('/memo?shop=1&hours=1')
    const kept = entries[1]
    assert.equal(restoreHours(), true)
    assert.equal(entries[1], kept)
    keepHoursEntry(false)
    entries[1] = { state: NEXT, url: '/memo' }
    assert.deepEqual([restoreHours(), isHoursKept(), hasHoursMark()], [false, false, false])
    assert.deepEqual(entries[1], { state: NEXT, url: '/memo' })
  })
})

describe('配線', () => {
  const root = new URL('../', import.meta.url)
  const read = (path) => readFileSync(new URL(path, root), 'utf8')
  it('`memo/` のほかの所は、履歴を直に書かず、直に戻らず、`popstate` を直に受けない', () => {
    const files = readdirSync(root, { recursive: true }).filter((path) => /\.tsx?$/.test(path) && !path.includes('test/') && path !== 'memo-history.ts')
    assert.ok(files.includes('memo-app.tsx') && files.includes('write/use-hours-history.ts'))
    for (const path of files) {
      assert.doesNotMatch(read(path), /history\.(pushState|replaceState|back)\(|EventListener\(\s*['"]popstate/, path)
    }
  })
  const app = read('memo-app.tsx')
  it('印は読み直しを始める前に立て、終わりと、外枠が外れる時に下ろす', () => {
    assert.match(app, /setRereading\(true\)\n\s*reread\(\)/)
    assert.match(app, /const reread = useCallback\(\(\) => \{\n\s*tempStore\.startRead\(\)\n\s*startRefresh\(\(\) => router\.refresh\(\)\)/)
    assert.match(app, /rereadRef\.current = null\n\s*setRereading\(false\)/)
    assert.match(app, /goneRef\.current = true\n\s*resetHistory\(\)/)
    assert.equal(app.split('rereadRef.current = null').length, 2)
  })
  it('外枠の effect は、営業時間の項目を店の URL に書き換える前に書き直し、読み直しが終わるたびに走る', () => {
    const hours = app.indexOf('if (restoreHours()) return')
    assert.ok(hours > app.indexOf("if (afterPopRef.current !== null) return\n      // 営業") && hours < app.indexOf("writeHistory('replace', state, url)"))
    assert.match(app, /=== url && !hasUnsent\(\)\) return/)
    assert.match(app, /\[view, listId, stack, rows, refreshing, actionsDone, apply, userId, returned, initial, tempStore\]/)
    assert.match(app, /useEffect\(\(\) => subscribeActionsDone\(countDone\), \[\]\)/)
  })
  it('ほかの頁へ進む時は印を立て、着くまで履歴を書き直さない。新しいタブで開く押し方では立てない', () => {
    assert.match(app, /onLeave=\{\(settingsTop\) => \{\n\s*startLeaving\(\)\n\s*putKeep\(/)
    assert.match(app, /startLeaving\(\)\n\s*router\.replace\(path\)/)
    const guard = app.indexOf('if (isLeavingMemo()) return')
    assert.ok(guard > 0 && guard < app.indexOf('if (restoreHours()) return'))
    assert.match(read('settings/memo-settings.tsx'), /if \(isPlainClick\(event\)\) onLeave\(/)
    // ほかに出る道を足したら、ここで気づく。
    const files = readdirSync(root, { recursive: true }).filter((path) => /\.tsx?$/.test(path) && !path.includes('test/'))
    const exits = files.flatMap((path) => [...read(path).matchAll(/<Link(?=\s)|router\.(?:push|replace)\(/g)].map(([text]) => `${path} ${text}`))
    assert.deepEqual(exits.toSorted(), ['memo-app.tsx router.replace(', 'memo-keep.ts router.push(', 'settings/memo-settings.tsx <Link'])
  })
  it('リストの画面を閉じた時は、設定の同じ行を探して焦点を返す(消した時は包み)', () => {
    assert.match(app, /\[data-layer="\$\{last\.key\}"\] \[data-list="\$\{bottom\.id \?\? ''\}"\]/)
    assert.match(app, /deletedListsRef\.current\.delete\(bottom\.key\) \|\| !focusOn\(row\)\) focusTop\(\)/)
    const settings = read('settings/memo-settings.tsx')
    assert.match(settings, /data-list=\{list\.id\}[^>]*onClick=\{\(\) => editList\(list\)\}/)
    assert.match(settings, /data-list=""[^>]*onClick=\{\(\) => editList\(null\)\}/)
  })
})
