// W-2・W-7・W-8: ピンの色の設定の配線(ソースの文字列で照らす)。実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const app = '../../app/'
const drawer = read(`${app}account/drawer.tsx`)
const action = read(`${app}account/pin-settings-actions.ts`)
const picker = read(`${app}_ui/swatch-picker.tsx`)
const editor = read(`${app}lists/list-editor-sheet.tsx`)
const dialog = read(`${app}account/display-settings-dialog.tsx`)
const pages = {
  map: read(`${app}(app)/map/page.tsx`),
  saved: read(`${app}(app)/saved/page.tsx`),
  lists: read(`${app}(app)/lists/page.tsx`),
  places: read(`${app}(app)/places/[id]/page.tsx`),
}

describe('W-2 設定の入口・読み・書込の配線', () => {
  it('drawer.tsx は「表示の設定」の行を pinOpen の条件の中にだけ置く', () => {
    assert.ok(drawer.includes('const { pinOpen } = usePinSettings()'))
    const rows = [...drawer.matchAll(/t\('itemDisplay'\)/g)]
    assert.equal(rows.length, 1)
    const open = drawer.indexOf('{pinOpen && (')
    assert.ok(open > 0 && open < rows[0].index)
    // 条件の中の最初の閉じ `)}` の前に行がある(条件の外にもう 1 つ置いていない)
    assert.ok(drawer.indexOf('\n          )}\n', open) > rows[0].index)
    assert.ok(drawer.includes("setDialog('display')"))
  })
  it('「表示の設定」は「ユーザー名変更」のすぐ下', () => {
    assert.ok(drawer.indexOf("t('itemUsername')") < drawer.indexOf("t('itemDisplay')"))
    assert.ok(drawer.indexOf("t('itemDisplay')") < drawer.indexOf("t('itemAddHome')"))
  })
  for (const [name, source] of Object.entries(pages)) {
    it(`${name} の page が readPinSettings を読み、PinSettingsProvider で画面へ渡す`, () => {
      assert.ok(source.includes("import { readPinSettings } from '@/lib/pin-settings/read'"))
      assert.ok(source.includes('await readPinSettings(supabase)'))
      assert.ok(source.includes('<PinSettingsProvider value={pinSettings}>'))
    })
  }
  it('pin-settings-actions.ts は /memo・/map・/saved・/lists・/places/[id] の 5 つを revalidatePath する', () => {
    assert.ok(action.includes("revalidatePath('/memo')"))
    assert.ok(action.includes("revalidatePath('/map')"))
    assert.ok(action.includes("revalidatePath('/saved')"))
    assert.ok(action.includes("revalidatePath('/lists')"))
    assert.ok(action.includes("revalidatePath('/places/[id]', 'page')"))
  })
  it('書込は shared の Zod → getVerifiedUser() → 本人の client の upsert。利用者の ID は検証済みの sub だけ', () => {
    assert.ok(action.indexOf('pinSettingsInputSchema.safeParse') < action.indexOf('await getVerifiedUser()'))
    assert.ok(action.indexOf('await getVerifiedUser()') < action.indexOf('createUserSupabase()'))
    assert.ok(action.includes('user_id: user.id'))
    assert.ok(action.includes("onConflict: 'user_id'"))
    assert.ok(!action.includes('createAdminSupabase'))
  })
  it('「既定の色に戻す」は見ている側だけ null にする(書くのは更新する)', () => {
    assert.ok(dialog.includes('savePinSettings({ wantToGoColor: wantColor, visitAgainColor: againColor, listMode: mode })'))
    assert.ok(dialog.includes('setColor[target](null)'))
    assert.ok(!dialog.includes('setWantColor(null)'))
    assert.ok(!dialog.includes('setAgainColor(null)'))
  })
  it('押せないのは処理中か見ている側が既定の時(薄さも同じ式)', () => {
    assert.ok(dialog.includes('const resetDisabled = pending || colors[target] === null'))
    assert.ok(dialog.includes('disabled={resetDisabled}'))
    assert.ok(dialog.includes('opacity: resetDisabled ? 0.5 : 1'))
  })
})

