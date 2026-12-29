// 取り込みの画面が、どの時にどの文を出すか(M-1〜M-4)。文は日本語の辞書から引いて、画面に出る形で照らす。中身は全て架空。harema#119
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ja } from '@harema/shared/i18n'
import { endRows, endTexts, endTitle, missedGroups, pickTexts, readErrorText, stopTexts } from '../../place-import/messages.ts'
import { formatSharedDate } from '../../shared-lists/expiry-format.ts'

const UNTIL = '2026-12-25T08:00:00+00:00'
const DATE = formatSharedDate(UNTIL)
const MANUAL = '地図からは、これまでどおり保存できます。'
const LIST = { kind: 'list', id: '00000000-0000-4000-8000-000000000001' }
const SHARED = { kind: 'shared', id: '00000000-0000-4000-8000-000000000002' }
const NEW_LIST = { kind: 'new_list', name: '旅', icon: null, color: null, knownIds: [] }
const NEW_SHARED = { kind: 'new_shared', name: '忘年会', days: 7, knownIds: [] }

/** 辞書の文(差し込みを入れた形)。並びの鍵は並びのまま。差し込みの残りは誤りにする。 */
const say = (texts) =>
  texts.flatMap(({ key, values = {} }) => {
    const raw = key.split('.').reduce((node, part) => node[part], ja.web)
    return [raw].flat().map((line) =>
      line.replace(/\{(\w+)\}/g, (_, name) => {
        assert.ok(name in values, `${key} の {${name}}`)
        return String(values[name])
      }),
    )
  })
const state = ({ userDayLeft = 15, allDayLeft = 15, totalLeft = 100, resetsAt = UNTIL } = {}) => ({
  open: true,
  userDayLeft,
  allDayLeft,
  userTotalLeft: totalLeft,
  allTotalLeft: 1000,
  dayLeft: Math.min(userDayLeft, allDayLeft),
  totalLeft,
  resetsAt,
})
const done = (outcomes, { target = null, answer = null, reason = null, cut = [] } = {}) => ({
  rows: outcomes.map((_, index) => ({ placeId: `p${index + 1}`, name: `店${index + 1}`, memo: '', memoCut: cut.includes(index + 1) })),
  target,
  result: { outcomes, reason, target: answer },
})
const ok = (kind, added, full = 0) => ({ state: 'ok', kind, id: LIST.id, name: '旅', added, full })
/** 段を、見出し・文・店名の形で。 */
const groups = (finished, unresolved = [], resetsAt = UNTIL) =>
  missedGroups(finished, unresolved, resetsAt).map(({ heading, texts, names }) => [
    heading === null ? null : say([heading])[0],
    say(texts),
    names,
  ])

describe('M-1 上限の理由の文', () => {
  it('残り 0: 本人の 1 日・全員の 1 日・合計。店を選ぶ所でも同じ文。残りが在れば出さない', () => {
    for (const [left, expected] of [
      [{ userDayLeft: 0 }, ['1 日の上限に達しました。', `次は、${DATE} から取り込めます。`]],
      [{ allDayLeft: 0 }, ['利用者全員の 1 日の上限に達しました。', `次は、${DATE} から取り込めます。`]],
      [{ totalLeft: 0 }, ['合計の上限に達しました。', MANUAL]],
    ]) {
      assert.deepEqual(say(stopTexts(state(left))), expected)
      for (const count of [0, 3]) assert.deepEqual(say(pickTexts(count, state(left))), expected)
    }
    assert.deepEqual(stopTexts(state({ userDayLeft: 1 })), [])
  })
  it('達した時と超えた時だけ、数を決めている上限の理由を出す', () => {
    const others = `ほかの店は、${DATE} から、同じファイルを選ぶと取り込めます。`
    for (const [left, max, expected] of [
      [{}, 15, ['1 日に取り込めるのは、15 件までです。', others]],
      [{ userDayLeft: 5 }, 5, ['1 日の上限 15 件のうち、10 件を使いました。', others]],
      [{ allDayLeft: 6 }, 6, ['利用者全員の 1 日の上限のため、今回は、6 件までです。', others]],
      [{ totalLeft: 4 }, 4, ['合計の上限のため、あと 4 件までです。', MANUAL]],
    ]) {
      assert.deepEqual(pickTexts(0, state(left)), [])
      assert.deepEqual(pickTexts(max - 1, state(left)), [])
      assert.deepEqual(say(pickTexts(max, state(left))), expected)
      assert.deepEqual(say(pickTexts(max + 2, state(left))), expected)
    }
  })
  it('戻る時刻が無ければ(null)、日時の文を出さない', () => {
    const at = { resetsAt: null }
    assert.deepEqual(say(stopTexts(state({ userDayLeft: 0, ...at }))), ['1 日の上限に達しました。'])
    assert.deepEqual(say(stopTexts(state({ allDayLeft: 0, ...at }))), ['利用者全員の 1 日の上限に達しました。'])
    assert.deepEqual(say(pickTexts(15, state(at))), ['1 日に取り込めるのは、15 件までです。'])
    assert.deepEqual(say(pickTexts(5, state({ userDayLeft: 5, ...at }))), ['1 日の上限 15 件のうち、10 件を使いました。'])
    assert.deepEqual(say(pickTexts(6, state({ allDayLeft: 6, ...at }))), ['利用者全員の 1 日の上限のため、今回は、6 件までです。'])
  })
})

