// 投票の画面(受け取った人の一覧・1 店・ニックネームの窓・確かめの窓・知らせ)の配線(ソースの文字を読む検査。画面の描画そのものは `commands.screen`)。
// 決定(ブラウザに何も書かない・上限でも変更と取り消しはできる・店は行の id で指す)のとおりにつながっていること。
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

/** 画面のファイル(投票・作る・開いた所・受け取った人)。辞書の鍵を読む所。 */
const SCREEN_FILES = [
  ...walk(join(SRC, 'app/shared-list')),
  ...walk(join(SRC, 'app/memo/temp')),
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
      'app/shared-list/guest-list.tsx',
      'app/shared-list/guest-shop.tsx',
      'app/shared-list/vote-dialogs.tsx',
      'app/shared-list/shared-toast.tsx',
      'app/memo/temp/temp-send.tsx',
      'app/memo/temp/temp-open.tsx',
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
  const view = strip(read('app/shared-list/view-screen.tsx'))
  const list = strip(read('app/shared-list/guest-list.tsx'))
  const shop = strip(read('app/shared-list/guest-shop.tsx'))
  const sheet = strip(read('app/shared-list/vote-sheet.tsx'))
  const dialogs = strip(read('app/shared-list/vote-dialogs.tsx'))
  const deps = strip(read('lib/shared-lists/share-deps.ts'))

  it('丸は、店を開くボタンの外の別のボタン。印が付くのは、投票した店か、今投票しようとしている店だけ', () => {
    assert.match(list, /className="guest-check memo-press"[\s\S]*aria-pressed=\{checked\}/)
    assert.match(view, /checkedId=\{voted\?\.rowId \?\? target\?\.rowId \?\? null\}/)
  })
  it('丸を押した時: まだなら投票の窓・別の店なら変更の確かめ・投票した店なら何も出ない', () => {
    const check = view.slice(view.indexOf('const check = '), view.indexOf('const send = '))
    assert.match(check, /if \(voted === undefined \|\| mine === null\) setOver\(\{ kind: 'vote', rowId \}\)\s*else if \(voted\.rowId !== rowId\) setOver\(\{ kind: 'change', rowId, nickname: mine\.nickname \}\)\s*\}/)
    assert.match(shop, /disabled=\{voted\}/)
  })
  it('変更は確かめの窓を通ってから送る。取り消しも同じ', () => {
    assert.match(view, /<VoteChangeDialog [^\n]*onConfirm=\{\(\) => void send\(over\)\}/)
    assert.match(view, /<VoteCancelDialog [^\n]*onConfirm=\{\(\) => void send\(over\)\}/)
    assert.equal(view.split('voteSharedList(').length - 1, 1)
    assert.doesNotMatch(dialogs, /voteSharedList/)
  })
  it('ニックネームの窓: 欄は切りの関数を通す・検査を通る間だけ押せる・Enter(変換中を除く)でも進む', () => {
    assert.match(sheet, /setValue\(clipSharedListNicknameInput\(next\)\)/)
    assert.match(sheet, /sharedListNicknameSchema\.safeParse\(value\)/)
    assert.match(sheet, /disabled=\{!parsed\.success \|\| busy\}/)
    assert.match(sheet, /event\.nativeEvent\.isComposing \|\| event\.keyCode === 229/)
  })
  it('前に投票したニックネーム: 同じ店なら取り消すだけ・書き直すと元に戻る・店の名前が無い時は名前の無い文', () => {
    assert.match(sheet, /usedAt\?\.rowId !== place\.rowId && \(/)
    assert.match(sheet, /const edit = [\s\S]{0,160}setUsed\(null\)/)
    assert.match(sheet, /usedAt === undefined \|\| usedAt\.name === null\s*\? t\('temp\.usedUnknown'/)
  })
  it('上限: 投票の前の `full` は窓の中の文・投票した時の `limit` は知らせで窓を閉じる(変更と取り消しは上限でも通る)', () => {
    assert.match(sheet, /status\.state === 'full'\) \{\s*setSaid\('full'\)/)
    assert.match(view, /onLimit=\{\(\) => end\('shared-vote-limit', true\)\}/)
  })
  it('失敗の文は 1 文(`vote.failed`)・見られなくなったら `notice.gone`', () => {
    assert.match(sheet, /t\('vote\.failed'\)/)
    assert.match(view, /result\.reason === 'gone'\) end\('shared-gone', false\)/)
    assert.match(view, /onGone=\{\(\) => end\('shared-gone', false\)\}/)
  })
  it('書き込みが通ったら知らせを出して読み直す(投票・変更・取り消し)', () => {
    assert.match(view, /if \(reread\) router\.refresh\(\)/)
    assert.match(view, /end\('shared-voted', true\)/)
    assert.match(view, /end\(next\.kind === 'change' \? 'shared-vote-changed' : 'shared-vote-cancelled', true\)/)
  })
  it('ブラウザに何も書かない(名前は state だけ)。履歴に置くのは、開いた店の行の id だけ。ニックネームをログに出さない', () => {
    for (const code of [view, list, shop, sheet, dialogs]) {
      assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|document\.cookie|supabase|console\./)
    }
    assert.deepEqual([...view.matchAll(/(?:push|replace)State\(([^;\n]*)\)/g)].map((m) => m[1]), [
      "{ [SHOP_STATE]: rowId }, ''",
      // 読み直しで消えた印を、同じ店の行の id で書き直す(Next.js の持つ値は残す)。
      "{ ...window.history.state, [SHOP_STATE]: openId }, ''",
    ])
    assert.match(sheet, /import \{ checkVoteNickname, voteSharedList \} from '\.\/actions'/)
    assert.match(view, /import \{ voteSharedList \} from '\.\/actions'/)
  })
  it('店は、画面に出していた行の id で指す(#388): 位置も店の番号も送らない。読み直しで無くなった店は、選ばれたままにならない', () => {
    assert.match(sheet, /voteSharedList\(\{ token, nickname, action: 'cast', rowId: place\.rowId \}\)/)
    assert.match(view, /\{ token, nickname: next\.nickname, action: 'change', rowId: next\.rowId \}/)
    assert.match(view, /\{ token, nickname: next\.nickname, action: 'cancel' \}/)
    assert.match(view, /const voted = mine === null \? undefined : places\.find\(\(\{ rowId \}\) => rowId === mine\.rowId\)/)
  })
  it('stale(店が、開いた後に外されていた): 失敗の知らせを出して読み直す', () => {
    assert.match(sheet, /result\.reason === 'stale'\) onStale\(\)/)
    assert.match(view, /onStale=\{\(\) => end\('shared-vote-failed', true\)\}/)
  })
  it('share-deps: 投票と変更は shared_list_vote_row に行の id を渡し、取り消しは店を渡さない', () => {
    assert.match(deps, /\.rpc\('shared_list_vote_row', \{[^}]*p_row: rowId,?\s*\}\)/)
    const cancel = deps.match(/\.rpc\('shared_list_vote', \{[^}]*\}\)/)?.[0] ?? ''
    assert.match(cancel, /p_action/)
    assert.doesNotMatch(cancel, /p_position|p_google_place_id|p_row/)
  })
  it('未同意の人は戻り先を置いて /memo へ(「まとめて保存する」)。未ログインは、同じく置いて /login へ', () => {
    const code = strip(read('app/shared-list/import-button.tsx'))
    assert.match(
      code,
      /result\.reason === 'unauthenticated' \|\| result\.reason === 'consent_required'\) \{\s*putPendingSharedListReturn\(sharedListPath\(token\)\)\s*if \(result\.reason === 'unauthenticated'\) router\.push\('\/login'\)\s*else router\.push\(HOME_PATH\)/,
    )
  })
})
