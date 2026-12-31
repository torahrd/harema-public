// 一時リストを URL で開く道と、お知らせを先に出すかの判定(draft-flow.ts。下書きの店の決まりは shared の memo/temp)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { TEMP_PARAM, TEMP_SEND, detailHref, needsConsentNotice, sendHref } from '../draft-flow.ts'

const SL = 'c0000000-0000-4000-8000-000000000009'

describe('一時リストを開く道', () => {
  it('開いた所は /memo?temp=<id>・下書きを持って来た時は /memo?temp=send', () => {
    assert.equal(TEMP_PARAM, 'temp')
    assert.equal(TEMP_SEND, 'send')
    assert.equal(detailHref(SL), `/memo?temp=${SL}`)
    assert.equal(sendHref(), '/memo?temp=send')
  })
})

describe('T-W7 お知らせ(同意の取り直し)を先に出すか', () => {
  it('保存していない店を含み・お知らせが要り・まだ同意していない時だけ出す', () => {
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: true, agreed: false }), true)
  })
  it('保存した店だけ・お知らせ不要(notice なし)・同意済みなら出さない(今のまま)', () => {
    assert.equal(needsConsentNotice({ hasUnsaved: false, noticeDue: true, agreed: false }), false)
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: false, agreed: false }), false)
    assert.equal(needsConsentNotice({ hasUnsaved: true, noticeDue: true, agreed: true }), false)
  })
})
