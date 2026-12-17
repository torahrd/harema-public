// 一時リストに保存していない店を入れる単位(temp-list-unsaved)の新しい文言。ja は所有者が決めた文(UNIT.md A2〜A9・PLAN 11.3)、
// en は Claude が決めた文(問わずに決めた・DISPOSITION.md の「英語の文」)。ja と en の鍵の対応・ICU の記号は i18n-dictionary.test.mjs が守る。
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { en } from '../../../../../../packages/shared/i18n/en.ts'
import { ja } from '../../../../../../packages/shared/i18n/ja.ts'

describe('ja の文(決定済み)', () => {
  const s = ja.web.sharedList
  it('作る流れの 2 行・帯の 3 通り・共有からのボタンと注記', () => {
    assert.equal(s.create.pickSaved, '保存した店から選ぶ')
    assert.equal(s.create.searchAdd, '店を検索して入れる')
    assert.equal(s.pick.createEmpty, '追加せずに一時リストを作成する')
    assert.equal(s.pick.createWithCount, '{n} 件を追加して一時リストを作成する')
    assert.equal(s.pick.addToList, '一時リストに入れる')
    assert.equal(s.share.notSaved, '※保存した店には入りません。')
  })
  it('外す・削除の確かめの文(A9)', () => {
    assert.equal(s.remove.confirmBodyUnsaved, 'この一時リストから、「{name}」を外します。この店の投票数とメモも消えます。')
    assert.equal(
      s.detail.deleteConfirmBodyMixed,
      '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。入れていた店のうち、保存した店は消えずに残ります。',
    )
    assert.equal(s.detail.deleteConfirmBodyUnsavedOnly, '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。')
  })
  it('今の文は変えていない(保存した店だけのリスト)', () => {
    assert.equal(s.remove.confirmBody, 'この一時リストから、「{name}」を外します。この店の投票数とメモも消えますが、保存した店には残ります。')
    assert.equal(
      s.detail.deleteConfirmBody,
      '「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。入れていた店は消えず、保存した店に残ります。',
    )
    assert.equal(s.create.button, '一時リストを作成する')
    assert.equal(s.add.added, '一時リストに入れました。')
  })
  it('共有の拡張の A8 の画面: 見出し 1 行・本文 3 行(入れる文は A8 の文を 3 つに分けた)', () => {
    assert.equal(ja.mobile.share.consentHeading, '同意が必要です。')
    assert.deepEqual(ja.mobile.share.consentBody, [
      '利用規約とプライバシーポリシーを改定しました。',
      'hareMa を開いて同意すると、',
      'この共有の続きから一時リストに入れられます。',
    ])
    assert.equal(ja.mobile.share.consentBody.join(''), '利用規約とプライバシーポリシーを改定しました。hareMa を開いて同意すると、この共有の続きから一時リストに入れられます。')
  })
})

describe('en の文(Claude が決めた文)', () => {
  const s = en.web.sharedList
  it('数を差し込む文は数に依らない形(「({n})」の形・複数形の語尾を持たない。harema#405 の前例)', () => {
    assert.equal(s.pick.createWithCount, 'Add selected ({n}) and create the temporary list')
    assert.ok(!/\bplaces?\b/.test(s.pick.createWithCount))
  })
  it('PLAN 11.3 の表のとおり', () => {
    assert.equal(s.create.pickSaved, 'Choose from saved places')
    assert.equal(s.create.searchAdd, 'Search for a place to add')
    assert.equal(s.pick.createEmpty, 'Create the temporary list without adding')
    assert.equal(s.pick.addToList, 'Add to temporary list')
    assert.equal(s.share.notSaved, '* This won’t be added to your saved places.')
    assert.equal(s.remove.confirmBodyUnsaved, '“{name}” will be removed from this temporary list. Its vote count and note will be deleted too.')
    assert.equal(
      s.detail.deleteConfirmBodyUnsavedOnly,
      '“{name}” will be deleted. Anyone who opens the link won’t be able to see it, and its vote counts will be deleted too. This can’t be undone.',
    )
    assert.ok(s.detail.deleteConfirmBodyMixed.endsWith('The places from your saved places won’t be deleted and stay in your saved places.'))
  })
  it('A8 の見出しと本文(3 行・つなぐと UNIT.md の英語の文)。ICU の都合で ASCII の ' + "'" + ' は使わず ’ にした', () => {
    assert.equal(en.mobile.share.consentHeading, 'Agree to continue.')
    assert.equal(en.mobile.share.consentBody.length, ja.mobile.share.consentBody.length)
    assert.equal(
      en.mobile.share.consentBody.join(' '),
      'We’ve updated our Terms and Privacy Policy. Open hareMa and agree, and you can finish adding this place to your temporary list.',
    )
  })
})
