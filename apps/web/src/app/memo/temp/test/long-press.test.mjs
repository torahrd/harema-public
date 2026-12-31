// 店の長押しで「店を選択」に入る(T-1b)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import { byClass, clean, cutApp, draw, parts, row } from './draw.mjs'

const { startLongPress } = await import('../use-long-press.ts')
const { ListRow } = await import('../../list/list-row.tsx')
const { ListPage } = await import('../../list/list-page.tsx')

/** 窓の代わり。受けている物へ、登録した順に渡す。 */
function screen() {
  const heard = new Map()
  const target = {
    setTimeout: (go, ms) => setTimeout(go, ms),
    clearTimeout: (id) => clearTimeout(id),
    addEventListener: (type, go) => heard.set(type, [...(heard.get(type) ?? []), go]),
    removeEventListener: (type, go) => heard.set(type, (heard.get(type) ?? []).filter((one) => one !== go)),
  }
  const fire = (type, event = {}) => {
    const all = { stopped: false, held: false, detail: 1, stopPropagation: () => (all.stopped = true), preventDefault: () => (all.held = true), ...event }
    for (const go of heard.get(type) ?? []) go(all)
    return all
  }
  return { target, fire, waiting: () => [...heard.values()].flat().length }
}
const START = { button: 0, isPrimary: true, ctrlKey: false, clientX: 100, clientY: 100 }
function press(over = {}) {
  const { target, fire, waiting } = screen()
  let count = 0
  startLongPress({ ...START, ...over }, () => (count += 1), target)
  return { fire, waiting, wait: (ms) => mock.timers.tick(ms), count: () => count }
}

globalThis.Element = class {}

beforeEach(() => {
  clean()
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout'] })
})

describe('長押しの決まり', () => {
  it('499ms では入らず、500ms で 1 回だけ入る', () => {
    const one = press()
    one.wait(499)
    assert.equal(one.count(), 0)
    one.wait(1)
    assert.equal(one.count(), 1)
    one.wait(5000)
    assert.equal(one.count(), 1)
  })
  it('499ms で離したら入らず、店を開く click は止まらない', () => {
    const one = press()
    one.wait(499)
    one.fire('pointerup')
    const click = one.fire('click')
    one.wait(1000)
    assert.deepEqual([one.count(), click.stopped, one.waiting()], [0, false, 0])
  })
  it('11px 動いたら選ばない(10px までは残る)', () => {
    const near = press()
    near.fire('pointermove', { clientX: 106, clientY: 108 })
    near.wait(500)
    assert.equal(near.count(), 1)
    const far = press()
    far.fire('pointermove', { clientX: 100, clientY: 111 })
    // 元の所へ戻っても、入り直さない。
    far.fire('pointermove', { clientX: 100, clientY: 100 })
    far.wait(1000)
    assert.equal(far.count(), 0)
  })
  it('払い・送り・2 本目の指・取り消しでは入らない', () => {
    for (const type of ['scroll', 'pointerdown', 'pointercancel']) {
      const one = press()
      one.wait(300)
      one.fire(type)
      one.wait(1000)
      assert.equal(one.count(), 0, type)
    }
  })
  it('右ボタン・2 本目の指から・Control + クリックは数えない', () => {
    for (const over of [{ button: 2 }, { isPrimary: false }, { ctrlKey: true }]) {
      const one = press(over)
      one.wait(1000)
      assert.deepEqual([one.count(), one.waiting()], [0, 0], JSON.stringify(over))
    }
  })
  it('長押しの後に店が開かない(続く click を 1 回だけ捨てる)', () => {
    const one = press()
    one.wait(500)
    one.fire('pointerup')
    const first = one.fire('click')
    const second = one.fire('click')
    assert.deepEqual([first.stopped, first.held, second.stopped, one.waiting()], [true, true, false, 0])
  })
  it('click が届かなかった時は、次に触れた物の click を捨てない', () => {
    const one = press()
    one.wait(500)
    one.fire('pointerup')
    one.fire('pointerdown')
    assert.equal(one.fire('click').stopped, false)
  })
  it('キーボードの Enter の click は捨てない', () => {
    const one = press()
    one.wait(500)
    assert.equal(one.fire('click', { detail: 0 }).stopped, false)
  })
  it('押している間に端末が出すメニューだけを止める', () => {
    const one = press()
    assert.equal(one.fire('contextmenu').held, true)
    one.fire('pointerup')
    assert.equal(one.fire('contextmenu').held, false)
  })
})

