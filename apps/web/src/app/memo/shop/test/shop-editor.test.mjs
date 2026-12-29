// T1: 店の画面の書き直しの列と控え(packages/shared/memo-shop の本物)が、画面の使い方で決まりどおりに動くか。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createMemoShopEditor, createMemoShopKeep } from '../../../../../../../packages/shared/memo-shop/index.ts'

const ROW = { shopName: '見本の店', genre: '蕎麦', area: '恵比寿', status: 'visit_again' }
const OK = { ok: true }
const no = (reason) => ({ ok: false, reason })
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** 返事を手で返す受け口。`calls` = 送った物、`reply(結果)` = いちばん古い 1 本に返す。 */
function gate() {
  const calls = []
  const waiting = []
  return {
    calls,
    most: 0,
    save(patch, context) {
      calls.push({ patch, split: context.split })
      return new Promise((resolve) => {
        waiting.push(resolve)
        this.most = Math.max(this.most, waiting.length)
      })
    },
    async reply(result = OK) {
      assert.ok(waiting.length > 0, '待っている 1 本が無い')
      waiting.shift()(result)
      await tick()
    },
    open: () => waiting.length,
  }
}

function setup({ row = ROW, memo = 'メモ', load = true } = {}) {
  const server = gate()
  const failures = []
  const saved = []
  let expired = 0
  const create = () =>
    createMemoShopEditor({
      row,
      save: (patch, context) => server.save(patch, context),
      onSaved: (patch) => saved.push(patch),
      onFailed: (failure) => failures.push(failure),
      onUnauthenticated: () => {
        expired += 1
      },
    })
  const editor = create()
  if (load) editor.load({ memo, sourceText: '', status: row.status })
  return { server, failures, saved, create, editor, expired: () => expired }
}
const patches = (server) => server.calls.map((call) => call.patch)

describe('状態', () => {
  it('押した時に 1 本。送っている間に続けて押すと、最後の物が次の 1 本', async () => {
    const { server, editor } = setup()
    editor.pickStatus('exclude')
    assert.deepEqual(patches(server), [{ status: 'exclude' }])
    editor.pickStatus('visit_again')
    editor.pickStatus('want_to_go')
    assert.equal(server.calls.length, 1)
    assert.equal(editor.snapshot().status, 'want_to_go')
    await server.reply()
    assert.deepEqual(patches(server), [{ status: 'exclude' }, { status: 'want_to_go' }])
    await server.reply()
    assert.equal(server.open(), 0)
    assert.equal(server.most, 1)
  })
  it('評価した後の「行きたい」も送る', () => {
    const { server, editor } = setup()
    editor.pickStatus('want_to_go')
    assert.deepEqual(patches(server), [{ status: 'want_to_go' }])
  })
  it('落ちたら保存済みの状態へ戻り、1 回だけ知らせる', async () => {
    const { server, editor, failures } = setup()
    editor.pickStatus('exclude')
    await server.reply(no('failed'))
    assert.equal(editor.snapshot().status, 'visit_again')
    assert.equal(failures.length, 1)
  })
})

describe('控え', () => {
  it('落ちた後の take に書いた字が在り、次の leave で送る', async () => {
    const { server, editor, create, failures } = setup()
    const keep = createMemoShopKeep()
    keep.take('a', () => editor)
    editor.setText('memo', '書いた字')
    keep.leave('a')
    assert.deepEqual(patches(server), [{ memo: '書いた字' }])
    await server.reply(no('failed'))
    assert.equal(failures.length, 1)
    const again = keep.take('a', create)
    assert.equal(again, editor)
    assert.equal(again.snapshot().text.memo, '書いた字')
    keep.leave('a')
    assert.deepEqual(patches(server), [{ memo: '書いた字' }, { memo: '書いた字' }])
  })
  it('leave → すぐ take → 保存が通った後も、控えに在る', async () => {
    const { server, editor, create } = setup()
    const keep = createMemoShopKeep()
    keep.take('a', () => editor)
    editor.setText('memo', '書いた字')
    keep.leave('a')
    keep.take('a', create)
    await server.reply()
    assert.equal(keep.take('a', create), editor)
  })
  it('take 2 回 → leave 1 回 → 通る → 次の take は作り直す', async () => {
    const { server, editor, create } = setup()
    const keep = createMemoShopKeep()
    keep.take('a', () => editor)
    keep.take('a', () => editor)
    editor.setText('memo', '書いた字')
    keep.leave('a')
    await server.reply()
    assert.notEqual(keep.take('a', create), editor)
  })
})