/** `apps/web/src` の `.ts`・`.tsx` のうち `/test/` の下を除いた物のパスとソース。 */
function webSources() {
  const root = new URL('../../', import.meta.url).pathname
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(path)
      } else if (/\.tsx?$/.test(entry.name) && !path.includes('/test/')) {
        out.push([path, readFileSync(path, 'utf8')])
      }
    }
  }
  walk(root)
  return out
}

describe('W-7 色は見本から選ぶ(OS・ブラウザの色の画面を使わない)', () => {
  const sources = webSources()
  it('apps/web/src に type="color" と /color-field\' の import が 0 件', () => {
    assert.ok(sources.length > 50)
    for (const [path, src] of sources) {
      assert.ok(!src.includes('type="color"'), `${path} に type="color"`)
      assert.ok(!src.includes("/color-field'"), `${path} が color-field を import`)
    }
  })
  it('_ui/color-field.tsx が無い', () => {
    assert.equal(existsSync(new URL(`${app}_ui/color-field.tsx`, import.meta.url)), false)
  })
  it('swatch-picker.tsx は PIN_SWATCHES を import し、role="radiogroup"・aria-checked を持つ', () => {
    assert.match(picker, /import \{[^}]*PIN_SWATCHES[^}]*\} from '@harema\/shared\/pin-colors'/)
    assert.ok(picker.includes('role="radiogroup"'))
    assert.ok(picker.includes('role="radio"'))
    assert.ok(picker.includes('aria-checked'))
  })
  it('丸の格子: PIN_SWATCH_COLUMNS・swatchCheckInk・isSwatch を import し、<ColorDot を size={32} で使い、44 の押す所を持つ', () => {
    assert.match(picker, /import \{[^}]*PIN_SWATCH_COLUMNS[^}]*\} from '@harema\/shared\/pin-colors'/)
    assert.match(picker, /import \{[^}]*swatchCheckInk[^}]*\} from '@harema\/shared\/pin-colors'/)
    assert.match(picker, /import \{[^}]*isSwatch[^}]*\} from '@harema\/shared\/pin-colors'/)
    assert.equal([...picker.matchAll(/<ColorDot /g)].length, 1)
    assert.ok(picker.includes('<ColorDot color={color} size={32} />'))
    assert.ok(picker.includes('const CELL = 44'))
  })
  it('名前は画面に字として出さず、読み上げ(aria-label)だけ。札の値が 0 件', () => {
    assert.ok(!/>\s*\{name\}\s*</.test(picker))
    assert.equal([...picker.matchAll(/aria-label=\{name\}/g)].length, 1)
    assert.ok(!picker.includes('radius-chip'))
    assert.ok(!picker.includes("'5px 12px'"))
  })
})

