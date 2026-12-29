// T4: 店の画面の配線(ソースの照合)。Google から取る所と、使わない受け口。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const folder = new URL('../', import.meta.url)
const sources = readdirSync(folder)
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => ({ name, source: stripComments(readFileSync(new URL(name, folder), 'utf8')) }))

describe('memo/shop の配線', () => {
  it('Google の詳細を取るのは shop-hours.tsx の 1 か所で、3 項目だけ', () => {
    const calls = sources.flatMap(({ name, source }) =>
      [...source.matchAll(/getPlaceDetails\(([^)]*)\)/g)].map((match) => ({ name, args: match[1] })),
    )
    assert.deepEqual(calls.map((call) => call.name), ['shop-hours.tsx'])
    const fields = calls[0].args.match(/\[([^\]]*)\]/)?.[1] ?? ''
    assert.deepEqual([...fields.matchAll(/'([^']+)'/g)].map((match) => match[1]), [
      'regularOpeningHours',
      'nationalPhoneNumber',
      'websiteURI',
    ])
    assert.equal(fields.replace(/'[^']+'/g, '').replace(/[\s,]/g, ''), '', '項目は直書きだけ')
    for (const { name, source } of sources) assert.ok(!/fetchFields|fetchPlaceFields/.test(source), name)
  })
  it('保存の受け口・今の保存・タイトルの取得を import しない', () => {
    for (const { name, source } of sources) {
      const imported = [...source.matchAll(/import\s[^;]*?from\s+'[^']+'/g)].map((match) => match[0]).join('\n')
      for (const banned of ['saveMemoShop', 'savePlace', 'fetchSourceTitle']) {
        assert.ok(!new RegExp(`\\b${banned}\\b`).test(imported), `${name}: ${banned}`)
      }
    }
  })
})