describe('row と読み', () => {
  it('保存した直後の古い row で sync しても、新しい字のまま', async () => {
    const { server, editor } = setup()
    editor.commit({ genre: '鮨' })
    await server.reply()
    editor.sync({ ...ROW })
    assert.equal(editor.snapshot().text.genre, '鮨')
  })
  it('A→B→C と保存した後に、row B・row C の順で来ても、ずっと C', async () => {
    const { server, editor } = setup()
    editor.commit({ genre: 'B' })
    await server.reply()
    editor.commit({ genre: 'C' })
    await server.reply()
    for (const genre of ['B', 'C']) {
      editor.sync({ ...ROW, genre })
      assert.equal(editor.snapshot().text.genre, 'C')
    }
    editor.sync({ ...ROW, genre: 'D' })
    assert.equal(editor.snapshot().text.genre, 'D')
  })
  it('2 回目の load で、書いた字が変わらない', () => {
    const { editor } = setup()
    editor.setText('memo', '書いた字')
    editor.load({ memo: '別の字', sourceText: '別', status: 'exclude' })
    assert.equal(editor.snapshot().text.memo, '書いた字')
    assert.equal(editor.snapshot().text.sourceText, '')
  })
})

describe('落ちた 1 本を分ける', () => {
  for (const reason of ['consent_required', 'invalid_input']) {
    it(`店名が ${reason} で落ちても、メモは保存する。分けた分は split が真`, async () => {
      const { server, editor, failures, saved } = setup()
      editor.setText('shopName', '新しい名前')
      editor.setText('memo', '書いた字')
      void editor.flush()
      assert.deepEqual(server.calls, [{ patch: { shopName: '新しい名前', memo: '書いた字' }, split: false }])
      await server.reply(no(reason))
      while (server.open() > 0) {
        const { patch } = server.calls.at(-1)
        await server.reply(patch.shopName === undefined ? OK : no(reason))
      }
      assert.deepEqual(server.calls.slice(1).map((call) => call.split), [true, true])
      assert.deepEqual(saved, [{ memo: '書いた字' }])
      assert.equal(failures.length, 1)
      assert.equal(editor.snapshot().text.shopName, '新しい名前')
      assert.deepEqual(editor.changes(), { shopName: '新しい名前' })
    })
  }
})

describe('削除とログイン切れ', () => {
  it('pause の間の失敗は、resume で出る', async () => {
    const { server, editor, failures } = setup()
    editor.commit({ genre: '鮨' })
    editor.pause()
    await server.reply(no('failed'))
    assert.equal(failures.length, 0)
    editor.resume()
    await tick()
    assert.equal(failures.length, 1)
  })
  it('drop の後は、失敗を出さず、溜めた分も送らない', async () => {
    const { server, editor, failures } = setup()
    const keep = createMemoShopKeep()
    keep.take('a', () => editor)
    editor.commit({ genre: '鮨' })
    editor.setText('memo', '書いた字')
    keep.drop('a')
    keep.leave('a')
    await server.reply(no('failed'))
    assert.equal(failures.length, 0)
    assert.equal(server.calls.length, 1)
  })
  it('ログイン切れは、失敗と別の口で 1 回だけ知らせる', async () => {
    const { server, editor, failures, expired } = setup()
    editor.setText('shopName', '新しい名前')
    editor.setText('memo', '書いた字')
    void editor.flush()
    await server.reply(no('unauthenticated'))
    assert.equal(expired(), 1)
    assert.equal(failures.length, 0)
    assert.equal(server.calls.length, 1)
  })
})

describe('flush', () => {
  it('送る物が無ければ 0 本。その後の保存は届く', async () => {
    const { server, editor } = setup()
    await editor.flush()
    assert.equal(server.calls.length, 0)
    editor.commit({ memo: '書いた字' })
    assert.deepEqual(patches(server), [{ memo: '書いた字' }])
    await server.reply()
    await editor.flush()
    assert.equal(server.calls.length, 1)
  })
})