describe('W-8 見本の部品を 3 か所で使う', () => {
  it('display-settings-dialog.tsx は SwatchPicker を 1 回(Q7 の案 S: 切り替えで 2 色を替える)・storedBase を使う', () => {
    assert.equal([...dialog.matchAll(/<SwatchPicker/g)].length, 1)
    assert.equal([...dialog.matchAll(/storedBase\(target/g)].length, 1)
    assert.ok(dialog.includes('setColor[target](storedBase(target, picked))'))
    assert.ok(dialog.includes('want_to_go: setWantColor') && dialog.includes('visit_again: setAgainColor'))
  })
  it('list-editor-sheet.tsx は SwatchPicker を 1 回使い、FALLBACK_COLOR と LIST_COLOR_INITIAL が 0 件', () => {
    assert.equal([...editor.matchAll(/<SwatchPicker/g)].length, 1)
    assert.ok(!editor.includes('FALLBACK_COLOR'))
    assert.ok(!editor.includes('LIST_COLOR_INITIAL'))
  })
  it('Q6 の案 Q: 新しく作る時だけ、色のモードで color が null の間は保存を押せない(canSave の式)', () => {
    assert.match(editor, /const canSave =\s*listNameSchema\.safeParse\(name\)\.success && iconValid && !\(!list && colorMode && color === null\)/)
    assert.ok(editor.includes('disabled={busy || !canSave}'))
  })
  it('見本の色の並び(\'#RRGGBB の列)を apps/web/src に書かない(shared の PIN_SWATCHES だけ)', () => {
    for (const [path, src] of webSources()) {
      assert.ok(!/\['#[0-9A-Fa-f]{6}'/.test(src), `${path} に色の並び`)
    }
  })
})

describe('W-11 切り替え(Q7 の案 S): 「リストの分け方」と「ピンの色」が同じ部品', () => {
  it('function Segmented が 1 つあり <Segmented を 2 回使う', () => {
    assert.equal([...dialog.matchAll(/function Segmented/g)].length, 1)
    assert.equal([...dialog.matchAll(/<Segmented/g)].length, 2)
  })
  it('切り替えの値(var(--segment-track)・var(--segment-selected)・\'9px 0\'・--segment-selected-shadow)は、ファイルに各 1 回だけ', () => {
    assert.equal([...dialog.matchAll(/var\(--segment-track\)/g)].length, 1)
    assert.equal([...dialog.matchAll(/var\(--segment-selected\)/g)].length, 1)
    assert.equal([...dialog.matchAll(/var\(--bg-sunken\)/g)].length, 0)
    assert.equal([...dialog.matchAll(/'9px 0'/g)].length, 1)
    assert.equal([...dialog.matchAll(/--segment-selected-shadow/g)].length, 1)
  })
  it('ピンの切り替えの項目に <Pin と kind: \'basic\' がある', () => {
    assert.ok(dialog.includes('<Pin status={status} mark={{ kind: \'basic\' }} base={base} />'))
  })
  it('target は画面の中の state で、savePinSettings に渡さない(引数は 3 つのまま)', () => {
    assert.ok(dialog.includes("useState<PinStatus>('want_to_go')"))
    assert.ok(dialog.includes('savePinSettings({ wantToGoColor: wantColor, visitAgainColor: againColor, listMode: mode })'))
    assert.ok(!/savePinSettings\([^)]*target/.test(dialog))
  })
})

describe('W-12 ダイアログの幅', () => {
  const files = [
    `${app}account/display-settings-dialog.tsx`,
    `${app}account/username-dialog.tsx`,
    `${app}map/consent-notice-dialog.tsx`,
    `${app}account/withdraw-dialog.tsx`,
  ]
  it('表示の設定・ユーザー名変更・お知らせ・退会のダイアログは left/right 24・maxWidth 354・marginInline auto', () => {
    for (const file of files) {
      const source = read(file)
      const role = source.search(/role="(alert)?dialog"/)
      assert.ok(role >= 0, `${file} に role="dialog" か role="alertdialog" が無い`)
      const start = source.indexOf('style={{', role)
      const end = source.indexOf('}}', start)
      assert.ok(start >= 0 && end > start, `${file} の role の要素に style が無い`)
      const style = source.slice(start, end)
      for (const value of ['left: 24,', 'right: 24,', 'maxWidth: 354,', "marginInline: 'auto',"]) {
        assert.ok(style.includes(value), `${file} の role の要素の style に ${value} が無い`)
      }
    }
  })
})

describe('W-14 暗い外観の切り替え(案 2)', () => {
  const sheet = read(`${app}map/save-sheet.tsx`)
  const css = read(`${app}globals.css`)
  it('保存のシートの状態の切り替えは var(--segment-track) と var(--segment-selected) を 1 回ずつ使い、var(--bg-sunken) を使わない', () => {
    assert.equal([...sheet.matchAll(/var\(--segment-track\)/g)].length, 1)
    assert.equal([...sheet.matchAll(/var\(--segment-selected\)/g)].length, 1)
    assert.equal([...sheet.matchAll(/var\(--bg-sunken\)/g)].length, 0)
  })
  it('言語の切り替え .qs-lsw-seg の溝と選んだ側は --segment-track と --segment-selected', () => {
    const lines = css.split('\n')
    const track = lines.filter((line) => line.startsWith('.qs-lsw-seg {'))
    const selected = lines.filter((line) => line.startsWith(".qs-lsw-seg :is(button[aria-pressed='true'], [aria-current='true'])"))
    assert.equal(track.length, 1)
    assert.equal(selected.length, 1)
    assert.ok(track[0].includes('background: var(--segment-track)'))
    assert.ok(selected[0].includes('background: var(--segment-selected)'))
  })
})
