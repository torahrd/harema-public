// W: メモ型の画面の保存・書き直し・結びつけの配線(ソースの照合)。harema#454
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(p, import.meta.url), 'utf8'))
const LIB = new URL('../../memo-shop/', import.meta.url)
const lib = Object.fromEntries(readdirSync(LIB).filter((f) => f.endsWith('.ts')).map((f) => [f, read(new URL(f, LIB))]))
const allLib = Object.values(lib).join('\n')
const actions = read('../../../app/memo/memo-shop-actions.ts')
const saveRoute = read('../../../app/api/mobile/v1/memo-shops/route.ts')
const linkRoute = read('../../../app/api/mobile/v1/memo-shops/google-place/route.ts')
const admin = read('../../supabase/admin.ts')

describe('W 口', () => {
  it('受け口 2 つ: export は POST と runtime(nodejs)だけ・handleMobileApi を通り、核だけを呼ぶ', () => {
    for (const [route, core] of [[saveRoute, 'runSaveMemoShop('], [linkRoute, 'runResolveMemoGooglePlaceId(']]) {
      const names = [...route.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((m) => m[1])
      assert.deepEqual(names.sort(), ['POST', 'runtime'])
      assert.match(route, /export const runtime = 'nodejs'/)
      assert.ok(route.includes('handleMobileApi(') && route.includes(core))
      assert.ok(!/cookies\(|next\/headers|supabase\/admin|\.from\(|\.rpc\(|fetch\(/.test(route))
    }
  })
  it('Server Action は 5 つ・利用者は getVerifiedUser だけ・核だけを呼ぶ', () => {
    assert.match(actions, /^'use server'/)
    assert.deepEqual([...actions.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]),
      ['saveMemoShop', 'updateMemoShop', 'readMemoShop', 'resolveMemoGooglePlaceId', 'deleteMemoShop'])
    assert.ok(actions.includes('getVerifiedUser()'))
    assert.ok(!/supabase\/admin|\.from\(|\.rpc\(|fetch\(/.test(actions))
  })
  it('after は 1 か所だけで、保存の 2 つの口と書き直しが同じ関数を通る', () => {
    assert.equal((`${allLib}\n${actions}\n${saveRoute}\n${linkRoute}`.match(/\bafter\(/g) ?? []).length, 1)
    assert.match(lib['save-deps.ts'], /if \(linkId === null && titleJob === null\) return\s*after\(/)
    assert.equal((actions.match(/scheduleMemoShopJobs\(/g) ?? []).length, 2)
    assert.equal((saveRoute.match(/scheduleMemoShopJobs\(/g) ?? []).length, 1)
  })
  it('保存した後の題の仕事は、改定に同意した人(門が open)の時だけ走る', () => {
    assert.match(lib['save-deps.ts'],
      /titleJob === null\s*\? null\s*: readShopFieldsGate\(supabase\)\.then\(\(gate\) =>\s*gate === 'open' \? runFillSourceTitle\(titleJob, [^\n]*\) : undefined,/)
    assert.equal((`${allLib}\n${actions}\n${saveRoute}\n${linkRoute}`.match(/runFillSourceTitle\(/g) ?? []).length, 2, '宣言と、門の中の 1 か所だけ')
  })
  it('結ぶ印: 保存の応答の後は after_save・画面からの口は screen(どちらもコードが渡す)', () => {
    assert.match(lib['save-deps.ts'], /runLinkMemoShop\(linkId, 'after_save',/)
    assert.match(lib['link-core.ts'], /runLinkMemoShop\(parsed\.data\.savedPlaceId, 'screen', deps\)/)
    assert.ok(!/after_save|screen/.test(actions + saveRoute + linkRoute))
  })
  it('save_memo_shop の引数は 13 個で、保存の値と 1 つずつ合う(余分な引数が無い)', () => {
    const body = lib['save-deps.ts'].match(/supabase\.rpc\('save_memo_shop', \{\n([\s\S]*?)\n\s*\}\)/)?.[1] ?? ''
    const lines = body.split('\n').map((line) => line.trim()).filter((line) => line !== '')
    assert.deepEqual(lines.sort(), [
      'p_id: row.id,',
      'p_place_id: row.placeId,',
      'p_shop_id: row.shopDataId === null ? null : Number(row.shopDataId),',
      'p_shop_name: row.shopName,',
      'p_genre: row.genre,',
      'p_area: row.area,',
      'p_shop_latitude: row.shopLatitude,',
      'p_shop_longitude: row.shopLongitude,',
      'p_status: row.status,',
      'p_memo: row.memo,',
      'p_source_text: row.sourceText,',
      'p_source_title: row.sourceTitle,',
      'p_list_ids: row.listIds,',
    ].sort())
  })
  it('revalidatePath が無い・記録を出さない', () => {
    assert.ok(!/revalidate|console\./.test(allLib + actions + saveRoute + linkRoute))
  })
})

describe('W 境界', () => {
  it('deps は server-only・module scope に client を置かない', () => {
    for (const [file, src] of Object.entries(lib)) {
      if (file.endsWith('-deps.ts') || file === 'read-open.ts') assert.match(src, /^import 'server-only'/, file)
      assert.ok(!/^(?:const|let)\s+\w+\s*=\s*(?:await\s+)?create\w*\(/m.test(src), file)
    }
  })
  it('admin から読むのは ensurePlaceId と upsertVerifiedPlace だけ', () => {
    const names = [...allLib.matchAll(/import \{([^}]*)\} from '@\/lib\/supabase\/admin'/g)].flatMap((m) => m[1].split(',').map((n) => n.trim()))
    assert.deepEqual(names.sort(), ['ensurePlaceId', 'upsertVerifiedPlace'])
  })
  it('ensurePlaceId は在る行を変えず、座標なし・古い cached_at で足す', () => {
    const body = admin.slice(admin.indexOf('export async function ensurePlaceId'), admin.indexOf('export async function claimPlaceRefreshBatch'))
    assert.match(body, /latitude: null, longitude: null, cached_at: '1970-01-01T00:00:00Z'/)
    assert.match(body, /onConflict: 'google_place_id', ignoreDuplicates: true/)
    assert.ok(!/\.update\(/.test(body))
  })
  it('題は runFetchSourceTitle だけで取り、memo-shop の下で外へ直に出ない', () => {
    assert.match(lib['title-deps.ts'], /fetchTitle: \(url\) => runFetchSourceTitle\(url, createFetchSourceTitleDeps\(supabase, userId\)\)/)
    assert.ok(!/\bfetch\(/.test(allLib))
  })
  it('get_shop の型を合わせるのは 1 か所だけ・any が無い', () => {
    assert.equal((allLib.match(/as unknown as/g) ?? []).length, 1)
    assert.ok(!/\bany\b/.test(allLib))
  })
  it('核の値の import は shared と、同じ核の中だけ', () => {
    for (const file of ['save-core.ts', 'edit-core.ts', 'link-core.ts', 'title-core.ts']) {
      const imports = [...lib[file].matchAll(/(?:^|\n)import\s(?!type)[\s\S]*?\sfrom\s+'([^']+)'/g)].map((m) => m[1])
      for (const from of imports) assert.ok(['@harema/shared/validations', './title-core'].includes(from), `${file}: ${from}`)
    }
  })
})
