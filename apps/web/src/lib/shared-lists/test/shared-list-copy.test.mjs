// 一時リストの辞書(`web.sharedList`): 承認済みの文言(画像 design/r3 の「日本語(直した案)」の列と、所有者 2026-12-11 22:41〜22:44 の直し・
// 投票の画面は design/v1 の V-6-w・V-6-1〜V-6-7・V-7-done の文字列)が、web と iPhone が同じ鍵で読む形で ja・en に入っている。
// 鍵の一致・差し込み・空の値は `i18n-dictionary.test.mjs` が見る(ここは中身)。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { en, ja } from '@harema/shared/i18n'

const ja_ = ja.web.sharedList
const en_ = en.web.sharedList

describe('一時リストの辞書: 承認済みの文言', () => {
  it('機能の名前は「一時リスト」(仮のまま。画面の文はこの名前)', () => {
    assert.equal(ja_.title, '一時リスト')
    assert.equal(ja_.create.button, '一時リストを作成する')
  })

  it('作成した後の見出しは 3 つの塊(頭・リストの名前・末尾)。辞書は頭と末尾の 2 つで、名前は画面が間に入れる(V-7-done)', () => {
    assert.deepEqual(ja_.done.title, ['一時リスト：', 'を作成しました'])
    assert.equal(ja_.done.title[0].at(-1), '：', 'コロンは全角')
    assert.equal(ja_.done.title.length, en_.done.title.length)
    assert.equal(`${ja_.done.title[0]}忘年会の候補${ja_.done.title[1]}`, '一時リスト：忘年会の候補を作成しました')
  })

  it('上限の知らせは所有者 2026-12-11 22:42〜22:44 の直し(2 個)・2026-12-15 16:34 の決定カード(不要な一時リストを削除)・20 件の文', () => {
    assert.deepEqual(ja_.create.countLimit, ['一時リストは 2 個まで作成できます。', '不要な一時リストを削除してください。'])
    assert.equal(ja_.create.placesLimit, '一時リストの店は 20 件までです。')
  })

  it('作成の説明は 3 行(出典・状態とメモは出ない・2 個まで)・作る前の確かめの窓の本文', () => {
    assert.deepEqual(ja_.create.info, [
      'リンクを開いた人に、店の情報の出典が表示されます。',
      '状態と保存した店のメモは表示されません。',
      '一時リストは 2 個まで作成できます。',
    ])
    assert.equal(ja_.consent.body, 'リンクを開いた人は、ログインせずにこの一時リストを見て、投票できます。')
    assert.equal(ja_.consent.title, '共有の前に')
    assert.equal(ja_.consent.expiry, '期限を過ぎると、一時リストは自動で削除されます。')
  })

  it('外す確かめ・削除の確かめ', () => {
    assert.equal(ja_.remove.confirmTitle, '一時リストから外しますか？')
    assert.ok(ja_.remove.confirmBody.startsWith('この一時リストから、「{name}」を外します。'))
    assert.ok(ja_.detail.deleteConfirmBody.startsWith('「{name}」を削除します。リンクから見られなくなり、投票数も消えます。元に戻せません。'))
  })

  it('見る画面の頭: 投票するボタンと説明・票の数・投票者の行(V-6-1・V-6-w)。Cookie の知らせと「投票済み」は無い', () => {
    assert.equal(ja_.view.vote, '投票する')
    assert.equal(ja_.view.voteNote, '店を 1 つ選んで投票できます。ログインは不要です。')
    assert.equal(ja_.view.votes, '{n} 票')
    assert.equal(ja_.view.voters, '投票者: {names}')
    assert.deepEqual(Object.keys(ja_.view).sort(), ['header', 'saveAll', 'saveAllCount', 'saveAllLogin', 'vote', 'voteNote', 'voters', 'votes'])
    assert.deepEqual(Object.keys(en_.view).sort(), Object.keys(ja_.view).sort())
  })

  it('英語の票の数は、1 票でも複数でも正しく読める形(「1 votes」にならない。harema#405)', () => {
    assert.equal(en_.view.votes, 'Votes: {n}')
    for (const n of ['0', '1', '2']) assert.doesNotMatch(en_.view.votes.replace('{n}', n), /\b1 votes\b/)
  })

  it('英語の数を差し込む文は、どれも 1 を入れても複数形にならない(一時リストは店 1 つから作れる。harema#405)', () => {
    const one = (text) => text.replace(/\{(n|m|days|min)\}/g, '1')
    const texts = [en_.meta, en_.view.votes, en_.view.saveAllCount, en_.notice.importSaved, en_.notice.importAlready, ...[en_.detail.expiryNote].flat()]
    for (const text of texts) {
      assert.equal(typeof text, 'string')
      assert.doesNotMatch(one(text), /\b1 (places|days|votes)\b/, text)
      assert.doesNotMatch(one(text), /\bThe 1 you’d already saved were\b/, text)
    }
  })

  it('投票の文言は承認済みの画面(V-6-w・V-6-1〜V-6-7)のとおり(一字も変えない)', () => {
    const v = ja_.vote
    assert.equal(v.nicknameLabel, 'ニックネーム')
    assert.equal(v.nicknamePlaceholder, '例: たなか')
    assert.deepEqual(v.nicknameHelp, ['1〜15 文字で入力してください。', '前後の空白は削除されます。'])
    assert.equal(v.nicknameHelp.join(''), '1〜15 文字で入力してください。前後の空白は削除されます。')
    assert.equal(
      v.info,
      'ニックネームと投票した店は、リンクを開いた人と一時リストの作成者に表示されます。以前と同じニックネームを入力すると、投票先の変更や取り消しができます。',
    )
    assert.equal(v.next, '次へ')
    assert.equal(v.failed, 'エラーが発生しました。もう一度お試しください。')
    assert.equal(v.pickHint, '投票する店を 1 つ選んでください。')
    assert.equal(v.voted, '投票しました。')
    assert.equal(
      v.used,
      '「{name}」はすでに {n} 番の店に投票しています。ご本人の場合は、投票先の変更や取り消しができます。別の方の場合は、異なるニックネームを入力してください。',
    )
    assert.equal(v.toChange, '投票先を変更する')
    assert.equal(v.undo, '投票を取り消す')
    assert.equal(v.changeHint, '変更先の店を 1 つ選んでください。')
    assert.equal(v.changeConfirmTitle, '投票先を変更しますか？')
    assert.equal(v.changeConfirmBody, '「{name}」の投票先を選択した店に変更します。')
    assert.equal(v.changeConfirm, '変更する')
    assert.equal(v.changed, '投票先を変更しました。')
    assert.equal(v.cancelConfirmTitle, '投票を取り消しますか？')
    assert.equal(v.cancelConfirmBody, '「{name}」の投票を取り消します。')
    assert.equal(v.cancelConfirm, '取り消す')
    assert.equal(v.cancelled, '投票を取り消しました。')
    assert.equal(
      v.full,
      'このリストの投票人数が上限の 100 人に達したため、新しいニックネームでは投票できません。すでに投票したニックネームであれば、投票先の変更や取り消しができます。',
    )
    assert.equal(v.fullToast, '投票人数が上限の 100 人に達したため、投票できませんでした。')
    assert.deepEqual(Object.keys(v).sort(), Object.keys(en_.vote).sort())
  })

  it('投票の文に氏名の文は足さない(所有者 2026-12-14 20:12「あと画面の表記入れない。」)・Cookie を保存する文も無い', () => {
    for (const dict of [ja_, en_]) {
      const text = JSON.stringify(dict)
      assert.ok(!text.includes('氏名'))
      assert.ok(!/personally identifiable|real name|full name/i.test(text))
    }
    assert.ok(!JSON.stringify(ja_).includes('Cookie'))
    assert.ok(!JSON.stringify(en_).toLowerCase().includes('cookie'))
  })

  it('削った 4 つの鍵(view.voted・view.cookieNote・notice.voteLimit・notice.voteFailed)は ja にも en にも無い', () => {
    for (const dict of [ja_, en_]) {
      assert.equal('voted' in dict.view, false)
      assert.equal('cookieNote' in dict.view, false)
      assert.equal('voteLimit' in dict.notice, false)
      assert.equal('voteFailed' in dict.notice, false)
    }
  })

  it('英語の投票の文は差し込みの鍵が日本語と同じ(名前・番号・投票者)', () => {
    const keys = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const key of Object.keys(ja_.vote)) {
      if (Array.isArray(ja_.vote[key])) continue
      assert.deepEqual(keys(en_.vote[key]), keys(ja_.vote[key]), key)
    }
    assert.deepEqual(keys(en_.view.voters), ['names'])
  })

  it('「今ある」の文は新しい鍵を作らず、今の鍵が在る(同じ文は同じ鍵)', () => {
    for (const dict of [ja, en]) {
      for (const path of [
        ['lists', 'bulkAdd'],
        ['lists', 'nameLabel'],
        ['lists', 'nameHelp'],
        ['lists', 'create'],
        ['lists', 'toastErrorTail'],
        ['placeDetail', 'memoCaption'],
        ['placeDetail', 'mapsLabel'],
        ['saveSheet', 'ctaEdit'],
        ['saveSheet', 'toastUpdated'],
        ['saveSheet', 'deleteLabel'],
        ['common', 'cancel'],
        ['common', 'errorTryLater'],
        ['login', 'consentTerms'],
        ['drawer', 'linkPrivacy'],
      ]) {
        assert.ok(path.reduce((node, key) => node?.[key], dict.web) !== undefined, path.join('.'))
      }
    }
  })

  it('英語: 件数・日時の差し込みの鍵が日本語と同じで、中黒は日本語の「・」でなく半角の ·', () => {
    assert.equal(en_.meta, 'Places: {n} · until {date}')
    assert.equal(ja_.meta, '{n} 件・{date} まで')
    assert.equal(en_.create.countLimit.length, ja_.create.countLimit.length)
    assert.equal(en_.create.info.length, ja_.create.info.length)
  })
})