const SHOP = row('a')
const rowProps = { row: SHOP, lists: [], visible: true, here: null, marked: false, above: false, onOpen: () => {}, onGenre: () => {} }

describe('一覧の行', () => {
  it('長押しは店の字にだけ付き、余白には付かない', () => {
    const all = draw(ListRow, { ...rowProps, onLongPress: () => {} })
    const held = all.filter(({ props }) => props.onPointerDown !== undefined)
    assert.deepEqual(held, byClass(all, 'ml-shop'))
    assert.equal(held.length, 1)
  })
  it('選ぶ間は行の全体が印の付け外しで、長押しは無い。入れられない店は押せない', () => {
    for (const picked of [true, false]) {
      const pressed = []
      const all = draw(ListRow, { ...rowProps, picked, onPick: (one) => pressed.push(one.id), onLongPress: () => {} })
      assert.ok(all.every(({ props }) => props.onPointerDown === undefined))
      const [whole] = all
      assert.deepEqual([whole.props.role, whole.props['aria-checked']], ['checkbox', picked])
      whole.props.onClick()
      assert.deepEqual(pressed, ['a'])
    }
    const none = draw(ListRow, { ...rowProps, picked: null, onPick: () => {} })
    assert.ok(none.every(({ type, props }) => type !== 'button' && props.onClick === undefined && type?.name !== 'TempCheck'))
  })
})

describe('一覧の頁', () => {
  const page = (over) =>
    draw(ListPage, {
      pageKey: 'all', label: '', groups: { want: [SHOP], again: [row('b')], noThanks: [] }, lists: [], current: true, watching: true,
      filtered: false, noThanksOpen: false, here: null, markId: null, openedId: null, write: null, writeSlot: 'slot',
      onScroll: () => {}, onOpenShop: () => {}, onGenre: () => {}, onShowAll: () => {}, onToggleNoThanks: () => {}, onWrite: () => {},
      onLongPress: () => {}, pick: null, ...over,
    })
  it('書いている間は長押しで選ばない(書いた字の行は残る)', () => {
    assert.deepEqual(parts(page({}), 'ListRow').map(({ props }) => typeof props.onLongPress), ['function', 'function'])
    const writing = page({ write: { after: 'a', status: 'want_to_go' } })
    assert.deepEqual(parts(writing, 'ListRow').map(({ props }) => props.onLongPress), [undefined, undefined])
    assert.equal(writing.filter(({ key }) => key === 'write').length, 1)
    // 外枠も、書いている間・選ぶ間・入口が閉じている間は渡さない(地図の下の一覧は、これだけを見る)。
    assert.equal(
      cutApp('const longPress = ', '\n'),
      'temp.open && tempPick === undefined && writing === undefined ? onLongPress : undefined',
    )
  })
  it('余白を押すと書き始める。選ぶ間は書き始めない', () => {
    const blank = (over) => {
      const wrote = []
      const [root] = page({ onWrite: (at) => wrote.push(at), ...over })
      root.props.onClick?.({ target: null, clientY: 0, currentTarget: { querySelectorAll: () => [] } })
      return wrote.length
    }
    assert.equal(blank({}), 1)
    assert.equal(blank({ pick: { stateOf: () => false, onToggle: () => {} } }), 0)
  })
})
