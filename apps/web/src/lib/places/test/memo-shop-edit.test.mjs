// E: メモ型の画面の店の書き直しと読みの核(memo-shop/edit-core.ts)。偽の依存だけ。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runReadMemoShop, runUpdateMemoShop } from '../../memo-shop/edit-core.ts'

const ID = '11111111-1111-4111-8111-111111111111'
const URL_TEXT = 'https://example.com/a'
function makeDeps(over = {}) {
  const calls = { update: [], read: [], whyMissing: 0 }
  return {
    calls,
    open: () => ({
      update: async (args) => { calls.update.push(args); return over.update ?? { ok: true, found: true } },
      read: async (id) => { calls.read.push(id); return over.read ?? { ok: true, row: null } },
      whyMissing: async () => { calls.whyMissing += 1; return over.missing ?? 'not_found' },
    }),
  }
}
const update = async (fields, over) => {
  const made = makeDeps(over)
  return { calls: made.calls, ...(await runUpdateMemoShop({ savedPlaceId: ID, fields }, made.open)) }
}
const changeFor = async (fields) => (await update(fields)).calls.update[0].change

describe('E 書き直し', () => {
  it('渡した項目だけが update に載る(先に読まない)', async () => {
    const out = await update({ genre: ' 鮨 ' })
    assert.deepEqual(out.calls, { update: [{ savedPlaceId: ID, change: { genre: '鮨' } }], read: [], whyMissing: 0 })
    assert.deepEqual([out.result, out.titleJob], [{ ok: true }, null])
    assert.deepEqual(await changeFor({ shopName: '店', area: '', memo: 'メモ' }), { shop_name: '店', area: null, memo: 'メモ' })
  })
  it('出典だけ渡すと題が null', async () => {
    assert.deepEqual(await changeFor({ sourceText: '雑誌' }), { source_text: '雑誌', source_title: null })
  })
  it('題も渡せばその題・出典を渡さなければ題に触らない・題だけも書ける', async () => {
    assert.deepEqual(await changeFor({ sourceText: URL_TEXT, sourceTitle: '題' }), { source_text: URL_TEXT, source_title: '題' })
    assert.ok(!('source_title' in (await changeFor({ memo: 'x' }))))
    assert.deepEqual(await changeFor({ sourceTitle: '題' }), { source_title: '題' })
  })
  it('評価の後も「行きたい」へ戻せる(状態の条件が付かず、status_reverted が無い)', async () => {
    const out = await update({ status: 'want_to_go' })
    assert.deepEqual(out.calls.update, [{ savedPlaceId: ID, change: { status: 'want_to_go' } }])
    assert.deepEqual(out.result, { ok: true })
    for (const file of ['../../memo-shop/edit-deps.ts', '../../../../../mobile/src/memo/memo-shop-deps.ts']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8')
      assert.ok(!/eq\('status'/.test(src), file)
    }
    const types = readFileSync(new URL('../../../../../../packages/shared/validations/memo-shop.ts', import.meta.url), 'utf8')
    assert.ok(!types.includes('status_reverted'))
  })
  it('題を取る仕事は、出典が URL で題が無く、書けた時だけ', async () => {
    assert.deepEqual((await update({ sourceText: URL_TEXT })).titleJob, { savedPlaceId: ID, sourceText: URL_TEXT })
    assert.deepEqual((await update({ sourceText: URL_TEXT, sourceTitle: '' })).titleJob, { savedPlaceId: ID, sourceText: URL_TEXT })
    assert.equal((await update({ sourceText: URL_TEXT, sourceTitle: '題' })).titleJob, null)
    assert.equal((await update({ sourceText: '雑誌' })).titleJob, null)
    assert.equal((await update({ sourceText: URL_TEXT }, { update: { ok: true, found: false } })).titleJob, null)
  })
  it('0 行は whyMissing の答え(web は not_found、iPhone は確かめた結果)', async () => {
    for (const missing of ['not_found', 'unauthenticated', 'failed']) {
      const out = await update({ memo: 'x' }, { update: { ok: true, found: false }, missing })
      assert.deepEqual([out.result, out.calls.whyMissing], [{ ok: false, reason: missing }, 1])
    }
    assert.match(readFileSync(new URL('../../memo-shop/edit-deps.ts', import.meta.url), 'utf8'), /whyMissing: async \(\) => 'not_found'/)
  })
  it('誤りの読み替え', async () => {
    const error = (code, status = 400) => ({ update: { ok: false, code, status } })
    assert.equal((await update({ shopName: '' }, error('23514'))).result.reason, 'name_required')
    assert.equal((await update({ genre: '鮨' }, error('23514'))).result.reason, 'failed')
    assert.equal((await update({ shopName: '店' }, error('23514'))).result.reason, 'failed')
    assert.equal((await update({ shopName: '店' }, error('42501', 403))).result.reason, 'consent_required')
    assert.equal((await update({ memo: 'x' }, error('PGRST301', 401))).result.reason, 'unauthenticated')
    assert.equal((await update({ memo: 'x' }, error(null, 0))).result.reason, 'failed')
  })
  it('不正な入力は deps を開かない・利用者が無い(null)→ unauthenticated', async () => {
    let opened = 0
    const open = () => { opened += 1; return null }
    const bad = [null, { savedPlaceId: 'x', fields: { memo: 'a' } }, { savedPlaceId: ID, fields: {} }, { savedPlaceId: ID, fields: { status: 'x' } },
      { savedPlaceId: ID, fields: { shopName: 'あ'.repeat(101) } }]
    for (const input of bad) assert.deepEqual((await runUpdateMemoShop(input, open)).result, { ok: false, reason: 'invalid_input' })
    assert.equal(opened, 0)
    assert.deepEqual((await runUpdateMemoShop({ savedPlaceId: ID, fields: { memo: 'a' } }, open)).result, { ok: false, reason: 'unauthenticated' })
  })
})

describe('E 読み', () => {
  it('null は空の字で返す', async () => {
    const { open, calls } = makeDeps({ read: { ok: true, row: { status: 'visit_again', memo: null, source_text: '本', source_title: null } } })
    assert.deepEqual(await runReadMemoShop(ID, open), { ok: true, status: 'visit_again', memo: '', sourceText: '本', sourceTitle: '' })
    assert.deepEqual(calls.read, [ID])
  })
  it('行が無い・401・ほかの失敗・不正な id・利用者が無い', async () => {
    assert.equal((await runReadMemoShop(ID, makeDeps().open)).reason, 'not_found')
    assert.equal((await runReadMemoShop(ID, makeDeps({ missing: 'unauthenticated' }).open)).reason, 'unauthenticated')
    assert.equal((await runReadMemoShop(ID, makeDeps({ read: { ok: false, code: null, status: 401 } }).open)).reason, 'unauthenticated')
    assert.equal((await runReadMemoShop(ID, makeDeps({ read: { ok: false, code: null, status: 0 } }).open)).reason, 'failed')
    assert.equal((await runReadMemoShop('x', makeDeps().open)).reason, 'invalid_input')
    assert.equal((await runReadMemoShop(ID, () => null)).reason, 'unauthenticated')
  })
})
