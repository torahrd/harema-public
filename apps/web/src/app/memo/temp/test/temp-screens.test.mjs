// 期限の窓の説明(T-1g)・店を書くペン・リンクを送る。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, beforeEach, describe, it, mock } from 'node:test'
import { byClass, clean, cutApp, draw, h, parts, row, run } from './draw.mjs'
import { dropGone, keepAfterSend, newTempDraft, togglePick, topLayer } from '../../../../../../../packages/shared/memo/index.ts'

const { en, ja } = await import('../../../../../../../packages/shared/i18n/index.ts')
const { TempExpirySheet } = await import('../temp-expiry-sheet.tsx')
const { TempSend } = await import('../temp-send.tsx')
const { TempOpen } = await import('../temp-open.tsx')
const { TempLists } = await import('../temp-lists.tsx')
const { TempConfirm, TempLines, TempSheet, jpPieces, sheetRoom } = await import('../temp-ui.tsx')
const { sentNote } = await import('../temp-parts.tsx')
const { sendLink, tempLink } = await import('../send-link.ts')
const { TempContext, addToTemp, createTempStore } = await import('../use-temp-draft.ts')

const { TEMP_SEND } = await import('../../../../lib/shared-lists/draft-flow.ts')

const HOUR = 60 * 60 * 1000
const CREATED = '2026-12-29T11:00:00.000Z'
const LIST = { id: 'a', name: '作り物の一時リスト', placeCount: 2, expiresAt: '2027-01-28T11:00:00.000Z', createdAt: CREATED, votes: 0 }

beforeEach(() => {
  clean()
  mock.timers.reset()
})

describe('期限の窓の説明', () => {
  const texts = (createdAt, passed = 0) => {
    clean()
    mock.timers.reset()
    mock.timers.enable({ apis: ['Date'], now: Date.parse(CREATED) + passed })
    const all = draw(TempExpirySheet, { days: 30, createdAt, busy: false, onClose: () => {}, onDone: () => {} })
    return parts(all, 'TempLines').at(-1).props.text
  }
  const TWO = '1〜90 日で設定できます。作成日時から数えます。'
  const END = '期限を過ぎると、一時リストは自動で削除されます。'
  it('送る前と、作って 23 時間 59 分までは 2 文', () => {
    assert.deepEqual(texts(null), [TWO, END])
    assert.deepEqual(texts(CREATED, 24 * HOUR - 60_000), [TWO, END])
  })
  it('作って 1 日たった後は経過の文(24 時間ちょうどから。日付は「12月29日 20:00」の形)', () => {
    assert.deepEqual(texts(CREATED, 24 * HOUR), [
      '作成日時(12月29日 20:00)から数えて最長 90 日です。1 日経過しているため、2〜90 日の範囲で設定できます。',
      END,
    ])
  })
})

describe('文の折れる所', () => {
  const SAID = 'リンクを開いた人と一時リストの作成者に表示されます。'
  it('助詞などの後に漢字・片仮名・「・英字が続く所で切り、ほかでは切らない', () => {
    assert.deepEqual(jpPieces(SAID), ['リンクを', '開いた', '人と', '一時リストの', '作成者に', '表示されます。'])
    assert.deepEqual(jpPieces('店の「A」はGoogleで開く'), ['店の', '「A」は', 'Googleで', '開く'])
    for (const one of ['', '1〜90 日です。', 'またはこちら', 'の 店', 'Anyone with the link can see it.']) {
      assert.deepEqual(jpPieces(one), one === '' ? [] : [one])
    }
  })
  it('辞書の文は、つなぐと元のまま', () => {
    const all = (value) => (typeof value === 'string' ? [value] : Object.values(value).flatMap(all))
    for (const dict of [ja, en]) for (const one of all(dict.web.sharedList)) assert.equal(jpPieces(one).join(''), one)
  })
  it('日本語の時だけ切れ目を入れ、英語の時は店名も切らない', () => {
    const kids = (text) => TempLines({ text })[0].props.children[0].props.children
    assert.deepEqual(kids(SAID).map(({ type, props }) => [type, props.children]), jpPieces(SAID).map((one) => ['span', one]))
    h.locale = 'en'
    assert.equal(kids('Voted for 作り物の店.'), 'Voted for 作り物の店.')
  })
})

