// 書く所の純粋な関数。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  AREA_MAX_LENGTH,
  GENRE_MAX_LENGTH,
  MEMO_MAX_LENGTH,
  SHOP_NAME_MAX_LENGTH,
  SOURCE_TEXT_MAX_LENGTH,
} from '@harema/shared/constants'
import { draftFromGoogle, draftFromShop, draftFromText, saveInputFromDraft } from '@harema/shared/memo'
import { saveMemoShopInputSchema } from '@harema/shared/validations'
import {
  createDraftEditor,
  draftEdits,
  editsShopFields,
  googleOpen,
  isImeKey,
  liftTarget,
  limitName,
  needsLift,
  nextShown,
  saveOutcome,
  typedOf,
  writeTop,
} from '../write-core.ts'
import { forgetSave, hasConsented, markConsented, saveIdFor, sessionOf } from '../write-session.ts'

const shop = { shopDataId: '1', shopName: 'AFURI', genre: 'ラーメン', area: '中目黒', position: { lat: 35, lng: 139 } }
const typed = { shopName: 'AFURI', area: '中目黒' }
const answer = (text, shops) => ({ text, response: { ok: true, typed, shops } })
const refusal = (text, reason) => ({ text, response: { ok: false, reason } })

describe('位置', () => {
  it('T-1 writeTop は、見える範囲が下へずれた分だけ下げ、上へは動かさない', () => {
    assert.equal(writeTop({ marginTop: 46, scrollerTop: 0, viewportTop: 0 }), 46)
    assert.equal(writeTop({ marginTop: 105, scrollerTop: 0, viewportTop: 120 }), 225)
    assert.equal(writeTop({ marginTop: 46, scrollerTop: 80, viewportTop: 60 }), 46)
  })
  it('T-2 liftTarget は 0 より小さくならず、差が 1 以下なら動かさない', () => {
    assert.equal(liftTarget(300, 46), 254)
    assert.equal(liftTarget(20, 46), 0)
    assert.equal(needsLift(100, 101), false)
    assert.equal(needsLift(101, 100), false)
    assert.equal(needsLift(100, 102), true)
    assert.equal(needsLift(102, 100), true)
  })
})

describe('候補', () => {
  it('T-3 Google を引くのは、店データを引けない人と、今の字で見つからない時だけ', () => {
    assert.equal(googleOpen(false, null, 'あ'), true)
    assert.equal(googleOpen(true, answer('あ', []), 'あ'), true)
    assert.equal(googleOpen(true, refusal('あ', 'consent_required'), 'あ'), true)
    assert.equal(googleOpen(true, answer('あ', [shop]), 'あ'), false)
    for (const reason of ['failed', 'unauthenticated', 'invalid_input']) {
      assert.equal(googleOpen(true, refusal('あ', reason), 'あ'), false, reason)
    }
    assert.equal(googleOpen(true, null, 'あ'), false)
    assert.equal(googleOpen(true, answer('あ', []), 'あい'), false)
  })

  it('T-4 typedOf は今の字の返事だけを使う', () => {
    assert.deepEqual(typedOf(answer('AFURI 中目黒', []), 'AFURI 中目黒'), typed)
    assert.deepEqual(typedOf(answer('AFURI 中目黒', []), 'AFURI 中目'), { shopName: 'AFURI 中目', area: null })
    assert.deepEqual(typedOf(refusal('AFURI', 'failed'), 'AFURI'), { shopName: 'AFURI', area: null })
    assert.deepEqual(typedOf(null, 'AFURI'), { shopName: 'AFURI', area: null })
  })

  describe('T-5 nextShown', () => {
    const shops = [shop]
    const before = {
      shops: { kind: 'shops', shops },
      google: { kind: 'google', text: 'すし', items: [{ placeId: 'g1' }] },
    }
    const next = (from, input) =>
      nextShown(from, { open: true, search: null, text: 'すしや', composing: false, google: 'waiting', ...input })

    it('字が空なら無し', () => {
      for (const from of [before.shops, before.google, null]) assert.equal(next(from, { text: '' }), null)
    })
    it('店データを待つ間は、店データを残し、Google は続きの時だけ残す', () => {
      assert.equal(next(before.shops), before.shops)
      assert.equal(next(before.shops, { search: answer('すし', []) }), before.shops)
      assert.equal(next(before.google), before.google)
      assert.equal(next(before.google, { text: 'す' }), before.google)
      assert.equal(next(before.google, { text: '焼肉' }), null)
      assert.equal(next(null), null)
    })
    it('店データが 1 件以上なら、その店データ', () => {
      const found = [{ ...shop, shopDataId: '2' }]
      for (const from of [before.shops, before.google, null]) {
        assert.deepEqual(next(from, { search: answer('すしや', found) }), { kind: 'shops', shops: found })
      }
      assert.equal(next(before.shops, { search: answer('すしや', shops) }), before.shops)
    })
    it('店データが失敗なら無し', () => {
      for (const from of [before.shops, before.google, null]) {
        assert.equal(next(from, { search: refusal('すしや', 'failed') }), null)
      }
    })
    const opened = {
      '0 件': { search: answer('すしや', []) },
      consent_required: { search: refusal('すしや', 'consent_required') },
      'open が偽': { open: false },
    }
    for (const [label, input] of Object.entries(opened)) {
      it(`Google がまだ(${label})なら、続きの Google だけ残す`, () => {
        assert.equal(next(before.google, input), before.google)
        assert.equal(next({ ...before.google, text: '焼肉' }, input), null)
        assert.equal(next(before.shops, input), null)
        assert.equal(next(null, input), null)
      })
      it(`Google の答え(${label})`, () => {
        const found = [{ placeId: 'g2' }]
        for (const from of [before.shops, before.google, null]) {
          const shown = next(from, { ...input, google: found })
          assert.deepEqual(shown, { kind: 'google', text: 'すしや', items: found })
          assert.equal(next(shown, { ...input, google: found }), shown)
          assert.equal(next(from, { ...input, google: [] }), null)
          assert.equal(next(from, { ...input, google: 'failed' }), null)
        }
      })
    }
    it('最少の字数より短い時は無し。変換中は残す', () => {
      const input = { open: false, text: 'す' }
      assert.equal(next(before.google, input), null)
      assert.equal(next(before.google, { ...input, composing: true }), before.google)
    })
  })
})

