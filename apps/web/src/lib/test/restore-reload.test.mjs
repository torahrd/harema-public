// ブラウザの控えから戻った時の読み直し(lib/restore-reload.ts・harema#484)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import { RESTORE_SCRIPT } from '../restore-reload.ts'
import { SESSION_CHANGED_KEY } from '../session-ended.ts'

/** script を走らせた後の頁(要る所だけの偽の DOM)。`reload` は回数を数えるだけ。 */
function page() {
  const listeners = []
  const styles = []
  const document = { createElement: (tag) => ({ tag }), head: { appendChild: (node) => styles.push(node) } }
  const state = { reloads: 0 }
  const window = {
    location: { reload: () => (state.reloads += 1) },
    addEventListener: (type, run) => listeners.push({ type, run }),
  }
  vm.runInNewContext(RESTORE_SCRIPT, { document, window })
  return {
    state,
    styles,
    fire: (type, event = {}) => {
      for (const one of [...listeners]) if (one.type === type) one.run(event)
    },
  }
}

describe('控えから戻った時の読み直し', () => {
  it('控えから戻ったら、body を隠して 1 回読み直す', () => {
    const { state, styles, fire } = page()
    fire('pageshow', { persisted: true })
    assert.deepEqual(styles, [{ tag: 'style', textContent: 'body{display:none!important}' }])
    assert.equal(state.reloads, 1)
  })
  it('控えからでなければ何もしない(その後の「戻る」でも)', () => {
    const { state, styles, fire } = page()
    fire('pageshow', { persisted: false })
    fire('popstate')
    assert.deepEqual(styles, [])
    assert.equal(state.reloads, 0)
  })
  it('読み直しが届く前の「戻る」で、もう 1 度読み直す', () => {
    const { state, fire } = page()
    fire('pageshow', { persisted: true })
    fire('popstate')
    assert.equal(state.reloads, 2)
  })
  it('ほかのタブで本人が替わったら、控えから戻った時と同じく、隠して読み直す(「戻る」でもう 1 度)', () => {
    const { state, styles, fire } = page()
    fire('storage', { key: SESSION_CHANGED_KEY, newValue: '1' })
    assert.deepEqual(styles, [{ tag: 'style', textContent: 'body{display:none!important}' }])
    assert.equal(state.reloads, 1)
    fire('popstate')
    assert.equal(state.reloads, 2)
  })
  it('合図を消した時・ほかの鍵・全部を消した時は、何もしない', () => {
    const { state, styles, fire } = page()
    fire('storage', { key: SESSION_CHANGED_KEY, newValue: null })
    fire('storage', { key: 'harema:look', newValue: 'dark' })
    fire('storage', { key: null, newValue: null })
    fire('popstate')
    assert.deepEqual([styles, state.reloads], [[], 0])
  })
  it('(app) の layout が、nonce を付けて画面の中身より前に置く', () => {
    const layout = readFileSync(new URL('../../app/(app)/layout.tsx', import.meta.url), 'utf8')
    assert.match(layout, /const nonce = await requestNonce\(\)/)
    assert.match(
      layout,
      /<script nonce=\{nonce\} dangerouslySetInnerHTML=\{\{ __html: RESTORE_SCRIPT \}\} \/>\s*<NextIntlClientProvider>/,
    )
  })
})
