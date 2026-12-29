// 書く所の配線(字を読む)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'

const folder = new URL('../', import.meta.url)
const names = readdirSync(folder).filter((name) => /\.tsx?$/.test(name))
const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
const sources = new Map(names.map((name) => [name, stripComments(readFileSync(new URL(name, folder), 'utf8'))]))
const all = [...sources.values()].join('\n')

describe('T-8 書く所の配線', () => {
  it('ログインへ移る所は 1 つで、`leaveToLogin()` を通る', () => {
    assert.equal(all.split('leaveToLogin()').length - 1, 1)
    assert.doesNotMatch(all, /markSessionNotice|['"`]\/login['"`]/)
  })
  it('今いる所・地図の範囲・出典のタイトルの取得・履歴の写しを使わない', () => {
    for (const word of ['navigator.geolocation', 'getBounds', 'fetchSourceTitle', '...history.state', '...window.history.state']) {
      assert.ok(!all.includes(word), word)
    }
  })
  it('店データへは、上限で切った字を送る(変換の途中は、欄の字が上限を越える)', () => {
    assert.match(sources.get('use-shop-candidates.ts'), /searchShops\(limitName\(text\), /)
  })
  it('Google の候補の寄せは決まった所', () => {
    const source = sources.get('use-shop-candidates.ts')
    const bias = source.match(/getLocationBias: (\w+)/)?.[1]
    assert.ok(source.includes(`const ${bias} = () => DEFAULT_MAP_CENTER`))
  })
})

describe('T-9 仮の物と直書き', () => {
  it('仮の口が残っていない', () => {
    assert.deepEqual(names.filter((name) => name.includes('pending')), [])
    assert.deepEqual([...sources].filter(([, source]) => source.includes('pending')).map(([name]) => name), [])
  })
  it('日本語は辞書から出す', () => {
    for (const [name, source] of sources) assert.doesNotMatch(source, /[\u3040-\u30ff\u3400-\u9fff「」]/, name)
  })
})
