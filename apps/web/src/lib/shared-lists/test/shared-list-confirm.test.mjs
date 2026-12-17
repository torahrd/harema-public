// 一時リストの「店を外す」「リストを削除する」確かめの窓の文を選ぶ純粋な関数(単位 temp-list-unsaved・A9・T-S3)。
// 鍵が辞書(ja・en)に在ることも確かめる(文の中身は i18n の検査と shared-list-copy.test.mjs が守る)。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { en } from '../../../../../../packages/shared/i18n/en.ts'
import { ja } from '../../../../../../packages/shared/i18n/ja.ts'
import {
  countPlaceKinds,
  deleteConfirmKey,
  removeConfirmKey,
} from '../../../../../../packages/shared/shared-list-confirm/index.ts'

const SAVED = { savedPlaceId: 'c0000000-0000-4000-8000-000000000001' }
const UNSAVED = { savedPlaceId: null }
const at = (dict, key) => key.split('.').reduce((node, part) => node?.[part], dict.web.sharedList)

describe('shared-list-confirm(T-S3)', () => {
  it('外す: 保存した店から入れた行は今の文・保存していない店の行は残る旨の無い文', () => {
    assert.equal(removeConfirmKey(SAVED), 'remove.confirmBody')
    assert.equal(removeConfirmKey(UNSAVED), 'remove.confirmBodyUnsaved')
  })
  it('削除: 保存した店だけ=今の文・両方=Mixed・保存していない店だけ=UnsavedOnly', () => {
    assert.equal(deleteConfirmKey({ saved: 3, unsaved: 0 }), 'detail.deleteConfirmBody')
    assert.equal(deleteConfirmKey({ saved: 1, unsaved: 1 }), 'detail.deleteConfirmBodyMixed')
    assert.equal(deleteConfirmKey({ saved: 2, unsaved: 5 }), 'detail.deleteConfirmBodyMixed')
    assert.equal(deleteConfirmKey({ saved: 0, unsaved: 2 }), 'detail.deleteConfirmBodyUnsavedOnly')
  })
  it('店の無いリスト(作れないが念のため)は今の文', () => {
    assert.equal(deleteConfirmKey({ saved: 0, unsaved: 0 }), 'detail.deleteConfirmBody')
  })
  it('行の並びから内訳を数える', () => {
    assert.deepEqual(countPlaceKinds([]), { saved: 0, unsaved: 0 })
    assert.deepEqual(countPlaceKinds([SAVED, UNSAVED, UNSAVED]), { saved: 1, unsaved: 2 })
    assert.equal(deleteConfirmKey(countPlaceKinds([UNSAVED, UNSAVED])), 'detail.deleteConfirmBodyUnsavedOnly')
    assert.equal(deleteConfirmKey(countPlaceKinds([SAVED, UNSAVED])), 'detail.deleteConfirmBodyMixed')
  })
  it('返す 5 つの鍵が ja・en の辞書に文字列で在り、{name} を持つ', () => {
    const keys = [
      removeConfirmKey(SAVED),
      removeConfirmKey(UNSAVED),
      deleteConfirmKey({ saved: 1, unsaved: 0 }),
      deleteConfirmKey({ saved: 1, unsaved: 1 }),
      deleteConfirmKey({ saved: 0, unsaved: 1 }),
    ]
    assert.equal(new Set(keys).size, 5)
    for (const key of keys) {
      for (const [name, dict] of [['ja', ja], ['en', en]]) {
        const value = at(dict, key)
        assert.equal(typeof value, 'string', `${name} ${key}`)
        assert.ok(value.includes('{name}'), `${name} ${key} に {name}`)
      }
    }
  })
  it('保存していない店の文は、保存した店に残る旨を書かない(今の文との差)', () => {
    assert.ok(ja.web.sharedList.remove.confirmBody.includes('保存した店には残ります'))
    assert.ok(!ja.web.sharedList.remove.confirmBodyUnsaved.includes('保存した店'))
    assert.ok(!ja.web.sharedList.detail.deleteConfirmBodyUnsavedOnly.includes('保存した店'))
    assert.ok(ja.web.sharedList.detail.deleteConfirmBodyMixed.includes('保存した店は消えずに残ります'))
    assert.ok(!en.web.sharedList.remove.confirmBodyUnsaved.includes('saved places'))
    assert.ok(!en.web.sharedList.detail.deleteConfirmBodyUnsavedOnly.includes('saved places'))
  })
})