describe('M-2 ファイルを読めない理由と文', () => {
  it('7 つの理由の全部に文が在る', () => {
    const many = 'ファイルの中のリストか店が多すぎます。.zip を展開して、.csv のファイルを選んでください。'
    for (const [reason, expected] of [
      ['unsupported', '.zip か .csv のファイルを選んでください。'],
      ['tgz', '.tgz のファイルは読み込めません。形式を .zip にして、もう一度作成してください。'],
      ['too_large', 'ファイルか中身が大きすぎて、読み込めません。「保存済み」だけを選んで作成したか、確かめてください。'],
      ['too_many_files', many],
      ['too_many_rows', many],
      ['no_lists', 'Google マップのリストが見つかりません。「保存済み」のファイルか、確かめてください。'],
      ['broken', 'ファイルを読み込めませんでした。もう一度ダウンロードして、お試しください。'],
    ]) {
      assert.deepEqual(say([readErrorText(reason)]), [expected])
    }
  })
})

describe('M-3 結果の題と行', () => {
  it('題: 全部・一部・0 件', () => {
    assert.deepEqual(say([endTitle(done(['saved', 'saved']))]), ['2 件を取り込みました'])
    assert.deepEqual(say([endTitle(done(['saved', 'already', 'failed']))]), ['3 件のうち、1 件を取り込みました'])
    assert.deepEqual(say([endTitle(done(['already', 'failed']))]), ['取り込みが終わりました'])
    assert.deepEqual(say([endTitle(done(['added', 'not_added'], { target: SHARED, answer: ok('shared', 1, 1) }))]), [
      '2 件のうち、1 件を取り込みました',
    ])
  })
  it('題の下の文: 保存した・追加した・入りきらない の数は、文にしない', () => {
    const list = (options) => say(endTexts(done(['saved', 'already', 'failed'], options)))
    const [already] = list({})
    assert.match(already, /1/)
    assert.deepEqual(list({ cut: [1, 2] }), [already, '1 件のメモは、500 字までを保存しました。'])
    assert.deepEqual(list({ target: LIST, answer: ok('list', 2) }), [already])
    assert.deepEqual(list({ target: LIST, answer: { state: 'gone' } }), [already, '削除されたため、リストには、2 件を追加していません。'])
    assert.deepEqual(list({ target: NEW_LIST, answer: { state: 'limit' } }), [already, 'リストは 3 個までのため、作成していません。'])
    assert.deepEqual(list({ target: NEW_LIST }), [already, 'リストは作成していません。'])
    assert.deepEqual(list({ target: LIST }), [already, 'リストには、1 件を追加していません。'])

    const shared = (options) => say(endTexts(done(['not_added', 'not_added'], options)))
    assert.deepEqual(shared({ target: SHARED, answer: { state: 'gone' } }), [
      '期限が過ぎたか削除されたため、一時リストには、2 件を追加していません。',
    ])
    assert.deepEqual(shared({ target: NEW_SHARED, answer: { state: 'limit' } }), [...ja.web.sharedList.create.countLimit])
    assert.deepEqual(shared({ target: SHARED, answer: ok('shared', 0, 2) }), [])
    assert.deepEqual(say(endTexts(done(['failed'], { target: NEW_SHARED }))), ['一時リストは作成していません。'])
  })
  it('件数を出すのは、「行きたい」とリストの数が違う時だけ。追加先が無くなった時は、その行を出さない', () => {
    const rows = (outcomes, target, answer) => endRows(done(outcomes, { target, answer }))
    assert.deepEqual(rows(['saved', 'saved'], LIST, ok('list', 2)), { saved: 2, added: 2, counts: false })
    assert.deepEqual(rows(['saved', 'already'], LIST, ok('list', 2)), { saved: 1, added: 2, counts: true })
    assert.deepEqual(rows(['already'], LIST, ok('list', 1)), { saved: null, added: 1, counts: true })
    assert.deepEqual(rows(['saved', 'already'], null, null), { saved: 1, added: null, counts: false })
    assert.deepEqual(rows(['added'], SHARED, ok('shared', 1)), { saved: null, added: 1, counts: false })
    for (const answer of [{ state: 'gone' }, { state: 'limit' }]) {
      assert.deepEqual(rows(['saved'], LIST, answer), { saved: 1, added: null, counts: false })
    }
  })
})

