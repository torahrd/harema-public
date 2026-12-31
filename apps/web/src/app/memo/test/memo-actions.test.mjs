// `/memo` から呼ぶ Server Action が、どれも `lib/action-hold.ts` を通るか(通さない物が在ると、往復の途中の「戻る」で頁ごと読み込み直される)。
// `memo-app.tsx` から import を辿って、受け口を呼ぶ file を全部挙げる。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../../', import.meta.url))
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const isServer = (text) => /^\s*['"]use server['"]/.test(text)
function resolve(from, name) {
  const base = name.startsWith('@/') ? join(SRC, name.slice(2)) : name.startsWith('.') ? join(dirname(from), name) : null
  if (base === null) return null
  return ['.ts', '.tsx', '/index.ts', ''].map((tail) => base + tail).find((path) => /\.tsx?$/.test(path) && existsSync(path)) ?? null
}

/** 受け口を呼ぶ file → 受け口の名前。 */
const callers = new Map()
const sources = new Map()
const queue = [join(SRC, 'app/memo/memo-app.tsx')]
while (queue.length > 0) {
  const path = queue.pop()
  if (sources.has(path)) continue
  const text = strip(readFileSync(path, 'utf8'))
  sources.set(path, text)
  for (const [, names = '', from] of text.matchAll(/^(?:import|export)\s+(?!type\b)(?:([^'"]*?)\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    const target = resolve(path, from)
    if (target === null) continue
    if (!isServer(strip(readFileSync(target, 'utf8')))) queue.push(target)
    else {
      const used = names.replace(/[{}]/g, '').split(',').map((one) => one.trim()).filter((one) => one !== '' && !one.startsWith('type '))
      callers.set(relative(SRC, path), [...(callers.get(relative(SRC, path)) ?? []), ...used])
    }
  }
}
const read = (path) => sources.get(join(SRC, path))

describe('/memo から呼ぶ Server Action', () => {
  it('呼ぶ所は、この表が全部(足したら、ここに足して `runAction` を通す)', () => {
    assert.ok(sources.size > 60, String(sources.size))
    assert.deepEqual(Object.fromEntries([...callers].map(([path, names]) => [path, names.toSorted()]).toSorted()), {
      'app/_ui/use-set-locale.ts': ['setLocale'],
      'app/account/display-settings-dialog.tsx': ['savePinSettings'],
      'app/account/use-logout.ts': ['signOut'],
      'app/account/username-dialog.tsx': ['updateUsername'],
      'app/map/consent-notice-dialog.tsx': ['agreeToCurrentRevision', 'signOut'],
      'app/memo/settings/memo-list-editor.tsx': ['createMemoList', 'deleteMemoList', 'updateMemoList'],
      'app/memo/shop/memo-shop.tsx': ['changeMemoListPlaces', 'deleteMemoShop', 'readMemoShop', 'resolveMemoGooglePlaceId', 'updateMemoShop'],
      'app/memo/temp/temp-open.tsx': ['deleteSharedList', 'readTempList', 'removeSharedListPlace', 'setSharedListExpiry', 'updateSharedListMemo'],
      'app/memo/temp/temp-send.tsx': ['createSharedList', 'readSavedPlaceMemos', 'readTempLists'],
      'app/memo/temp/use-temp-draft.ts': ['addTempPlaces'],
      'app/memo/write/memo-draft.tsx': ['resolveMemoGooglePlaceId', 'saveMemoShop'],
      'app/memo/write/memo-write.tsx': ['saveMemoShop'],
    })
  })
  it('直に呼ぶ所は、どれも runAction(か、それを包む settled)の中', () => {
    for (const [path, names] of callers) {
      for (const name of names.filter((one) => one !== 'signOut')) {
        for (const [call] of read(path).matchAll(new RegExp(`.{0,40}(?<![\\w.])${name}\\(`, 'gs'))) {
          assert.match(call, new RegExp(`(runAction|settled)\\(\\(\\) =>\\s*${name}\\($`), `${path} ${name}`)
        }
      }
    }
    assert.match(read('app/memo/shop/memo-shop.tsx'), /async function settled[\s\S]{0,140}return await runAction\(call\)/)
  })
  it('店とリストの受け口は `revalidatePath` を呼ばない(答えと一緒に届く頁の書き換えが確定する前に履歴が動くと、頁ごと読み込み直される)', () => {
    for (const path of ['memo-list-actions.ts', 'memo-shop-actions.ts']) {
      assert.doesNotMatch(strip(readFileSync(join(SRC, 'app/memo', path), 'utf8')), /revalidate|next\/cache/, path)
    }
    const temp = strip(readFileSync(join(SRC, 'app/shared-list/actions.ts'), 'utf8'))
    for (const name of ['createSharedList', 'deleteSharedList', 'setSharedListExpiry', 'updateSharedListMemo', 'addTempPlaces', 'removeSharedListPlace']) {
      const at = temp.indexOf(`export async function ${name}(`)
      assert.ok(at >= 0, name)
      assert.doesNotMatch(temp.slice(at, temp.indexOf('\n}', at)), /revalidate/, name)
    }
    // 出し入れが通ったら、数え終わる前に外枠の読み直しを始める。
    assert.match(
      read('app/memo/shop/memo-shop.tsx'),
      /const result = await settled\(\(\) =>\s*changeMemoListPlaces\([^)]*\),\s*\)\s*if \(result\.ok\) onChanged\(\)\s*return result/,
    )
  })
  it('props で渡した受け口も、呼ぶ所で runAction を通す', () => {
    assert.match(read('app/memo/write/use-memo-save.ts'), /await runAction\(\(\) => save\(\{ \.\.\.input, saveId \}\)\)/)
    assert.equal(read('app/memo/write/use-memo-save.ts').split(/(?<![\w.])save\(/).length, 2)
    const draft = read('app/memo/write/memo-draft.tsx')
    assert.match(draft, /runAction\(\(\) => resolveGooglePlaceId\(\{ shopDataId \}\)\)/)
    assert.equal(draft.split('resolveGooglePlaceId(').length, 2)
    for (const path of ['app/memo/write/memo-draft.tsx', 'app/memo/write/memo-write.tsx']) {
      assert.match(read(path), /useMemoSave\(\{\s*save,/, path)
      assert.doesNotMatch(read(path), /(?<![\w.])save\(/, path)
    }
  })
  it('ログアウトは、失敗した時だけ数え終える(成功は頁ごと移る)', () => {
    for (const path of ['app/account/use-logout.ts', 'app/map/consent-notice-dialog.tsx']) {
      assert.match(read(path), /const release = holdActions\(\)\s*try \{\s*await signOut\(\)\s*\} catch \((\w+)\) \{[^{}]*try \{\s*unstable_rethrow\(\1\)\s*\} catch \(redirected\) \{\s*leaveToTop\(\)\s*throw redirected\s*\}\s*\}[^{}]*release\(\)/, path)
      assert.equal(read(path).split('release()').length, 2, path)
    }
  })
  it('設定の窓の後の読み直しは、外枠の物', () => {
    const app = read('app/memo/memo-app.tsx')
    assert.match(app, /<UsernameDialog [^>]*refresh=\{refresh\}/)
    assert.match(app, /<DisplaySettingsDialog [^>]*refresh=\{refresh\}/)
    for (const path of ['app/account/username-dialog.tsx', 'app/account/display-settings-dialog.tsx']) {
      assert.match(read(path), /if \(refresh === undefined\) router\.refresh\(\)\s*else refresh\(\)/, path)
      assert.equal(read(path).split('router.refresh()').length, 2, path)
    }
    const others = [...sources].filter(([path, text]) => text.includes('router.refresh()') && !/memo-app\.tsx|-dialog\.tsx/.test(path))
    assert.deepEqual(others.map(([path]) => relative(SRC, path)), [])
  })
})
