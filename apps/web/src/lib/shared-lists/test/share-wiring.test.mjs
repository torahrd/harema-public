// W-3: 共有のリストの見る画面・一括保存・作る道は、Google を呼ばない(import の行だけを見る)。
// W-10: Cookie と端末の保存を使わない(`harema_voter` が無い・`cookies` を import しない・`localStorage`・`indexedDB` を使わない・`sessionStorage` は
// `pending-return.ts` の 1 か所だけ)・ブラウザから DB へ行かない(`'use client'` のファイルが `@supabase/*` を import しない)・`/s/` が GA の許可の一覧に無い。
// あわせて、セキュリティヘッダーのスレッドとの取り決め(/s/ を proxy の matcher から外さない・GA の許可の一覧に入れない)を見る。
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const SRC = fileURLToPath(new URL('../../../', import.meta.url))
const DIRS = ['app/(app)/s', 'app/shared-list', 'lib/shared-lists']
const FORBIDDEN = ['details-cache', '@vis.gl/react-google-maps', 'fetchPlaceLocation', 'upsertVerifiedPlace', 'lib/places', 'admin']
// 禁止の例外(from の file が spec をそのまま import してよい組)。ここに足す物は、Places を呼ぶ道の追加なので、計画の書込集合と照らして足す
const ALLOWED_PLACES_IMPORTS = [['app/shared-list/actions.ts', '@/lib/places/resolve-place']]

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'test') continue
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