describe('シートの置き方', () => {
  // iOS 26.5 の Safari で測った値(harema#509)。
  const room = (top, scrollY, height, scale = 1) => sheetRoom({ top, bottom: top + 714 }, scrollY, 714, { pageTop: scrollY, height, scale })
  it('キーボードが無い時と、拡大しただけの時は、3 つとも 0', () => {
    assert.deepEqual(room(0, 0, 714), { keyboard: 0, lift: 0, hidden: 0 })
    assert.deepEqual(room(0, 0, 357, 2), { keyboard: 0, lift: 0, hidden: 0 })
  })
  it('キーボードが出た直後と、欄を見せるために頁がずれた後', () => {
    assert.deepEqual(room(0, 0, 376), { keyboard: 338, lift: 44, hidden: 0 })
    assert.deepEqual(room(-303, 303, 376), { keyboard: 35, lift: 44, hidden: 303 })
  })
  it('余白と上限を足すのは 100 を超えた時だけ。低い帯だけの時も、その上に置く', () => {
    assert.deepEqual(room(0, 0, 614), { keyboard: 100, lift: 0, hidden: 0 })
    assert.deepEqual(room(0, 0, 613), { keyboard: 101, lift: 44, hidden: 0 })
  })
  it('頁がずれたら置き直し、閉じたら聞くのをやめる。CSS が 3 つの値を使う', () => {
    const real = { window: globalThis.window, document: globalThis.document }
    const put = {}
    const heard = new Set()
    const ears = (name) => ({
      addEventListener: (type, go) => heard.add(`${name}:${type}`) && (ears[`${name}:${type}`] = go),
      removeEventListener: (type) => heard.delete(`${name}:${type}`),
    })
    let top = 0
    try {
      const viewport = { height: 376, pageTop: 0, scale: 1, ...ears('viewport') }
      globalThis.window = { scrollY: 0, visualViewport: viewport, ...ears('window') }
      globalThis.document = { documentElement: { clientHeight: 714 } }
      draw(TempSheet, { label: '作り物', onClose: () => {}, children: null })
      const ref = h.slots.find((slot) => slot !== null && typeof slot === 'object' && 'current' in slot && slot.current === null)
      ref.current = {
        style: { setProperty: (name, value) => (put[name] = value) },
        parentElement: { getBoundingClientRect: () => ({ top, bottom: top + 714 }) },
      }
      const stop = h.effects.at(-1)()
      assert.deepEqual(put, { '--mt-keyboard': '338px', '--mt-lift': '44px', '--mt-hidden': '0px' })
      assert.deepEqual([...heard].sort(), ['viewport:resize', 'viewport:scroll', 'window:scroll'])
      top = -303
      globalThis.window.scrollY = viewport.pageTop = 303
      ears['window:scroll']()
      assert.deepEqual(put, { '--mt-keyboard': '35px', '--mt-lift': '44px', '--mt-hidden': '303px' })
      stop()
      assert.equal(heard.size, 0)
    } finally {
      Object.assign(globalThis, real)
    }
    const css = readFileSync(new URL('../temp.css', import.meta.url), 'utf8')
    const sheet = css.match(/\n\.mt-sheet \{[^}]*\}/)?.[0] ?? ''
    assert.ok(sheet.includes('  bottom: 0;'))
    assert.ok(sheet.includes('max-height: calc(100% - var(--memo-sa) - 24px - var(--mt-hidden, 0px));'))
    assert.ok(sheet.includes('padding: 20px 22px calc(var(--memo-sb) + 22px + var(--mt-lift, 0px) + var(--mt-keyboard, 0px));'))
  })
})

