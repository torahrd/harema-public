// 取り込みの配線(W-2・W-3・W-6・W-7・S-1〜S-3・S-7・S-8。ソースの照合)。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'

/** コメントを除く(コメントに書いた語で照合が動かないように)。 */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
const read = (p) => stripComments(readFileSync(new URL(p, import.meta.url), 'utf8'))
const core = read('../import-core.ts')
const deps = read('../import-deps.ts')
const details = read('../import-details.ts')
const actions = read('../../../app/import/import-actions.ts')
const sharedDetails = read('../details.ts')
const limits = read('../../../../../../packages/shared/constants/limits.ts')
const migration = readFileSync(
  new URL('../../../../../../packages/supabase/supabase/migrations/20261225000001_place_import.sql', import.meta.url),
  'utf8',
).replace(/--[^\n]*/g, '')
const vercel = readFileSync(new URL('../../../../vercel.json', import.meta.url), 'utf8')
const APP = new URL('../../../app/', import.meta.url)
/** 画面のファイル(名前 → 中身)と、その全部。 */
const ui = Object.fromEntries(
  readdirSync(new URL('import/', APP)).filter((f) => f.endsWith('.tsx')).map((f) => [f, read(new URL(`import/${f}`, APP))]),
)
const allUi = Object.values(ui).join('\n')
const screen = ui['import-screen.tsx']
const page = read(new URL('(app)/import/page.tsx', APP))
const count = (src, text) => src.split(text).length - 1
/** migration の中の、public の関数 1 つの本体。 */
const sqlOf = (name) => {
  const start = migration.indexOf(`create function public.${name}(`)
  assert.ok(start >= 0, name)
  return migration.slice(start, migration.indexOf('\n$$;', start))
}

