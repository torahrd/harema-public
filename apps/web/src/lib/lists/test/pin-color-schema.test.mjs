// S-6: 色の形(DB の CHECK と同じ式)・設定の読み・色の部品の戻りの整え方。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createListInputSchema,
  hexColorSchema,
  PIN_SETTINGS_CLOSED,
  pinSettingsInputSchema,
  readPinSettingsState,
  updateListInputSchema,
} from '../../../../../../packages/shared/validations/index.ts'

const ok = (v) => hexColorSchema.safeParse(v).success

describe('S-6 hexColorSchema(DB の CHECK ^#[0-9A-F]{6}$ と同じ例)', () => {
  it('#1D4063 を通す', () => assert.equal(ok('#1D4063'), true))
  it('#1d4063・#1D406・1D4063・#1D4063FF・red・空を拒む', () => {
    for (const v of ['#1d4063', '#1D406', '1D4063', '#1D4063FF', 'red', '', '#1D40631']) assert.equal(ok(v), false, v)
  })
})

describe('S-6 設定を書く入力・リストの入力', () => {
  it('pinSettingsInputSchema は 3 つ全部を要り、色は null(既定)を許し、利用者の ID を残さない', () => {
    const good = { wantToGoColor: '#1D4063', visitAgainColor: null, listMode: 'color' }
    assert.deepEqual(pinSettingsInputSchema.parse({ ...good, userId: 'x' }), good)
    assert.equal(pinSettingsInputSchema.safeParse({ wantToGoColor: '#1D4063', listMode: 'icon' }).success, false)
    assert.equal(pinSettingsInputSchema.safeParse({ ...good, listMode: 'both' }).success, false)
    assert.equal(pinSettingsInputSchema.safeParse({ ...good, wantToGoColor: '#1d4063' }).success, false)
  })
  it('createListInputSchema・updateListInputSchema は color(null 可)を受ける。update は name・icon・color のどれか 1 つ以上', () => {
    assert.equal(createListInputSchema.parse({ name: 'ラーメン', color: '#3F8F5F' }).color, '#3F8F5F')
    assert.equal(createListInputSchema.parse({ name: 'ラーメン', color: null }).color, null)
    assert.equal(createListInputSchema.safeParse({ name: 'ラーメン', color: 'red' }).success, false)
    const id = '11111111-1111-4111-8111-111111111111'
    assert.equal(updateListInputSchema.safeParse({ listId: id, color: '#3F8F5F' }).success, true)
    assert.equal(updateListInputSchema.safeParse({ listId: id, color: null }).success, true)
    assert.equal(updateListInputSchema.safeParse({ listId: id }).success, false)
  })
})

describe('S-6 readPinSettingsState', () => {
  const row = { pin_open: true, want_to_go_color: '#3F8F5F', visit_again_color: null, list_mode: 'color' }
  it('開いている行は値を返す', () => {
    assert.deepEqual(readPinSettingsState([row]), { pinOpen: true, wantToGoColor: '#3F8F5F', visitAgainColor: null, listMode: 'color' })
  })
  it('閉じている行は、値があっても既定(閉じた値)', () => {
    assert.deepEqual(readPinSettingsState([{ ...row, pin_open: false }]), PIN_SETTINGS_CLOSED)
  })
  it('形が違う・行が無い・失敗は閉じる側', () => {
    for (const bad of [null, undefined, [], {}, [{}], [{ ...row, list_mode: 'x' }], [{ ...row, want_to_go_color: 'red' }]]) {
      assert.deepEqual(readPinSettingsState(bad), PIN_SETTINGS_CLOSED)
    }
    assert.deepEqual(PIN_SETTINGS_CLOSED, { pinOpen: false, wantToGoColor: null, visitAgainColor: null, listMode: 'icon' })
  })
})