describe('確かめの窓の題', () => {
  const title = (value) => {
    const all = draw(TempConfirm, { title: value, body: '', confirmLabel: '', pending: false, onCancel: () => {}, onConfirm: () => {} })
    return byClass(all, 'mt-phrase').map(({ props }) => props.children)
  }
  it('句の並びは、句ごとに折れない塊で描く。1 つの文は塊に分けない', () => {
    assert.deepEqual(title(['一時リストを', '削除しますか？']), ['一時リストを', '削除しますか？'])
    assert.deepEqual(title('投票先を変更しますか？'), [])
  })
  it('削除の題は句の並びで渡す', () => {
    const store = outer({ searchOpen: false, shopsOpen: false })
    openAll(store)
    const show = () => draw(TempOpen, { list: LIST, active: true, onBack: () => {}, onPickSaved: () => {}, onWrite: () => {} })
    byClass(show(), 'mt-delete')[0].props.children.props.onClick({ currentTarget: { focus: () => {} } })
    assert.deepEqual(parts(show(), 'TempConfirm')[0].props.title, ['一時リストを', '削除しますか？'])
  })
})

/** 外枠が渡す物。 */
function outer({ searchOpen, shopsOpen }) {
  const store = createTempStore('me', [LIST])
  h.contexts.set(TempContext, { store, rows: [row('r')], lists: [], searchOpen, shopsOpen, shopsGate: shopsOpen })
  h.app = { note: (one) => h.log.push(['note', one]), refresh: () => h.log.push(['refresh']), ensureConsent: async () => true }
  return store
}
const pens = (all) => parts(all, 'TempPen').length
const sendAll = () => {
  const { draft } = togglePick(newTempDraft(null), row('r'))
  return draw(TempSend, { draft, active: true, onBack: () => {}, onWrite: () => {}, onSent: () => {}, onBusy: () => {} })
}
const openAll = (store) => {
  const place = { position: 0, savedPlaceId: null, googlePlaceId: null, shopName: '作り物の店', genre: null, area: null, memo: null }
  store.putOpened({ detail: { ...LIST, token: '0'.repeat(64), places: [place] }, counts: [] })
  return draw(TempOpen, { list: LIST, active: true, onBack: () => {}, onPickSaved: () => {}, onWrite: () => {} })
}

describe('店を書くペン', () => {
  it('Google の候補と番号の無い店の門が両方閉じている間は、送る前にも開いた所にも出さない。片方でも開けば出す', () => {
    for (const [searchOpen, shopsOpen] of [[false, false], [true, false], [false, true], [true, true]]) {
      const want = searchOpen || shopsOpen ? 1 : 0
      for (const screen of [sendAll, openAll]) {
        clean()
        const store = outer({ searchOpen, shopsOpen })
        assert.equal(pens(screen(store)), want, `${screen.name} ${searchOpen} ${shopsOpen}`)
      }
    }
  })
  it('番号の無い店の門は、今の改定に同意した人だけ開いている', () => {
    assert.equal(cutApp('const shopsOpen = ', '\n'), 'temp.shopsOpen && open && consentNotice === null')
  })
})

describe('リンクを送る', () => {
  const NOTES = { copied: 'コピーした', copyFailed: 'コピーできない' }
  const shareWith = (share) => Object.defineProperty(globalThis, 'navigator', { value: { share }, configurable: true })
  const sent = async (share) => {
    shareWith(share)
    return sentNote(await sendLink({ name: LIST.name, token: 't' }), NOTES)
  }
  it('送り先の一覧へ、名前とリンクだけを渡す', async () => {
    const calls = []
    assert.equal(await sent(async (input) => void calls.push(input)), null)
    assert.deepEqual(calls, [{ text: LIST.name, url: tempLink('t') }])
  })
  it('無いブラウザはコピーし、できたかを知らせる', async () => {
    assert.equal(await sent(undefined), NOTES.copied)
    h.copyText = async () => false
    assert.equal(await sent(undefined), NOTES.copyFailed)
  })
  it('開けない時も一時リストが残り、失敗を出さない', async () => {
    for (const name of ['NotAllowedError', 'AbortError', 'TypeError']) {
      assert.equal(await sent(() => Promise.reject(new DOMException('', name))), null, name)
    }
    // 外枠: 先に要約へ入れ、確かめを開いた所に替えてから、読み直しと送り先の一覧を始める。
    const send = { kind: 'tempSend', key: 2 }
    const store = createTempStore('me', [])
    store.setDraft(newTempDraft(null))
    const steps = []
    const finish = run(`return (key, list, token) => {${cutApp('const finishSend = (key: number, list: TempListSummary, token: string | null) => {', '\n  }\n')} }`, {
      tempStore: store,
      goneRef: { current: false },
      stackRef: { current: { layers: [{ kind: 'tempPick', key: 1, into: null, from: 'list' }, send] } },
      keepAfterSend,
      refresh: () => steps.push(['refresh', store.get().draft?.sentId, store.get().summaries.lists.length]),
      closeTo: (keep, after) => { steps.push(['close', keep]); after() },
      flushSync: (go) => go(),
      push: (layer) => steps.push(['push', layer]),
      sendLink: async (input) => { steps.push(['share', input]); return sendLink(input) },
      tellSent: (result) => steps.push(['tell', sentNote(result, NOTES)]),
    })
    shareWith(() => Promise.reject(new DOMException('', 'NotAllowedError')))
    finish(send.key, LIST, 't')
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(steps, [
      ['close', 0],
      ['push', { kind: 'temp', id: 'a' }],
      ['refresh', undefined, 1],
      ['share', { name: LIST.name, token: 't' }],
      ['tell', null],
    ])
    assert.deepEqual([store.get().summaries.lists, store.get().draft], [[LIST], null])
  })
})

