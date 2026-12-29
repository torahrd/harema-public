// T: 応答の後に出典の題を取る核(memo-shop/title-core.ts)と、書く条件(title-deps.ts)。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runFillSourceTitle } from '../../memo-shop/title-core.ts'

const ID = '11111111-1111-4111-8111-111111111111'
async function run(sourceText, fetched, write) {
  const calls = { fetch: [], write: [] }
  await runFillSourceTitle({ savedPlaceId: ID, sourceText }, {
    fetchTitle: async (url) => { calls.fetch.push(url); return typeof fetched === 'function' ? fetched() : fetched },
    writeTitle: async (args) => { calls.write.push(args); write?.() },
  })
  return calls
}

describe('T 題を取って書く', () => {
  it('取れた時だけ、前後の空白を除いて書く', async () => {
    assert.deepEqual(await run('https://example.com/a', { ok: true, title: ' 題 ' }), {
      fetch: ['https://example.com/a'], write: [{ savedPlaceId: ID, sourceText: 'https://example.com/a', title: '題' }],
    })
  })
  it('URL でない・認証情報つき・http(s) でない → 取りに行かない', async () => {
    for (const text of ['雑誌', 'https://user:pass@example.com/', 'javascript:alert(1)', 'ftp://example.com/']) {
      assert.deepEqual(await run(text, { ok: true, title: '題' }), { fetch: [], write: [] })
    }
  })
  it('失敗・長すぎる題・空の題・例外 → 書かず、投げない', async () => {
    const bad = [{ ok: false, reason: 'unavailable' }, { ok: true, title: 'あ'.repeat(201) }, { ok: true, title: '  ' }, () => { throw new Error('x') }]
    for (const fetched of bad) assert.deepEqual((await run('https://example.com/', fetched)).write, [])
  })
  it('書く時の例外も投げない', async () => {
    await run('https://example.com/', { ok: true, title: '題' }, () => { throw new Error('x') })
  })
  it('書く条件に、本人・id・同じ出典・題が null が付く', () => {
    const src = readFileSync(new URL('../../memo-shop/title-deps.ts', import.meta.url), 'utf8')
    assert.match(
      src,
      /\.update\(\{ source_title: title \}\)\s*\.eq\('user_id', userId\)\s*\.eq\('id', savedPlaceId\)\s*\.eq\('source_text', sourceText\)\s*\.is\('source_title', null\)/,
    )
  })
})