describe('W-2 Google を呼ぶ前に、必ず件数を取る', () => {
  it('核: 一時リストの門 → claim → 取れた数で切る → checkPlace → 書込の順。fetchDetails を呼ぶのは checkPlace の中の 1 か所だけ', () => {
    const run = core.slice(core.indexOf('export async function runImportPlaces('))
    const claim = run.indexOf('await deps.claim(')
    const cut = run.indexOf('unsaved.slice(0, claim.granted)')
    const check = run.indexOf('checkPlace(')
    const gate = run.indexOf('await deps.readSharedGate()')
    const write = run.indexOf('await saveOnceMore(')
    assert.ok(gate >= 0 && gate < claim && claim < cut && cut < check && check < write)
    assert.equal((core.match(/\.fetchDetails\(/g) ?? []).length, 1)
    assert.ok(!run.includes('.fetchDetails('))
  })
  it('依存: claim は claim_place_import・取り込みの確かめは fetchImportDetails', () => {
    assert.match(deps, /\.rpc\('claim_place_import', \{ p_count: count \}\)/)
    assert.match(deps, /fetchDetails: fetchImportDetails/)
    assert.match(deps, /readSharedGate: \(\) => readGate\(supabase\)/)
  })
  it('Server Action は核だけを通る(Google・DB を直に呼ばない)', () => {
    assert.deepEqual([...actions.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]), ['importPlaces'])
    assert.match(actions, /runImportPlaces\(input, \{\s*getUser: getVerifiedUser,\s*openDeps: async \(\) => createImportDeps\(await createUserSupabase\(\)\),\s*\}\)/)
    assert.ok(!/fetchImportDetails|\.rpc\(|\.from\(|fetch\(/.test(actions))
  })
})

describe('W-2 書く道は save_imported_places だけ', () => {
  it('依存: 表に直に書かない(saved_places・lists・shared_lists)。直に読むのは saved_places だけ', () => {
    assert.ok(!/\.(?:upsert|insert|update|delete)\(/.test(deps))
    assert.deepEqual([...deps.matchAll(/\.from\('([^']+)'\)/g)].map((m) => m[1]), ['saved_places'])
    assert.deepEqual([...deps.matchAll(/\.rpc\('([^']+)'/g)].map((m) => m[1]), ['claim_place_import', 'save_imported_places'])
  })
  it('DB の関数: 既に在る行を変えない(on conflict do nothing だけ)', () => {
    const fn = sqlOf('save_imported_places')
    assert.equal((fn.match(/on conflict/g) ?? []).length, 2)
    assert.equal((fn.match(/on conflict \([^)]+\) do nothing/g) ?? []).length, 2)
    assert.ok(!/\bupdate\b|\bdelete\b/.test(fn))
  })
})

describe('W-2 ほかの道を読み込まない', () => {
  for (const [name, src] of Object.entries({ core, deps, details, actions })) {
    it(`${name}: fetchPlaceLocation と候補の検索を使わない`, () => {
      assert.ok(!/fetchPlaceLocation|[Aa]utocomplete|searchText|searchNearby/.test(src))
    })
  }
  it('details.ts の mask は id,location のまま', () => {
    assert.match(sharedDetails, /const PLACE_DETAILS_FIELD_MASK = 'id,location'\n/)
  })
})

describe('W-2 置き方', () => {
  it('deps と details は server-only・核の値の import は shared だけ', () => {
    assert.match(deps, /^import 'server-only'/)
    assert.match(details, /^import 'server-only'/)
    const imports = [...core.matchAll(/(?:^|\n)import\s(?!type)[\s\S]*?\sfrom\s+'([^']+)'/g)].map((m) => m[1])
    assert.deepEqual(imports, ['@harema/shared/constants', '@harema/shared/validations'])
  })
  it('secret key の client は upsertVerifiedPlace だけを使う・module scope に client を置かない', () => {
    assert.deepEqual([...deps.matchAll(/import \{([^}]+)\} from '@\/lib\/supabase\/admin'/g)].map((m) => m[1].trim()), ['upsertVerifiedPlace'])
    assert.ok(!core.includes('@/lib/supabase/admin') && !actions.includes('@/lib/supabase/admin'))
    assert.ok(!/^const\s+\w+\s*=\s*(?:await\s+)?create\w+\(/m.test(deps + actions))
  })
  it('取り直し: /import は already 以外が在る時。ほかは、保存した店が在るか、追加先の結果が在る時(一時リストならその詳細も)', () => {
    assert.match(actions, /if \(result\.outcomes\.some\(\(outcome\) => outcome !== 'already'\)\) revalidatePath\('\/import'\)/)
    const start = actions.indexOf("if (result.outcomes.includes('saved') || result.target !== null) {")
    assert.ok(start >= 0)
    const branch = actions.slice(start)
    assert.deepEqual([...branch.matchAll(/revalidatePath\('([^']+)'\)/g)].map((m) => m[1]), ['/memo', '/map', '/saved', '/lists'])
    assert.match(
      branch,
      /if \(result\.target\?\.state === 'ok' && result\.target\.kind === 'shared'\) revalidatePath\('\/lists\/shared\/\[id\]', 'page'\)/,
    )
    assert.equal((actions.match(/revalidatePath\('/g) ?? []).length, 6)
  })
})

describe('W-6 1 回の数の 15 が、4 か所で同じ', () => {
  it('PLACE_IMPORT_BATCH_MAX・2 つの関数の c_user_day・save_imported_places の店の数', () => {
    const one = (src, pattern) => {
      const found = [...src.matchAll(pattern)].map((m) => Number(m[1]))
      assert.equal(found.length, 1, String(pattern))
      return found[0]
    }
    const batch = one(limits, /PLACE_IMPORT_BATCH_MAX = (\d+)/g)
    assert.deepEqual(
      [
        one(sqlOf('place_import_state'), /c_user_day constant integer := (\d+)/g),
        one(sqlOf('claim_place_import'), /c_user_day constant integer := (\d+)/g),
        one(sqlOf('save_imported_places'), /jsonb_array_length\(p_places\) not between 1 and (\d+)/g),
      ],
      [batch, batch, batch],
    )
    assert.match(sqlOf('claim_place_import'), /p_count > c_user_day then/)
  })
})

describe('W-7 画面を閉じても、終わりまで進む', () => {
  it('action は、runImportPlaces の同じ Promise を after に渡し、待って返す。呼ぶのは 1 か所だけ', () => {
    assert.match(actions, /import \{ after \} from 'next\/server'/)
    assert.equal((actions.match(/runImportPlaces\(/g) ?? []).length, 1)
    const work = actions.indexOf('const work = runImportPlaces(')
    const later = actions.indexOf('after(() => work)')
    const wait = actions.indexOf('const result = await work\n')
    assert.ok(work >= 0 && work < later && later < wait)
  })
  it('要求が切れても関数を止めない(vercel.json に supportsCancellation が無い)', () => {
    assert.ok(!vercel.includes('supportsCancellation'))
  })
  it('/import の頁の maxDuration は 60', () => {
    assert.match(page, /^export const maxDuration = 60$/m)
  })
})

describe('W-3 画面が送る物と、門', () => {
  it('送るのは toImportInput の形だけ(Place ID・メモ・追加先)。画面は DB・Google・fetch を直に使わない', () => {
    assert.match(screen, /await importPlaces\(toImportInput\(rows, target\)\)/)
    assert.ok(!/\.rpc\(|\.from\('|\bfetch\(|createUserSupabase|places\.googleapis/.test(allUi))
  })
  it('ファイルを読むのは端末の中だけ(読んだ結果を Server Action に渡す所が無い)', () => {
    assert.equal(count(allUi, 'readPlaceImportFiles('), 1)
    assert.ok(!/FormData|arrayBuffer\(/.test(allUi))
  })
  it('門が閉じていれば、頁でなく画面が leavesWhenClosed で地図へ移る', () => {
    assert.match(screen, /const leaves = leavesWhenClosed\(state\.open, step\)/)
    assert.match(screen, /if \(leaves\) router\.replace\(HOME_MAP_PATH\)/)
    assert.equal(count(allUi, "router.replace(HOME_MAP_PATH)"), 1)
  })
})

describe('S-1 入口は、門が開いている時だけ', () => {
  it('メニュー: 地図の頁が門を読み、開いている時だけ importHref を渡す', () => {
    const map = read(new URL('(app)/map/page.tsx', APP))
    const mapScreen = read(new URL('map/map-screen.tsx', APP))
    const drawer = read(new URL('account/drawer.tsx', APP))
    assert.match(map, /readPlaceImportState\(supabase\)/)
    assert.match(map, /importOpen=\{placeImport\.open\}/)
    assert.match(mapScreen, /importHref=\{importOpen \? '\/import' : undefined\}/)
    assert.match(drawer, /\{importHref !== undefined && \(/)
  })
  it('保存した店: 保存が 1 件も無い人だけ(在る人には門を読まない)', () => {
    const saved = read(new URL('(app)/saved/page.tsx', APP))
    const list = read(new URL('saved/saved-list-screen.tsx', APP))
    assert.match(saved, /const importOpen = \(rows \?\? \[\]\)\.length === 0 && \(await readPlaceImportState\(supabase\)\)\.open/)
    assert.equal(count(list, 'href="/import"'), 1)
    assert.match(list, /\{importOpen && \(\s*<Link\s+href="\/import"/)
  })
})

describe('S-2 始める前に、要る窓を必ず通る', () => {
  it('始めるボタンは begin だけを呼ぶ。run を呼ぶのは、窓が要らない時と、「共有の前に」の同意の 2 か所だけ', () => {
    assert.match(screen, /startWindows\(choice\.target, \{ noticeDue: consentNotice !== null, agreed \}\)/)
    assert.match(screen, /if \(first === undefined\) \{\s*void run\(\)/)
    assert.match(screen, /<ShareConsentWindow[\s\S]*?onSubmit=\{\(\) => void run\(\)\}/)
    assert.equal(count(screen, 'run()'), 2)
    assert.match(screen, /onBegin=\{\(\) => begin\(noticeAgreed\)\}/)
  })
  it('改定のお知らせに同意した後も、残りの窓を通る。「共有の前に」のチェックは、開くたびに外す', () => {
    assert.match(screen, /setNoticeAgreed\(true\)\s*setOpenWindow\(null\)\s*begin\(true\)/)
    assert.match(screen, /setChecked\(false\)\s*setOpenWindow\(first\)/)
  })
})

describe('S-3 端末に残さない', () => {
  it('画面と lib/place-import は、端末の保存を使わない(店名・リンクの値が残らない)', () => {
    const dir = new URL('../../place-import/', import.meta.url)
    const lib = readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => read(new URL(f, dir))).join('\n')
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(allUi + lib))
  })
})

describe('S-7 頁の読みの失敗で、画面を消さない', () => {
  it('最初の画面へ移さない。/onboarding へ送るのは、profiles の読みに失敗が無い時だけ。ImportScreen は 1 か所だけ', () => {
    assert.ok(!/HOME_(MAP_)?PATH/.test(page))
    assert.match(page, /if \(error === null && profile === null\) \{\s*redirect\('\/onboarding'\)/)
    assert.equal(count(page, '<ImportScreen'), 1)
  })
  it('readLists の失敗を受ける。印の読み 2 つは、失敗と例外を受けて空の並び(本人の client で読む)', () => {
    assert.match(page, /readLists\(supabase\)\.catch\(\(\) => null\)/)
    assert.match(page, /readSavedPlaceIds\(supabase\)/)
    assert.match(page, /readSharedPlaceIds\(supabase\)/)
    const state = read('../../place-import/read-state.ts')
    for (const name of ['readSavedPlaceIds', 'readSharedPlaceIds']) {
      const body = state.slice(state.indexOf(`export async function ${name}(`)).split('\n}')[0]
      assert.match(body, /if \(error !== null\) return \[\]/)
      assert.match(body, /\} catch \{\s*return \[\]/)
    }
  })
  it('一時リストの面は、open と searchOpen の両方が真の時だけ', () => {
    assert.match(page, /sharedLists=\{sharedLists\.open && sharedLists\.searchOpen \? sharedLists\.lists : null\}/)
    assert.match(ui['import-target.tsx'], /\{sharedLists !== null && \(\s*<Face\s+face="shared"/)
  })
  it('consent_required: お知らせの文が在れば出し直す。無ければ頁を 1 回取り直す。選びは空にしない', () => {
    const after = screen.slice(screen.indexOf("if (answer.reason === 'unauthenticated')"), screen.indexOf('const begin = '))
    assert.match(
      after,
      /if \(answer\.reason === 'consent_required' && consentNotice !== null\) \{\s*setNoticeAgreed\(false\)\s*setOpenWindow\('notice'\)\s*return\s*\}/,
    )
    assert.match(after, /setStartFailed\(true\)\s*if \(answer\.reason === 'closed' \|\| answer\.reason === 'consent_required'\) refreshPage\(\)/)
    assert.equal(count(after, 'refreshPage()'), 1)
    assert.ok(!after.includes('setPicked('))
  })
})

describe('S-8 送るのは 1 か所・頁の取り直しは圏外では呼ばない', () => {
  it('importPlaces を呼ぶのは run の 1 か所だけ。応答だけが切れた画面は、戻るだけ', () => {
    assert.equal(count(allUi, 'importPlaces('), 1)
    const lost = screen.slice(screen.indexOf("case 'lost':"))
    assert.ok(!/run\(|begin\(|setPicked\(/.test(lost))
    assert.match(lost, /if \(!refreshPage\(\)\) \{\s*setOffline\(true\)\s*return\s*\}\s*setStep\('pick'\)/)
  })
  it('router.refresh は refreshPage の 1 か所だけで、圏外なら呼ばない', () => {
    assert.equal(count(allUi, 'router.refresh('), 1)
    assert.match(screen, /if \(!navigator\.onLine\) return false\s*router\.refresh\(\)/)
  })
  it('件数が戻る時刻を過ぎて画面に戻ったら、取り直す', () => {
    assert.match(screen, /document\.visibilityState === 'visible' && Date\.now\(\) >= Date\.parse\(resetsAt\)\) refreshPage\(\)/)
    assert.match(screen, /addEventListener\('visibilitychange', onVisible\)/)
  })
  it('始めた時の店と番号の無い行を写して持つ(取り直しで選びが減っても、結果が変わらない)', () => {
    assert.match(screen, /setStarted\(\{ rows, target, targetName: targetNameOf\(target\), unresolved \}\)/)
  })
})

describe('S-9 同じファイルを選び直せる', () => {
  it('入力を空に戻すのは、次に選ぶ直前だけ(読み終わる前には触らない)', () => {
    const start = read('../../../app/import/import-start.tsx')
    assert.match(start, /input\.value = ''\s*input\.click\(\)/)
    assert.equal(count(start, "value = ''"), 1)
  })
})