it('T-6 変換のキーと、字数の上限', () => {
  assert.equal(isImeKey({ isComposing: true, keyCode: 27 }), true)
  assert.equal(isImeKey({ isComposing: false, keyCode: 229 }), true)
  assert.equal(isImeKey({ isComposing: false, keyCode: 27 }), false)
  const text = 'あ'.repeat(99) + '🍣🍜'
  assert.equal(limitName(text), 'あ'.repeat(99) + '🍣')
  assert.equal(limitName('すし'), 'すし')
})

it('T-7 保存の返事の扱い', () => {
  assert.equal(saveOutcome({ ok: true, id: 'a', mode: 'created' }, false), 'saved')
  assert.equal(saveOutcome({ ok: true, id: 'a', mode: 'exists' }, true), 'saved')
  assert.equal(saveOutcome({ ok: false, reason: 'already_saved', id: 'a' }, false), 'saved')
  assert.equal(saveOutcome({ ok: false, reason: 'already_saved', id: 'a' }, true), 'kept')
  assert.equal(saveOutcome({ ok: false, reason: 'unauthenticated' }, false), 'login')
  assert.equal(saveOutcome({ ok: false, reason: 'consent_required' }, false), 'consent')
  for (const reason of ['invalid_input', 'shop_not_found', 'place_not_found', 'failed']) {
    assert.equal(saveOutcome({ ok: false, reason }, false), 'failed', reason)
  }
})

it('T-10 控えは外枠ごとに分かれる', () => {
  const [first, second] = [{}, {}]
  const input = { shopName: 'すしや', status: 'want_to_go', listIds: [] }
  const a = sessionOf(first)
  assert.equal(sessionOf(first), a)
  markConsented(a)
  const saveId = saveIdFor(a, input)
  assert.equal(saveIdFor(a, { ...input, listIds: ['x'] }), saveId)
  const b = sessionOf(second)
  assert.equal(hasConsented(a), true)
  assert.equal(hasConsented(b), false)
  const other = saveIdFor(b, input)
  assert.notEqual(other, saveId)
  forgetSave(b, saveId)
  assert.equal(saveIdFor(b, input), other)
  forgetSave(b, other)
  assert.equal(saveIdFor(a, input), saveId)
  assert.notEqual(saveIdFor(b, input), other)
})

