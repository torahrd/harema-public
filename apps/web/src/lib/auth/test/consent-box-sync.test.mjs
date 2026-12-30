// 同意のチェックの見た目と値を揃える 2 つの属性が、どの箱にも在ることの静的な確かめ(harema#487)。
// 片方でも欠けると、付いて見えるのにボタンが押せない。実際の振る舞いは build + start の画面の確かめで見る。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const files = [
  { path: '../../../app/login/login-form.tsx', values: ['termsAccepted', 'foreignTransferAccepted'] },
  { path: '../../../app/map/consent-notice-dialog.tsx', values: ['checked'] },
]

/** 注釈を除いたコードから、checkbox の input を取り出す(注釈の語で通らないように) */
function checkboxes(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  return (code.match(/<input\b[\s\S]*?\/>/g) ?? []).filter((input) => input.includes('type="checkbox"'))
}

describe('同意のチェックの見た目と値', () => {
  it('どの箱も、自分の値を ref で書き、autoComplete="off" を持つ', () => {
    for (const { path, values } of files) {
      const boxes = checkboxes(path)
      const found = boxes.map((input) => input.match(/\bchecked=\{(\w+)\}/)?.[1])
      assert.deepEqual(found, values, path)
      boxes.forEach((input, i) => {
        assert.match(input, new RegExp(`\\bref=\\{[\\s\\S]*?\\bbox\\.checked = ${values[i]}\\b`), `${path} ${values[i]}: ref`)
        assert.match(input, /\bautoComplete="off"/, `${path} ${values[i]}: autoComplete`)
      })
    }
  })
})
