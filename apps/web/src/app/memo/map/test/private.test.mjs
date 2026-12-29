// 地図の部品が、現在地を外へ出す口を持たないか(harema#454・仕様 §7)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'

const folder = new URL('../', import.meta.url)
const files = readdirSync(folder).filter((name) => /\.tsx?$/.test(name))
const FORBIDDEN = [
  /\bconsole\./,
  /\bfetch\(/,
  /\bsendBeacon\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bdocument\.cookie\b/,
  /\bhistory\./,
  /['"]use server['"]/,
  // サーバの処理の import
  /from\s+['"][^'"]*(?:actions?|server)(?:\/[^'"]*)?['"]/,
]

describe('現在地', () => {
  it('地図の部品のソースに、保存・送信・ログ・URL の口が無い', () => {
    assert.ok(files.includes('use-map-location.ts') && files.includes('memo-map.tsx'))
    for (const name of files) {
      const source = readFileSync(new URL(name, folder), 'utf8')
      for (const pattern of FORBIDDEN) assert.doesNotMatch(source, pattern, name)
    }
  })
})
