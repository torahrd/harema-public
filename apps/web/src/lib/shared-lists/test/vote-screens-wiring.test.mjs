// W-7 の配線(ソースの文字を読む検査。画面の描画そのものは W-7 の Playwright と `commands.screen`): 投票の画面(見る画面・ニックネームのシート・
// 店を選ぶ形・確認のモーダル・知らせ)が、承認済みの形(V-6-1〜V-6-7・V-6-w)と決定(ブラウザに何も書かない・上限でも変更と取り消しはできる)のとおりに
// つながっていること。
// 守る物: (1) 画面が読む辞書の鍵が全部ある(工程 6a で削った鍵 `notice.voteLimit`・`notice.voteFailed`・`view.voted`・`view.cookieNote` を読まない)
// (2) 知らせの変種と文の対応 (3) 投票の流れの配線(押せる・押せない・閉じ方)。
// 実行: `pnpm --filter web test`
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { en, ja } from '@harema/shared/i18n'

const SRC = fileURLToPath(new URL('../../../', import.meta.url))
const read = (path) => readFileSync(`${SRC}${path}`, 'utf8')
const strip = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'test') continue
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

/** 画面のファイル(投票・作る・詳細・見る)。辞書の鍵を読む所。 */
const SCREEN_FILES = [
  ...walk(join(SRC, 'app/shared-list')),
  ...walk(join(SRC, 'app/lists/shared')),
  ...walk(join(SRC, 'app/(app)/s')),
  ...walk(join(SRC, 'app/(app)/lists/shared')),
]

/** `useTranslations('ns')` の変数と名前空間、その変数で呼ぶ文字の鍵(1 つ目の引数が文字、または `条件 ? '鍵' : '鍵'`)を集める。 */
function usedKeys(source) {
  const code = strip(source)
  const found = []
  for (const m of code.matchAll(/const\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*'([^']+)'\s*\)/g)) {
    const [, variable, namespace] = m
    for (const call of code.matchAll(new RegExp(`(?<![\\w.])${variable}(?:\\.raw|\\.rich)?\\(\\s*([^)]*?)(?:,|\\)|$)`, 'gm'))) {
      const arg = call[1] ?? ''
      // `'鍵'` か `条件 ? '鍵' : '鍵'`(条件の中の文字は鍵ではない)。
      const keys = arg.includes('?') ? arg.slice(arg.indexOf('?')) : arg
      for (const literal of keys.matchAll(/'([\w.]+)'/g)) found.push({ namespace, key: literal[1] })
    }
  }
  return found
}

function lookup(dictionary, path) {
  let node = dictionary
  for (const part of path.split('.')) {
    if (node === null || typeof node !== 'object' || !(part in node)) return undefined
    node = node[part]
  }
  return node
}