describe('頁がまた見えた時の読み直し', () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  /** 描いた後の仕事を走らせる。`tab` は頁の見え方を変え、`close` は外す。 */
  const show = (all) => {
    const heard = new Set()
    globalThis.document = { visibilityState: 'visible', addEventListener: (_, run) => heard.add(run), removeEventListener: (_, run) => heard.delete(run) }
    const offs = h.effects.map((run) => run())
    return {
      all,
      tab: async (to) => {
        document.visibilityState = to
        for (const run of [...heard]) run()
        await settle()
      },
      close: () => offs.forEach((off) => off?.()),
    }
  }
  const PLACE = { position: 0, savedPlaceId: null, googlePlaceId: null, shopName: '作り物の店', genre: null, area: null, memo: null }
  const DETAIL = { ...LIST, token: '0'.repeat(64), places: [PLACE] }
  let reads
  let store
  /** 前に出た時の 1 回(`setTimeout`)は走らせず、頁が見えた時の分だけを数える。 */
  const open = (active = true) => show(draw(TempOpen, { list: LIST, active, onBack: () => {}, onPickSaved: () => {}, onWrite: () => {} }))
  beforeEach(() => {
    store = outer({ searchOpen: true, shopsOpen: true })
    store.putOpened({ detail: DETAIL, counts: [] })
    reads = 0
    h.actions.readTempList = async () => {
      reads += 1
      return { ok: true, detail: DETAIL, counts: [{ position: 0, votes: 2, voters: ['a', 'b'] }] }
    }
    globalThis.window = { setTimeout: () => 0, clearTimeout: () => {} }
  })
  after(() => {
    delete globalThis.window
    delete globalThis.document
  })

  it('開いた所: 見えたら 1 回読み、票を写す。隠れた時・後ろに居る時・外した後は読まない', async () => {
    const screen = open()
    await screen.tab('hidden')
    assert.equal(reads, 0)
    await screen.tab('visible')
    assert.equal(reads, 1)
    assert.equal(store.get().summaries.lists[0].votes, 2)
    screen.close()
    await screen.tab('visible')
    assert.equal(reads, 1)
    const behind = open(false)
    await behind.tab('visible')
    assert.equal(reads, 1)
  })
  it('窓を開いている間は読まず、閉じたら 1 回だけ読む', async () => {
    let screen = open()
    const row = parts(screen.all, 'TempRow')[0]
    row.props.onPress()
    screen.close()
    screen = open()
    assert.equal(parts(screen.all, 'PlaceSheet').length, 1)
    await screen.tab('visible')
    await screen.tab('visible')
    assert.equal(reads, 0)
    parts(screen.all, 'PlaceSheet')[0].props.onClose()
    screen.close()
    screen = open()
    await settle()
    assert.equal(reads, 1)
    screen.close()
    open()
    await settle()
    assert.equal(reads, 1)
  })
  it('往復の間は読まない(変える前の値が後から届かない)。終わったら 1 回だけ読む', async () => {
    let screen = open()
    parts(screen.all, 'TempRow')[0].props.onPress()
    screen = open()
    let answer
    h.actions.updateSharedListMemo = () => new Promise((resolve) => (answer = resolve))
    parts(screen.all, 'PlaceSheet')[0].props.onDone('書いた字')
    await screen.tab('visible')
    assert.equal(reads, 0)
    answer({ ok: true })
    await settle()
    screen.close()
    open()
    await settle()
    assert.equal(reads, 1)
  })
  it('設定の「一時リスト」: 見えたら外枠の読み直しを 1 回。隠れた時と外した後はしない', async () => {
    const screen = show(draw(TempLists, { onBack: () => {}, onOpen: () => {}, onCreate: () => {} }))
    const count = () => h.log.filter(([what]) => what === 'refresh').length
    await screen.tab('hidden')
    assert.equal(count(), 0)
    await screen.tab('visible')
    assert.equal(count(), 1)
    screen.close()
    await screen.tab('visible')
    assert.equal(count(), 1)
  })
})