describe('M-4 取り込めなかった店の段', () => {
  const FAILED = ['読み取れないか、途中でエラーが発生しました。', '地図で検索して保存できる場合があります。']
  const DAY = ['1 日の上限に達しました。', `${DATE} から、同じファイルを選ぶと取り込めます。`]
  it('失敗と番号の無い行は 1 つの段。「取り込めなかった店」の見出しは、初めの 1 つだけ', () => {
    const all = done(['not_food', 'not_found', 'failed', 'limit'], { reason: 'user_day' })
    assert.deepEqual(groups(all, ['番号なし']), [
      ['飲食店以外の場所', ['取り込めるのは、飲食店だけです。'], ['店1']],
      ['見つからなかった店', ['Google マップで確かめられませんでした。', '地図で検索して保存できる場合があります。'], ['店2']],
      ['取り込めなかった店', FAILED, ['店3', '番号なし']],
      [null, DAY, ['店4']],
    ])
    assert.deepEqual(groups(done(['limit'], { reason: 'user_day' }), ['番号なし']), [
      ['取り込めなかった店', DAY, ['店1']],
      [null, FAILED, ['番号なし']],
    ])
    assert.deepEqual(groups(done(['saved'])), [])
  })
  it('上限の理由ごとの文。戻る時刻が無ければ、日時の文を出さない', () => {
    const later = DAY[1]
    for (const [reason, first, second] of [
      ['user_day', '1 日の上限に達しました。', later],
      ['all_day', '利用者全員の 1 日の上限に達しました。', later],
      [null, '今は、これ以上取り込めません。', later],
      ['user_total', '合計の上限に達しました。', MANUAL],
      ['capacity', 'hareMa 全体の上限に達しました。', MANUAL],
    ]) {
      const limited = done(['limit'], { reason })
      assert.deepEqual(groups(limited), [['取り込めなかった店', [first, second], ['店1']]])
      assert.deepEqual(groups(limited, [], null)[0][1], second === later ? [first] : [first, second])
    }
  })
  it('Google の上限は、理由の無い上限と同じ文なので 1 つの段。一時リストの 20 件は今ある文', () => {
    assert.deepEqual(groups(done(['quota'])), [['取り込めなかった店', ['今は、これ以上取り込めません。', DAY[1]], ['店1']]])
    assert.deepEqual(groups(done(['limit', 'quota'])), [
      ['取り込めなかった店', ['今は、これ以上取り込めません。', DAY[1]], ['店1', '店2']],
    ])
    assert.deepEqual(groups(done(['added', 'not_added'], { target: SHARED, answer: ok('shared', 1, 1) })), [
      ['取り込めなかった店', [ja.web.sharedList.create.placesLimit], ['店2']],
    ])
  })
})