describe('画面が読む辞書の鍵は全部ある・削った鍵を読まない', () => {
  it('対象のファイルを見つけている', () => {
    const names = SCREEN_FILES.map((f) => f.slice(SRC.length))
    for (const name of [
      'app/shared-list/view-screen.tsx',
      'app/shared-list/vote-sheet.tsx',
      'app/shared-list/vote-select-bar.tsx',
      'app/shared-list/vote-dialogs.tsx',
      'app/shared-list/shared-toast.tsx',
      'app/lists/shared/create-sheet.tsx',
      'app/lists/shared/shared-detail-screen.tsx',
    ]) {
      assert.ok(names.includes(name), name)
    }
  })

  it('読む鍵(`useTranslations` の変数 + 文字の鍵)が ja と en の両方にある', () => {
    let count = 0
    for (const file of SCREEN_FILES) {
      for (const { namespace, key } of usedKeys(readFileSync(file, 'utf8'))) {
        count += 1
        for (const [label, dictionary] of [['ja', ja], ['en', en]]) {
          assert.notEqual(lookup(dictionary, `${namespace}.${key}`), undefined, `${file.slice(SRC.length)}: ${namespace}.${key} が ${label} に無い`)
        }
      }
    }
    assert.ok(count > 60, `見つけた鍵が少なすぎる(${count})。検査の読み取りが外れている`)
  })

  it('工程 6a で削った 4 つの鍵(`notice.voteLimit`・`notice.voteFailed`・`view.voted`・`view.cookieNote`)を、アプリのどのファイルも読まない', () => {
    const all = walk(join(SRC, 'app')).concat(walk(join(SRC, 'lib')))
    for (const file of all) {
      const code = strip(readFileSync(file, 'utf8'))
      assert.doesNotMatch(code, /['"`.]notice\.vote(Limit|Failed)\b|\bnotice\.vote(Limit|Failed)\b/, file)
      assert.doesNotMatch(code, /sharedList\.view\.(voted|cookieNote)\b|\(\s*'view\.(voted|cookieNote)'/, file)
    }
    assert.equal(lookup(ja, 'web.sharedList.notice.voteLimit'), undefined)
    assert.equal(lookup(ja, 'web.sharedList.notice.voteFailed'), undefined)
    assert.equal(lookup(ja, 'web.sharedList.view.voted'), undefined)
    assert.equal(lookup(ja, 'web.sharedList.view.cookieNote'), undefined)
  })
})

describe('知らせ(shared-toast.tsx): 変種と文の対応', () => {
  const toast = read('app/shared-list/shared-toast.tsx')
  const union = toast.slice(toast.indexOf('export type SharedToastVariant'), toast.indexOf('/** 知らせの変種か'))
  // `{ kind: 'shared-imported'; ... }` は object の変種(`typeof variant === 'object'` の枝)なので case を持たない。
  const variants = [...union.matchAll(/'(shared-[\w-]+)'/g)].map((m) => m[1]).filter((variant) => variant !== 'shared-imported')
  const body = strip(toast)
  const caseOf = (variant) => {
    const start = body.indexOf(`case '${variant}':`)
    assert.notEqual(start, -1, `${variant} の case が無い`)
    return body.slice(start, body.indexOf('break', start))
  }

  it('変種の全部に case がある', () => {
    assert.ok(variants.length >= 15)
    for (const variant of variants) caseOf(variant)
  })

  it('投票の知らせ 5 つは投票の鍵を読む(成功 3 つ・上限の短い知らせ・失敗は 1 文で 2 行目なし)', () => {
    assert.match(caseOf('shared-voted'), /error: false, body: t\('vote\.voted'\), tail: ''/)
    assert.match(caseOf('shared-vote-changed'), /error: false, body: t\('vote\.changed'\), tail: ''/)
    assert.match(caseOf('shared-vote-cancelled'), /error: false, body: t\('vote\.cancelled'\), tail: ''/)
    assert.match(caseOf('shared-vote-limit'), /error: true, body: t\('vote\.fullToast'\), tail: ''/)
    assert.match(caseOf('shared-vote-failed'), /error: true, body: t\('vote\.failed'\), tail: ''/)
  })

  it('見られなくなった時の知らせは投票・まとめて保存で同じ文(`notice.gone`)', () => {
    assert.match(caseOf('shared-gone'), /t\('notice\.gone'\)/)
  })
})

describe('投票の流れの配線', () => {
  const view = read('app/shared-list/view-screen.tsx')
  const sheet = read('app/shared-list/vote-sheet.tsx')
  const bar = read('app/shared-list/vote-select-bar.tsx')
  const dialogs = read('app/shared-list/vote-dialogs.tsx')
  const confirm = read('app/lists/shared/confirm-dialog.tsx')

  it('投票のボタンはリストに 1 つ。店ごとの札(vote-button.tsx)・押すと色が付く形・Cookie の文は無い', () => {
    assert.equal((view.match(/data-testid="vote-open"/g) ?? []).length, 1)
    assert.doesNotMatch(view, /VoteButton|vote-button|cookie-note|cookieNote|initialVoted/)
    assert.equal(readdirSync(join(SRC, 'app/shared-list')).includes('vote-button.tsx'), false)
  })

  it('店を選ぶ間は、頭の「投票する」と「まとめて保存する」を押せない(薄くする)', () => {
    assert.match(view, /data-testid="vote-open"[\s\S]{0,80}disabled=\{picking\}/)
    assert.match(view, /<ImportButton token=\{token\} onToast=\{show\} disabled=\{picking\} \/>/)
  })

  it('選ぶ印は丸(radio)・20px・文字の色。店の段のどこを押しても選び、リンクを開かない(`onClickCapture` で `preventDefault`)', () => {
    assert.match(view, /type="radio"/)
    assert.match(view, /width: 20, height: 20[\s\S]{0,40}accentColor: 'var\(--fg-1\)'/)
    assert.match(view, /onClickCapture[\s\S]{0,120}event\.preventDefault\(\)[\s\S]{0,60}select\(place\.googlePlaceId\)/)
    assert.match(view, /background: 'var\(--bg-sunken\)', padding: '12px 0 16px', margin: '-12px 0 -16px'/)
    assert.match(view, /background: selected \? 'var\(--bg\)' : 'var\(--bg-sunken\)'/)
  })

  it('帯: 「投票する」は選ぶまでと送っている間は押せない。投票先の変更は今の投票先と違う店を選ぶまで押せない', () => {
    assert.match(view, /canConfirm=\{selectedPlace !== undefined && selectedPlace\.googlePlaceId !== pick\.current\}/)
    assert.match(bar, /const enabled = canConfirm && !busy/)
    assert.match(bar, /padding: '12px 20px 14px'/)
    assert.match(bar, /borderTop: '1px solid var\(--border\)'/)
    assert.match(view, /vote\(pick\.mode === 'cast' \? 'pickHint' : 'changeHint'\)/)
  })

  it('変更の時だけ確認のモーダル(右の字は赤にしない)。取り消しのモーダルは赤(削除と同じ)', () => {
    assert.match(view, /pick\.mode === 'change'\) setChangeConfirmOpen\(true\)/)
    assert.match(dialogs, /export function VoteChangeDialog[\s\S]*danger=\{false\}/)
    const cancelDialog = dialogs.slice(dialogs.indexOf('export function VoteCancelDialog'))
    assert.doesNotMatch(cancelDialog, /danger=\{false\}/)
    assert.match(confirm, /danger = true/)
    assert.match(confirm, /danger \? \{ color: 'var\(--akane-text\)' \} : null/)
  })

  it('モーダルの「キャンセル」は何も変えずに終わる(選ぶ形・シートごと閉じる)', () => {
    assert.match(view, /onCancel=\{endPick\}/)
    assert.match(sheet, /onCancel=\{\(\) => \{\s*setCancelOpen\(false\)\s*api\.close\(\)/)
  })

  it('ニックネームのシート: 欄は切りの関数を通す・補足は辞書の配列を行ごと・「次へ」は検査を通る間だけ・Enter(変換中を除く)で進む', () => {
    assert.match(sheet, /clipSharedListNicknameInput\(next\)/)
    assert.match(sheet, /asLines\(t\.raw\('nicknameHelp'\)\)/)
    assert.match(sheet, /sharedListNicknameSchema\.safeParse\(value\)/)
    assert.match(sheet, /const canNext = parsed\.success && !busy/)
    assert.match(sheet, /event\.key === 'Enter' && !event\.nativeEvent\.isComposing/)
  })

  it('前に投票した名前: 店が 1 つなら「投票先を変更する」を出さない・名前を入れ直すと知らせが消えて「次へ」に戻る', () => {
    assert.match(sheet, /const canChange = positions\.length >= 2/)
    assert.match(sheet, /\{canChange && \(/)
    assert.match(sheet, /if \(used !== null\) setUsed\(null\)/)
    assert.match(sheet, /t\('used', \{ name: used\.nickname, n: used\.number \}\)/)
  })

  it('上限: 「次へ」の `full` はボタンの上の文・押した時の `limit` は短い知らせで選ぶ形を閉じる(変更と取り消しは上限でも通る)', () => {
    assert.match(sheet, /error === 'full' \? t\('full'\) : t\('failed'\)/)
    assert.match(view, /result\.reason === 'limit'[\s\S]{0,300}show\('shared-vote-limit'\)[\s\S]{0,60}endPick\(\)/)
    // 変更・取り消しの呼び出しは、上限の分岐が要らない(DB が上限を見るのは新しい名前の cast だけ)。
    assert.doesNotMatch(sheet, /shared-vote-limit/)
  })

  it('失敗の文は投票の画面では 1 文(`vote.failed`)・見られなくなったら `notice.gone`', () => {
    assert.match(view, /show\('shared-vote-failed'\)/)
    assert.match(view, /result\.reason === 'gone'[\s\S]{0,60}show\('shared-gone'\)/)
    assert.match(sheet, /toast: 'shared-gone'/)
  })

  it('書き込みが通ったら知らせを出して `router.refresh()` で読み直す。通った時だけ(変更・取り消し・投票)', () => {
    assert.match(view, /show\(pick\.mode === 'cast' \? 'shared-voted' : 'shared-vote-changed'\)[\s\S]{0,60}endPick\(\)[\s\S]{0,40}router\.refresh\(\)/)
    assert.match(sheet, /toast: 'shared-vote-cancelled', refresh: true/)
    assert.match(view, /if \(result\.refresh\) router\.refresh\(\)/)
  })

  it('投票はブラウザに何も書かない(名前は state だけ)。Server Action 以外で DB に行かない', () => {
    for (const code of [view, sheet, bar, dialogs]) {
      assert.doesNotMatch(strip(code), /localStorage|sessionStorage|indexedDB|document\.cookie|supabase/)
    }
    assert.match(sheet, /import \{ checkVoteNickname, voteSharedList \} from '\.\/actions'/)
    assert.match(view, /import \{ voteSharedList \} from '\.\/actions'/)
  })

  it('下から出るシートと確認のモーダルは、ビューポートに固定した層の中に置く', () => {
    assert.match(view, /data-testid="vote-layer" style=\{\{ position: 'fixed', inset: 0, zIndex: Z_VOTE_LAYER \}\}/)
  })
})

describe('店の印の照らし(#388): 開いたままの画面から、入れ替わった店に票が入らない', () => {
  const view = read('app/shared-list/view-screen.tsx')
  const page = read('app/(app)/s/[token]/page.tsx')
  const deps = strip(read('lib/shared-lists/share-deps.ts'))

  it('画面は位置と一緒に、画面に出していた店の印を送る', () => {
    assert.match(view, /position: selectedPlace\.position,\s*googlePlaceId: selectedPlace\.googlePlaceId,/)
  })

  it('page.tsx は店ごとの印(`googlePlaceId: place.googlePlaceId`)を画面に渡す', () => {
    assert.match(page, /googlePlaceId: place\.googlePlaceId,/)
    assert.match(view, /googlePlaceId: string\n/)
  })

  it('選んだ店・今の投票先は、位置でなく店の印で持つ(読み直しの後も同じ店が選ばれたまま・無ければどれも選ばれない)', () => {
    assert.match(view, /type PickState = \{ mode: 'cast' \| 'change'; nickname: string; current: string \| null; selected: string \| null \}/)
    assert.match(view, /const selectedPlace = pick === null \? undefined : places\.find\(\(place\) => place\.googlePlaceId === pick\.selected\)/)
    assert.match(view, /const selected = picking && selectedPlace\?\.googlePlaceId === place\.googlePlaceId/)
    assert.match(view, /places\.find\(\(place\) => place\.position === currentPosition\)\?\.googlePlaceId \?\? null/)
    // 位置で選ぶ古い形は残さない
    assert.doesNotMatch(strip(view), /pick\.selected === place\.position|select\(place\.position\)|position: pick\.selected/)
  })

  it('stale: 承認済みの失敗の知らせ(`shared-vote-failed`)を出し、確認のモーダルを閉じ、`router.refresh()` で読み直す。店を選ぶ形は閉じない', () => {
    const start = view.indexOf("result.reason === 'stale'")
    assert.notEqual(start, -1, 'stale の分かれ道が無い')
    const branch = view.slice(start, view.indexOf('return', start))
    assert.match(branch, /show\('shared-vote-failed'\)/)
    assert.match(branch, /setChangeConfirmOpen\(false\)/)
    assert.match(branch, /router\.refresh\(\)/)
    assert.doesNotMatch(branch, /endPick\(\)/)
  })

  it('share-deps: cast・change は `p_google_place_id` つきの引数で rpc を呼び、cancel の呼び出しには印も位置も無い', () => {
    const start = deps.indexOf("vote: async ({ token, nickname, action, position, googlePlaceId })")
    assert.notEqual(start, -1, 'vote の依存が見つからない')
    const body = deps.slice(start, deps.indexOf('const outcome', start))
    const cancelCall = body.slice(body.indexOf('? await anon'), body.indexOf(': await anon'))
    const castCall = body.slice(body.indexOf(': await anon'))
    assert.match(cancelCall, /\.rpc\('shared_list_vote', \{ p_token: token, p_nickname: nickname, p_action: action \}\)/)
    assert.doesNotMatch(cancelCall, /p_google_place_id|p_position/)
    assert.match(castCall, /\.rpc\('shared_list_vote', \{[^}]*p_position: position,[^}]*p_google_place_id: googlePlaceId,?\s*\}\)/)
    assert.match(deps, /'place_changed',\n\]/)
  })
})

describe('投票者の行', () => {
  const line = read('app/shared-list/voters-line.tsx')
  it('名前は 1 つずつ bdi・区切りは `lists.nameSeparator`・辞書の文 `view.voters` を使う', () => {
    assert.match(line, /<bdi>\{name\}<\/bdi>/)
    assert.match(line, /lists\('nameSeparator'\)/)
    assert.match(line, /t\.raw\('view\.voters'\)/)
    assert.equal(ja.web.sharedList.view.voters, '投票者: {names}')
  })
})