describe('作った一時リストに足す', () => {
  const ITEMS = togglePick(newTempDraft('a'), row('r')).draft.items
  const add = async (answers, { agree = true, shopsOpen = false, shopsGate = false } = {}) => {
    clean()
    const store = createTempStore('me', [LIST])
    const sentNames = []
    h.actions.addTempPlaces = async (input) => {
      sentNames.push(input)
      const answer = answers.shift()
      if (answer instanceof Error) throw answer
      return answer
    }
    const log = []
    const ok = await addToTemp('a', ITEMS, {
      store, shopsOpen, shopsGate,
      notes: { added: 'added', changeGone: 'gone', placesLimit: 'limit', failed: 'failed' },
      note: (one) => log.push(one),
      refresh: () => log.push('refresh'),
      ensureConsent: async () => { log.push('consent'); return agree },
    })
    return { ok, log, sent: sentNames.length, lists: store.get().summaries.lists }
  }
  it('足せた数だけ増やす(もう入っている店は数えない)', async () => {
    const { ok, log, lists } = await add([{ ok: true, added: 1 }])
    assert.deepEqual([ok, log, lists[0].placeCount], [true, ['refresh', 'added'], 3])
    assert.equal((await add([{ ok: true, added: 0 }])).lists[0].placeCount, 2)
  })
  it('同意が要ると返ったら、同意の後に 1 回だけ送り直す。同意しなければ何も知らせない', async () => {
    const again = await add([{ ok: false, reason: 'consent_required' }, { ok: true, added: 1 }])
    assert.deepEqual([again.ok, again.sent, again.log], [true, 2, ['consent', 'refresh', 'added']])
    const no = await add([{ ok: false, reason: 'consent_required' }], { agree: false })
    assert.deepEqual([no.ok, no.sent, no.log], [false, 1, ['consent']])
  })
  it('消えていた・店が多い・落ちた', async () => {
    const gone = await add([{ ok: false, reason: 'gone' }])
    assert.deepEqual([gone.ok, gone.log, gone.lists], [false, ['refresh', 'gone'], []])
    assert.deepEqual((await add([{ ok: false, reason: 'limit' }])).log, ['limit'])
    assert.deepEqual((await add([{ ok: false, reason: 'failed' }])).log, ['failed'])
    assert.deepEqual((await add([new Error('切れた')])).log, ['failed'])
  })
})

describe('頁の読み直しと手元の要約', () => {
  const OTHER = { ...LIST, id: 'b' }
  it('作った直後に前の読み直しが遅れて届いても残り、消した物は戻らない', () => {
    const store = createTempStore('me', [OTHER])
    store.startRead()
    store.putList(LIST)
    store.removeList('b')
    store.receive([OTHER])
    assert.deepEqual(store.get().summaries.lists.map(({ id }) => id), ['a'])
    store.startRead()
    store.receive([LIST])
    assert.deepEqual(store.get().summaries.lists.map(({ id }) => id), ['a'])
  })
})