function importSpecifiers(source) {
  const found = []
  for (const m of source.matchAll(/(?:^|\n)\s*import\s+(?:type\s+)?(?:([^'"]*?)\sfrom\s+)?['"]([^'"]+)['"]/g)) {
    found.push(m[2])
    if (m[1]) found.push(...m[1].replace(/[{}]/g, ' ').split(/[\s,]+/).filter(Boolean))
  }
  for (const m of source.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(m[1])
  return found
}

describe('W-3 Google を呼ばない', () => {
  it('lib/shared-lists と app/shared-list に対象のファイルがある', () => {
    assert.ok(walk(join(SRC, 'lib/shared-lists')).length > 0)
    assert.ok(walk(join(SRC, 'app/shared-list')).length > 0)
  })
  it('新しい核(作った人・投票)と依存・Server Action も対象に入っている。印の部品(voter-cookie.ts)は無い', () => {
    const files = walk(join(SRC, 'lib/shared-lists')).map((f) => f.slice(SRC.length))
    for (const name of ['owner-core.ts', 'vote-core.ts', 'share-deps.ts', 'share-core.ts', 'view-read.ts']) {
      assert.ok(files.includes(`lib/shared-lists/${name}`), name)
    }
    assert.ok(!files.includes('lib/shared-lists/voter-cookie.ts'))
    assert.ok(walk(join(SRC, 'app/shared-list')).some((f) => f.endsWith('actions.ts')))
  })

  for (const dir of DIRS) {
    const abs = join(SRC, dir)
    if (!existsSync(abs)) continue // 画面(app/(app)/s)は工程 8 で足す。無い間は見る物が無い
    for (const file of walk(abs)) {
      it(file.slice(SRC.length), () => {
        const specs = importSpecifiers(readFileSync(file, 'utf8'))
        const rel = file.slice(SRC.length)
        for (const spec of specs) {
          // 保存していない店の実在の確かめ(単位 temp-list-unsaved)だけは、Server Action の file から resolve-place.ts を通って Google を呼ぶ。
          // 門と同意の確かめを Places の前に行う 1 つの関数で、ほかの Google の入口(details・admin・details-cache)は今も禁止
          if (ALLOWED_PLACES_IMPORTS.some(([from, imp]) => rel === from && spec === imp)) continue
          for (const bad of FORBIDDEN) assert.ok(!spec.includes(bad), `${file} が ${spec} を import している`)
        }
      })
    }
  }

  it('T-4 受け取った人の画面から辿れるファイルに、地図の SDK・店の API・作る側の画面が 1 つも無い', () => {
    const at = (from, spec) => {
      const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(from, '..', spec) : null
      return base === null ? null : (['.ts', '.tsx', '/index.ts', ''].map((tail) => base + tail).find((path) => /\.tsx?$/.test(path) && existsSync(path)) ?? null)
    }
    const seen = new Set()
    const queue = [join(SRC, 'app/(app)/s/[token]/page.tsx')]
    while (queue.length > 0) {
      const file = queue.pop()
      if (seen.has(file)) continue
      seen.add(file)
      const source = readFileSync(file, 'utf8')
      // Server Action の先は、ブラウザに入らない(中身は上の検査が見る)。
      if (/^\s*['"]use server['"]/.test(source)) continue
      const specs = importSpecifiers(source)
      for (const spec of specs) {
        assert.ok(!/@vis\.gl|googlemaps|details-cache|lib\/places|shop-names/.test(spec), `${file.slice(SRC.length)} が ${spec} を import している`)
        const next = at(file, spec)
        if (next !== null) queue.push(next)
      }
      assert.doesNotMatch(code(source), /importLibrary|maps\.googleapis\.com|places\.googleapis\.com/, file.slice(SRC.length))
    }
    const names = [...seen].map((file) => file.slice(SRC.length))
    for (const name of ['app/shared-list/view-screen.tsx', 'app/shared-list/guest-shop.tsx', 'app/memo/temp/temp-ui.tsx', 'lib/shared-lists/view-read.ts']) {
      assert.ok(names.includes(name), name)
    }
    assert.deepEqual(names.filter((name) => /memo-app|use-temp-draft|create-draft|home-resume/.test(name)), [])
  })

  it('見る画面の読みは cookie を読まない anon の client だけ(createAnonSupabase は cookies を呼ばない)', () => {
    const src = readFileSync(join(SRC, 'lib/auth/session.ts'), 'utf8')
    const start = src.indexOf('export function createAnonSupabase')
    assert.ok(start >= 0)
    const fn = src.slice(start, src.indexOf('\n}\n', start))
    assert.ok(fn.includes('newSupabaseClient(null)'))
    assert.ok(!fn.includes('cookies('))
  })
})

describe('セキュリティヘッダーのスレッドとの取り決め', () => {
  it('/s/ は proxy の matcher から外さない(nonce の CSP が付かなくなる)', () => {
    const src = readFileSync(join(SRC, 'proxy.ts'), 'utf8')
    const m = src.match(/matcher:\s*\[([\s\S]*?)\]/)
    assert.ok(m)
    const pattern = m[1].match(/'(\/\(\(\?!.*)'/)?.[1]
    assert.ok(pattern, 'matcher の式が読める')
    const alternatives = pattern.slice(pattern.indexOf('(?!') + 3, pattern.indexOf(').*)')).split('|')
    for (const alt of alternatives) assert.ok(!/^s(\/|$)/.test(alt), `matcher が /s/ を外している: ${alt}`)
  })

  it('GA の許可の一覧(PUBLIC_ANALYTICS_PATHS)に /s/ を入れない(リンクの値が Google に渡る)', () => {
    const src = readFileSync(join(SRC, 'lib/site.ts'), 'utf8')
    const list = src.match(/PUBLIC_ANALYTICS_PATHS\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? ''
    assert.ok(list.length > 0)
    assert.ok(!list.includes("'/s") && !list.includes('/s/'), '一覧に /s が入っている')
  })
})

/** コメント(`/* … *\/` と行頭の `//`)を除いた本文。文字の検査がコメントの説明に当たらないように。 */
function code(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

function allFiles(dirs) {
  const out = []
  for (const dir of dirs) {
    const abs = join(SRC, dir)
    if (existsSync(abs)) out.push(...walk(abs))
  }
  return out
}

describe('W-10 Cookie と端末の保存を使わない・ブラウザから DB へ行かない', () => {
  const files = allFiles(DIRS)

  it('対象のファイルがある(app/(app)/s は画面の工程で足す。無い間は見る物が無い)', () => {
    assert.ok(files.length > 0)
  })

  it('apps/web/src(test の外)に harema_voter が無い・voter-cookie.ts が無い', () => {
    for (const file of walk(SRC)) {
      assert.ok(!readFileSync(file, 'utf8').includes('harema_voter'), `${file.slice(SRC.length)} に harema_voter`)
    }
    assert.ok(!existsSync(join(SRC, 'lib/shared-lists/voter-cookie.ts')))
  })

  it('app/(app)/s・app/shared-list・lib/shared-lists が cookies を import せず、cookies()・Set-Cookie を使わない', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      assert.ok(!importSpecifiers(source).includes('cookies'), `${file.slice(SRC.length)} が cookies を import している`)
      assert.doesNotMatch(code(source), /\bcookies\s*\(|Set-Cookie|document\.cookie/i, file.slice(SRC.length))
    }
  })

  it('localStorage・indexedDB を使わない。sessionStorage は pending-return.ts(まとめて保存でログイン・同意する時の戻り先)・create-draft.ts(作る途中の下書き)の 2 か所だけ', () => {
    const usingSession = []
    for (const file of files) {
      const body = code(readFileSync(file, 'utf8'))
      assert.doesNotMatch(body, /localStorage|indexedDB/i, file.slice(SRC.length))
      if (/sessionStorage/.test(body)) usingSession.push(file.slice(SRC.length))
    }
    assert.deepEqual(usingSession, ['lib/shared-lists/create-draft.ts', 'lib/shared-lists/pending-return.ts'])
  })

  it("'use client' のファイルが @supabase/* を import しない(ブラウザから DB へ直に行かない)", () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      if (!/^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*\s*['"]use client['"]/.test(source)) continue
      for (const spec of importSpecifiers(source)) {
        assert.ok(!spec.startsWith('@supabase/'), `${file.slice(SRC.length)} が ${spec} を import している`)
      }
    }
  })

  it('投票の道(vote-core.ts・share-deps.ts の投票の部分)は getVerifiedUser・cookie を呼ばない', () => {
    const core = code(readFileSync(join(SRC, 'lib/shared-lists/vote-core.ts'), 'utf8'))
    assert.doesNotMatch(core, /getVerifiedUser|cookies|createUserSupabase/)
    const actions = code(readFileSync(join(SRC, 'app/shared-list/actions.ts'), 'utf8'))
    const start = actions.indexOf('function voteEnv')
    const body = actions.slice(start, actions.indexOf('\n}\n', start))
    assert.ok(start > 0 && body.includes('createAnonSupabase()'))
    assert.doesNotMatch(body, /getVerifiedUser|cookies|createUserSupabase/)
  })

  it('GA の許可の一覧(site-analytics.tsx が読む PUBLIC_ANALYTICS_PATHS)に /s/ が無く、site-analytics.tsx に /s の直の文字も無い', () => {
    const analytics = readFileSync(join(SRC, 'app/_public/site-analytics.tsx'), 'utf8')
    assert.ok(importSpecifiers(analytics).includes('PUBLIC_ANALYTICS_PATHS'))
    assert.doesNotMatch(code(analytics), /['"`]\/s[\/'"`]/)
    const list = readFileSync(join(SRC, 'lib/site.ts'), 'utf8').match(/PUBLIC_ANALYTICS_PATHS\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? ''
    assert.ok(list.length > 0)
    assert.ok(!/'\/s(\/|')/.test(list), '一覧に /s が入っている')
  })
})