describe('保存の前の詳細の字', () => {
  const context = { listIds: ['11111111-1111-4111-8111-111111111111'], status: 'want_to_go' }
  const written = { shopName: 'ためしの店', area: 'ためし町' }
  const drafts = {
    shop: draftFromShop(
      { shopDataId: '1', shopName: 'ためしの店', genre: 'ためし', area: 'ためし町', position: { lat: 35, lng: 139 } },
      context,
    ),
    google: draftFromGoogle('ChIJtameshi0000000000000000', written, context),
    raw: draftFromText(written, context),
  }
  const limits = {
    shopName: SHOP_NAME_MAX_LENGTH,
    genre: GENRE_MAX_LENGTH,
    area: AREA_MAX_LENGTH,
    memo: MEMO_MAX_LENGTH,
    sourceText: SOURCE_TEXT_MAX_LENGTH,
  }
  const inputOf = (draft, editor) => saveInputFromDraft(draft, draftEdits(editor.changes()))

  for (const [kind, draft] of Object.entries(drafts)) {
    it(`T-10 どんな字を入れても、受け口が受ける形になる(${kind})`, () => {
      const typings = {
        見えない字: () => ' 新\u200Bし\u202Eい\uFEFF店 ',
        タブ: () => '\t新しい\t店\t',
        改行: () => '\n新しい\r\n店\u2028',
        前後の空白: () => ' \u3000新しい店\u3000 ',
        上限を越える字: (max) => '🍣'.repeat(max + 1),
      }
      for (const [label, typing] of Object.entries(typings)) {
        for (const leave of [false, true]) {
          const editor = createDraftEditor(draft)
          for (const [key, max] of Object.entries(limits)) {
            editor.setText(key, typing(max))
            if (leave) editor.commit({ [key]: editor.snapshot().text[key] })
          }
          const input = inputOf(draft, editor)
          const parsed = saveMemoShopInputSchema.safeParse(input)
          assert.ok(parsed.success, `${label}: ${parsed.error?.message}`)
          for (const key of Object.keys(limits)) assert.ok(input[key].length > 0, `${label}: ${key}`)
          for (const key of ['shopName', 'genre', 'area']) {
            assert.doesNotMatch(input[key], /[\t\u200B\u202E\uFEFF]/, `${label}: ${key}`)
          }
        }
      }
    })

    it(`T-11 中身が同じなら、書き直しも送る番号も替わらない(${kind})`, () => {
      const session = sessionOf({})
      const editor = createDraftEditor(draft)
      const saveId = saveIdFor(session, inputOf(draft, editor))
      const unchanged = (label) => {
        assert.deepEqual(draftEdits(editor.changes()), {}, label)
        assert.equal(saveIdFor(session, inputOf(draft, editor)), saveId, label)
      }
      const { text } = editor.snapshot()
      for (const key of Object.keys(limits)) {
        editor.setText(key, `${text[key]} \u3000`)
        unchanged(`${key} に空白を足す`)
        editor.setText(key, `${text[key]}字`)
        assert.deepEqual(Object.keys(draftEdits(editor.changes())), [key])
        editor.setText(key, text[key])
        unchanged(`${key} を元に戻す`)
      }
      for (const name of ['', ' \u3000']) {
        editor.setText('shopName', name)
        unchanged('名前を空にする')
      }
      editor.commit({ shopName: '' })
      assert.equal(editor.snapshot().text.shopName, draft.shopName)
      unchanged('空のまま欄を離れる')
      editor.pickStatus('not_again')
      assert.deepEqual(draftEdits(editor.changes()), {}, '状態は下書きの側に入れる')
    })
  }

  it('同意が要る項目を書き直したかを見分ける', () => {
    assert.equal(editsShopFields({}), false)
    assert.equal(editsShopFields({ memo: 'めも' }), false)
    assert.equal(editsShopFields({ area: 'ためし町' }), true)
    assert.equal(editsShopFields({ genre: null }), true)
  })

  it('T-11 名前の無い下書きは、空のまま離れても空で、書き直しに入れない', () => {
    const editor = createDraftEditor({ ...drafts.google, shopName: '' })
    editor.commit({ shopName: ' ' })
    assert.equal(editor.snapshot().text.shopName, '')
    assert.deepEqual(draftEdits(editor.changes()), {})
  })
})