describe('URL と履歴から始める重なり', () => {
  const { searchHistory, restoredHistory } = run(
    `const goneState${cutApp('const goneState', '\n/** 替わる直前に')}\nreturn { searchHistory, restoredHistory }`,
    { TEMP_SEND, topLayer, keepAfterSend, dropGone },
  )
  const state = (draft, lists = [LIST]) => ({ draft, summaries: { lists } })
  const PICK = { kind: 'tempPick', key: 1, into: null, from: 'map' }
  const SEND = { kind: 'tempSend', key: 2 }
  const SETTINGS = { kind: 'settings', key: 0 }
  it('?temp=send は、作る下書きが在る時だけ確かめを開き、「戻る」で「店を選択」へ移る', () => {
    const open = (draft) => searchHistory({ shopId: null, temp: TEMP_SEND }, [], state(draft)).layers.map(({ kind }) => kind)
    assert.deepEqual(open(newTempDraft(null)), ['tempPick', 'tempSend'])
    assert.deepEqual(open(null), [])
    assert.deepEqual(open(newTempDraft('a')), [])
  })
  it('?temp=<id> は、要約に在る時だけ開く', () => {
    const open = (temp) => searchHistory({ shopId: null, temp }, [], state(null)).layers
    assert.deepEqual(open('a'), [{ kind: 'temp', key: 0, id: 'a' }])
    assert.deepEqual(open('gone'), [])
  })
  it('読み直し: 下書きが在れば確かめのまま、無ければ来た所だけが残る', () => {
    const saved = { layers: [SETTINGS, PICK, SEND], depth: 3 }
    const kinds = (now) => restoredHistory(saved, [], [], now).layers.map(({ kind }) => kind)
    assert.deepEqual(kinds(state(newTempDraft(null))), ['settings', 'tempPick', 'tempSend'])
    assert.deepEqual(kinds(state(null)), ['settings'])
  })
  it('送れた後、画面を替える前に読み直されたら、開いた所を出す(もう 1 個作らせない)', () => {
    const saved = { layers: [SETTINGS, PICK, SEND], depth: 3 }
    const { layers } = restoredHistory(saved, [], [], state({ ...newTempDraft(null), sentId: 'a' }))
    assert.deepEqual(layers, [SETTINGS, { kind: 'temp', key: 2, id: 'a' }])
  })
})

describe('ログインの続き', () => {
  const PATH = `/s/${'0'.repeat(64)}`
  const effect = `return () => {${cutApp('const resumeWaits = consentNotice !== null && !resumeAgreed\n  useEffect(() => {', '\n  }, [router, resumeWaits])')} }`
  /** 開いた後に、`waits` の順に描き直した時の移り先。 */
  const visit = (pending, share, waits) => {
    const went = []
    const resumeRef = { current: 'unread' }
    for (const resumeWaits of waits) {
      run(effect, {
        resumeRef, resumeWaits,
        hasPendingSharedListReturn: () => pending !== null,
        takeHomeResume: () => pending ?? share,
        startLeaving: () => went.push('leaving'),
        router: { replace: (path) => went.push(path) },
      })()
    }
    return went
  }
  it('同意の前に /s/ へ戻らない(同意の後に 1 回だけ移る)', () => {
    assert.deepEqual(visit(PATH, null, [true, true]), [])
    assert.deepEqual(visit(PATH, null, [true, false, false]), ['leaving', PATH])
  })
  it('共有の続きはすぐ移る(お知らせの要る人も)', () => {
    assert.deepEqual(visit(null, '/map', [true]), ['leaving', '/map'])
  })
  it('お知らせの要らない人は、今と同じくすぐ戻る。続きが無ければ動かない', () => {
    assert.deepEqual(visit(PATH, null, [false]), ['leaving', PATH])
    assert.deepEqual(visit(null, null, [true, false]), [])
  })
  it('待つのは、お知らせが在り、まだ同意していない間だけ', () => {
    const app = readFileSync(new URL('../../memo-app.tsx', import.meta.url), 'utf8')
    assert.match(app, /setResumeAgreed\(true\)/)
  })
})
