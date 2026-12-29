// 共有の終わり(harema#454 T10): 閉じたら最初の画面へ移る・場所の候補を選んだ後は地図に残る。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { shareEnds } from '@harema/shared/share-end'

const REST = { share: true, closed: null, searchOpen: false, sheetOpen: false, toastOpen: false, overlayOpen: false, offline: false }
const ends = (state) => shareEnds({ ...REST, ...state })

describe('T10 共有の終わり', () => {
  it('検索を閉じた・保存のシートを閉じたら移る', () => {
    assert.equal(ends({ closed: 'search' }), true)
    assert.equal(ends({ closed: 'sheet' }), true)
  })
  it('届いた物が無ければ移る。改定のお知らせが出ている間と、通信が無い間は待つ', () => {
    assert.equal(ends({ closed: 'empty' }), true)
    assert.equal(ends({ closed: 'empty', overlayOpen: true }), false)
    assert.equal(ends({ closed: 'empty', offline: true }), false)
    assert.equal(ends({ closed: 'empty', share: false }), false)
  })
  it('まだ何も閉じていなければ残る', () => assert.equal(ends({}), false))
  it('場所の候補を選んだ後は、地図に残る', () => assert.equal(ends({ closed: 'place' }), false))
  it('保存の知らせが出ている間・上に物が出ている間・通信が無い間は待つ', () => {
    for (const key of ['toastOpen', 'searchOpen', 'sheetOpen', 'overlayOpen', 'offline']) {
      assert.equal(ends({ closed: 'sheet', [key]: true }), false, key)
    }
  })
  it('共有でない地図では移らない', () => assert.equal(ends({ share: false, closed: 'sheet' }), false))
})

describe('T10 配線(ソース照合)', () => {
  const map = readFileSync(new URL('../map-screen.tsx', import.meta.url), 'utf8')
  const block = (head) => {
    const i = map.indexOf(head)
    assert.notEqual(i, -1, head)
    return map.slice(i, map.indexOf('\n  const ', i + head.length))
  }
  it('検索を閉じる 2 つの道(外側・×)は cancelSearch', () => {
    assert.ok(map.includes('onClick={cancelSearch}') && map.includes('onClear={cancelSearch}'))
    assert.match(block('const cancelSearch = useCallback('), /closeSearch\(\)\s*setShareClosed\('search'\)/)
  })
  it('場所の候補は place・店の候補はシートへ移るだけ', () => {
    const select = block('const handleSelectSuggestion = useCallback(')
    assert.deepEqual([...select.matchAll(/setShareClosed\('(\w+)'\)/g)].map((m) => m[1]), ['place'])
    assert.ok(select.indexOf("setShareClosed('place')") > select.indexOf("['location', 'viewport']"))
  })
  it('シートが閉じる 3 つの道(閉じる・保存と削除・一時リスト)は sheet', () => {
    for (const name of ['closeSheet', 'handleSaved', 'handleSharedAdded']) {
      assert.ok(block(`const ${name} = useCallback(`).includes("setShareClosed('sheet')"), name)
    }
  })
  it('一時リストの戻り先も共有の中身も無い時だけ empty。移る道は 1 つのまま', () => {
    const at = map.indexOf('const apply = () => {')
    const apply = map.slice(at, map.indexOf('apply()\n', at))
    const marks = ['if (sharedListReturn !== null) {', 'const pending = takePendingShare()', 'if (!pending) {', "setShareClosed('empty')", 'setSearchOpen(true)']
    const found = marks.map((mark) => apply.indexOf(mark))
    assert.ok(!found.includes(-1), String(found))
    assert.deepEqual(found, [...found].sort((a, b) => a - b))
    assert.equal(map.split("setShareClosed('empty')").length - 1, 1)
    assert.equal(map.split('HOME_PATH)').length - 1, 1)
  })
  it('改定のお知らせは、上に出ている物に入る', () => {
    assert.match(map, /overlayOpen: [^\n]*\(consentOpen && consentNotice !== null\)/)
  })
  it('移る先は最初の画面だけ', () => assert.match(map, /if \(shareEnded\) router\.replace\(HOME_PATH\)/))
})
