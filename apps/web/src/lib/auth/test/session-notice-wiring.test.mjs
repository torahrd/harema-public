// web のログイン画面の「ログアウトされました。」の知らせ(単位 web-session-notice)の形の検査。
// 部品(.tsx)は node:test では描けないので、ソースの形を文字列で見る(login-page.test.mjs と同じ作り)。
// 出すかどうかの判定(ガードと操作が置く sessionStorage の 1 回の合図・/login のサーバ側の状態)は W-1〜W-5・W-8・W-10 で見る。
// 実際の動き(出る・畳む・外れる・合図の置き方)は build + start の上の E2E(E-1〜E-15)で確かめる。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { en, ja } from '@harema/shared/i18n'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
// コメントを除いたコード部分だけを見る(注釈の語で通らないように)
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const mapToast = stripComments(read('../../../app/map/map-toast.tsx'))
const mapTypes = stripComments(read('../../../app/map/types.ts'))
const notice = stripComments(read('../../../app/login/login-session-notice.tsx'))
const entryCss = stripComments(read('../../../app/_shell/entry.css'))
const loginForm = stripComments(read('../../../app/login/login-form.tsx'))
const mobileCopy = stripComments(read('../../../../../mobile/src/login/login-copy.ts'))
const loginPage = stripComments(read('../../../app/(app)/login/page.tsx'))
const gate = stripComments(read('../../../app/login/login-session-gate.tsx'))
const redirectPart = stripComments(read('../../../app/login/session-ended-redirect.tsx'))
const sessionTs = stripComments(read('../session.ts'))
const coreTs = stripComments(read('../core.ts'))
const noticeCore = stripComments(read('../../session-notice.ts'))
const GUARD_PAGES = ['map', 'saved', 'lists', 'import', 'places/[id]', 'onboarding']
const guardPage = (name) => stripComments(read(`../../../app/(app)/${name}/page.tsx`))

describe('W-6 知らせの文言の鍵と、地図の知らせの器', () => {
  it('LoginSessionNotice は web.login.sessionExpired を読む。MapToast は session-ended を持たない', () => {
    assert.match(notice, /useTranslations\('web\.login'\)/)
    assert.match(notice, /\{t\('sessionExpired'\)\}/)
    assert.doesNotMatch(notice, /MapToast/)
    assert.doesNotMatch(mapTypes, /session-ended|SessionEnded/)
    assert.doesNotMatch(mapToast, /session-ended|sessionExpired/)
  })

  it('地図の知らせの失敗は role=alert・茜の円と「!」(error の有無で決まる)', () => {
    assert.match(mapToast, /role=\{error \? 'alert' : 'status'\}/)
    assert.match(mapToast, /stroke=\{error \? 'var\(--akane-text\)' : 'var\(--accent\)'\}/)
  })

  it('地図の知らせの器の値は変えていない(角・余白・影・動き)', () => {
    for (const fragment of [
      "borderRadius: 'var(--radius-card)'",
      "padding: '11px 18px'",
      "boxShadow: 'var(--shadow-2)'",
      'gap: 9',
      "'opacity var(--dur-slow) var(--ease), transform var(--dur-slow) var(--ease)'",
    ]) {
      assert.ok(mapToast.includes(fragment), fragment)
    }
  })

  it('辞書: ja は「ログアウトされました。」・en は「You were logged out.」(web.login)で、mobile.login には sessionExpired が無い', () => {
    assert.equal(ja.web.login.sessionExpired, 'ログアウトされました。')
    assert.equal(en.web.login.sessionExpired, 'You were logged out.')
    assert.equal('sessionExpired' in (ja.mobile.login ?? {}), false)
    assert.equal('sessionExpired' in (en.mobile.login ?? {}), false)
  })

  it('mobile の login-copy.ts は web.login.sessionExpired を読む(文を二重に持たない)', () => {
    assert.match(mobileCopy, /SESSION_EXPIRED_NOTICE = M\.web\.login\.sessionExpired/)
    assert.doesNotMatch(mobileCopy, /M\.mobile\.login\.sessionExpired/)
  })
})

describe('W-7 LoginSessionNotice の位置・タイマー・言語の包み', () => {
  it('畳み始め 4000ms・畳む尺 240ms', () => {
    assert.match(notice, /setTimeout\(beginDismiss,\s*4000\)/)
    assert.match(notice, /\},\s*240\)/)
  })

  it('位置は頭の行を覆う帯(entry.css の .entry-note。fixed・上と左右 0・重なり 16・高さ 88 と 60・字の左は軸と余白)', () => {
    const [wide, narrow, ...rest] = [...entryCss.matchAll(/^ *\.entry-note \{([^}]*)\}/gm)]
    assert.equal(rest.length, 0)
    for (const decl of [
      'position: fixed',
      'top: 0',
      'left: 0',
      'right: 0',
      'z-index: 16',
      'box-sizing: border-box',
      'height: calc(env(safe-area-inset-top) + 88px)',
      'padding: calc(env(safe-area-inset-top) + 32px) 0 0 calc(max(0px, 100% - 1680px) / 2 + min(100%, 1680px) * 500 / 1440)',
      'background: var(--e-bg)',
      'color: var(--e-fg)',
    ]) {
      assert.ok(wide[1].includes(` ${decl};`), decl)
    }
    assert.ok(narrow.index > entryCss.indexOf('@media (max-width: 1000px)'))
    for (const decl of [
      'height: calc(env(safe-area-inset-top) + 60px)',
      'padding: calc(env(safe-area-inset-top) + 24px) 0 0 calc(min(100%, 560px) * 28 / 393)',
    ]) {
      assert.ok(narrow[1].includes(` ${decl};`), decl)
    }
    // <main> の外で読む地と字の色は、明暗とも :root の側にもある
    const roots = [...entryCss.matchAll(/:root:has\(\.entry\) \{([^}]*)\}/g)].map((m) => m[1])
    assert.equal(roots.length, 2)
    for (const root of roots) assert.match(root, /--e-bg: #\w{6};\s*--e-fg: #\w{6};/)
  })

  it('role="alert" の帯 1 つで描き、押すと畳み始め、畳む間は data-off が付く', () => {
    assert.ok(
      notice.includes(
        '<div lang={locale} role="alert" className={`entry-note ${memoFontClass}`} data-off={visible ? undefined : \'\'} onClick={beginDismiss}>',
      ),
    )
    assert.match(entryCss, /^\.entry-note\[data-off\] \{ opacity: 0; \}/m)
  })

  it('外枠は <div lang={locale}>(?lang= で選んだ言語の属性。locale は useLocale)', () => {
    assert.match(notice, /const locale = useLocale\(\)/)
    assert.match(notice, /<div\s+lang=\{locale\}/)
  })

  it('出すかどうかは props の show で受ける。URL・cookie・sessionStorage・localStorage を読まない', () => {
    assert.match(notice, /export function LoginSessionNotice\(\{ show \}: \{ show: boolean \}\)/)
    for (const forbidden of [/useSearchParams/, /location\b/, /document\.cookie/, /sessionStorage/, /localStorage/]) {
      assert.doesNotMatch(notice, forbidden)
    }
  })

  it('初めの描画は null(mounted が偽の間は何も描かない)', () => {
    assert.match(notice, /useState\(false\)/)
    assert.match(notice, /if \(!mounted\) return null/)
  })
})

describe('W-9 ログインを始めたら知らせを下げる(harema:login-started)', () => {
  it('login-form の onSso が、押せない時の return の後で合図を出す', () => {
    const body = loginForm.slice(loginForm.indexOf('const onSso'))
    const guard = body.indexOf('if (!consented || busy) return')
    const dispatch = body.indexOf("window.dispatchEvent(new Event('harema:login-started'))")
    const login = body.indexOf('loginWithSso(')
    assert.ok(guard >= 0, '押せない時の return が無い')
    assert.ok(dispatch > guard, '合図が return の前にある、または無い')
    assert.ok(login > dispatch, '合図が loginWithSso の呼び出しの後にある(popup の前に出す)')
  })

  it('LoginSessionNotice が合図を受けて外す(addEventListener と、外す時の removeEventListener)', () => {
    assert.match(notice, /addEventListener\('harema:login-started', onLoginStarted\)/)
    assert.match(notice, /removeEventListener\('harema:login-started', onLoginStarted\)/)
  })

  it('合図で受けた時は、畳む尺を置かずにその場で外す(mounted を偽にする)', () => {
    const handler = notice.slice(notice.indexOf('const onLoginStarted'), notice.indexOf("addEventListener('harema:login-started'"))
    assert.match(handler, /setMounted\(false\)/)
    assert.doesNotMatch(handler, /setTimeout/)
  })
})

describe('ログインの後の移り方(harema#454)', () => {
  it('頁ごと移る。頁の中の移動だと、同じタブに残った前の人の画面が「戻る」で出る', () => {
    assert.equal(loginForm.match(/window\.location\.replace\(outcome\.next\)/g)?.length, 1)
    assert.doesNotMatch(loginForm, /\brouter\.|useRouter/)
  })
})

describe('W-1 /login のサーバ側が状態を渡す', () => {
  it('getSessionState() の user で redirect(HOME_PATH)。eligible は absent か ended の時だけ真(unknown を含めない)', () => {
    assert.match(loginPage, /const\s*\{\s*user,\s*state\s*\}\s*=\s*await\s+getSessionState\(\)/)
    assert.match(loginPage, /if\s*\(\s*user\s*\)\s*redirect\(HOME_PATH\)/)
    assert.match(loginPage, /<LoginSessionGate eligible=\{state === 'absent' \|\| state === 'ended'\} \/>/)
  })

  it('cookies()・next/headers を読まず、searchParams は lang だけ。LoginSessionGate は NextIntlClientProvider の中・<main> の外', () => {
    assert.doesNotMatch(loginPage, /cookies\s*\(/)
    assert.doesNotMatch(loginPage, /next\/headers/)
    assert.deepEqual([...loginPage.matchAll(/searchParams\)\.(\w+)/g)].map((m) => m[1]), ['lang'])
    const provider = loginPage.slice(loginPage.indexOf('<NextIntlClientProvider'), loginPage.indexOf('</NextIntlClientProvider>'))
    assert.ok(provider.indexOf('</main>') >= 0 && provider.indexOf('<LoginSessionGate') > provider.indexOf('</main>'))
  })
})

describe('W-2 LoginSessionGate(合図を読む Client 部品)', () => {
  it('takeSessionNotice() を呼び、show は eligible と合図の両方。初めの描画は偽(signaled の初期値)', () => {
    assert.match(gate, /takeSessionNotice\(\)/)
    assert.match(gate, /<LoginSessionNotice show=\{eligible && signaled\} \/>/)
    assert.match(gate, /useState\(false\)/)
  })

  it('eligible が偽でも合図は読んで消す(take は eligible の条件の外)。StrictMode の 2 回目で値を失わない ref', () => {
    const effect = gate.slice(gate.indexOf('useEffect('))
    assert.match(effect, /taken\.current \?\?= \{ value: takeSessionNotice\(\) \}/)
    assert.doesNotMatch(effect.slice(0, effect.indexOf('takeSessionNotice')), /eligible/)
  })

  it('URL・cookie・localStorage を読まない', () => {
    for (const forbidden of [/useSearchParams/, /location\b/, /document\.cookie/, /localStorage/]) {
      assert.doesNotMatch(gate, forbidden)
    }
  })
})

describe('W-3 ガード 6 ページと SessionEndedRedirect', () => {
  for (const name of GUARD_PAGES) {
    it(`${name}/page.tsx: redirect('/login') が無く、if (!user) return <SessionEndedRedirect /> が createUserSupabase() より前`, () => {
      const src = guardPage(name)
      assert.doesNotMatch(src, /redirect\('\/login'\)/)
      const ret = src.indexOf('if (!user) return <SessionEndedRedirect />')
      const db = src.indexOf('await createUserSupabase()')
      assert.ok(ret >= 0, '返す行が無い')
      assert.ok(db > ret, 'createUserSupabase() が先にある')
      assert.match(src, /import \{ SessionEndedRedirect \} from '@\/app\/login\/session-ended-redirect'/)
    })
  }

  it('部品: sessionNoticeHeld() が真なら印も移動も出さない(return が先)。偽なら leaveToLogin()(移り方は session-ended.test.mjs)', () => {
    assert.match(redirectPart, /useEffect\(\(\) => \{\s*if \(sessionNoticeHeld\(\)\) return\s*leaveToLogin\(\)\s*\}, \[\]\)/)
    assert.match(redirectPart, /import \{ leaveToLogin \} from '@\/lib\/session-ended'/)
    // 自分では印を置かず、移らない。頁の中の移動は使わない(前の人の画面がブラウザの「戻る」で出る・harema#484)
    assert.doesNotMatch(redirectPart, /markSessionNotice|\brouter\b|useRouter|next\/navigation/)
  })

  it('部品は data-session-ended の目印(hidden)を描く。location・localStorage・document.cookie・入力から作る行き先が無い', () => {
    assert.match(redirectPart, /<div hidden data-session-ended="" \/>/)
    for (const forbidden of [/localStorage/, /document\.cookie/, /useSearchParams/, /location\b/]) {
      assert.doesNotMatch(redirectPart, forbidden)
    }
  })
})

describe('W-3 device-check は目印(data-session-ended)で /login に着くのを待つ', () => {
  for (const file of ['run.ts', 'session.ts', 'wp10.spec.ts']) {
    it(`tools/device-check/src/${file}`, () => {
      const src = stripComments(readFileSync(new URL(`../../../../../../tools/device-check/src/${file}`, import.meta.url), 'utf8'))
      assert.match(src, /locator\('\[data-session-ended\]'\)\.count\(\)\) > 0/)
      assert.match(src, /waitForURL\(\(url\) => url\.pathname === '\/login'/)
    })
  }
})

const ACTION_FILES = [
  ['import/import-screen.tsx', 1],
  ['onboarding/onboarding-form.tsx', 2],
  ['saved/saved-list-screen.tsx', 4],
  // 一時リスト(temp-list-unsaved): 保存のシートの「一時リストに入れる」(入れる操作の未ログイン)を足した。
  ['map/save-sheet.tsx', 5],
  ['lists/list-editor-sheet.tsx', 3],
  // 一時リスト(share-link 単位): 作るシート・詳細の画面(店・期限・削除の 4 つの操作は toLogin() 1 つに集めてある)。
  ['lists/shared/create-sheet.tsx', 1],
  ['lists/shared/shared-detail-screen.tsx', 1],
  ['account/username-dialog.tsx', 1],
  ['account/display-settings-dialog.tsx', 1],
  ['account/withdraw-dialog.tsx', 1],
  ['memo/settings/memo-list-editor.tsx', 1],
  ['memo/shop/memo-shop.tsx', 1],
  // 書く行・候補の検索・保存の前の詳細は、`useToLogin()` 1 つに集めてある。
  ['memo/write/use-memo-save.ts', 1],
]

describe('W-4 操作 23 か所は leaveToLogin() で /login へ移る', () => {
  // 印を置く・前の画面を隠す・頁ごと移る、は関数の側(`lib/test/session-ended.test.mjs`)。各所で別の移り方をしない(harema#484)。
  for (const [file, count] of ACTION_FILES) {
    it(`${file}: leaveToLogin() ${count} 件。自分で印を置かず、/login へも移らない`, () => {
      const src = stripComments(read(`../../../app/${file}`))
      assert.equal([...src.matchAll(/\bleaveToLogin\(\)/g)].length, count)
      assert.match(src, /import \{ leaveToLogin(?:, leaveToTop)? \} from '@\/lib\/session-ended'/)
      assert.doesNotMatch(src, /markSessionNotice|location\.replace\(|['"`]\/login['"`]/)
    })
  }

  it('/login へ移るコードは、関数と、公開の共有リストの保存のボタンだけ', () => {
    const root = fileURLToPath(new URL('../../../', import.meta.url))
    const movers = readdirSync(root, { recursive: true })
      .filter((name) => /\.tsx?$/.test(name))
      .filter((name) => /(?:\.(?:replace|push|assign)|\bleaveTo)\(\s*['"`]\/login/.test(stripComments(readFileSync(join(root, name), 'utf8'))))
    assert.deepEqual(movers.sort(), [
      // ログインしていない人も見る公開の画面。「戻る」で戻れてよいので、頁の中で移る。
      'app/shared-list/import-button.tsx',
      'lib/session-ended.ts',
    ])
  })

  it('合計 23 か所', () => {
    assert.equal(ACTION_FILES.reduce((n, [, c]) => n + c, 0), 23)
  })
})

describe('W-5 中止・ログアウト・退会は合図を置かない', () => {
  const onboarding = stripComments(read('../../../app/onboarding/onboarding-form.tsx'))
  const onAbort = onboarding.slice(onboarding.indexOf('const onAbort'))

  it('onAbort: holdSessionNotice() が abortOnboarding() より前。ok の枝に leaveToLogin( が無い', () => {
    const hold = onAbort.indexOf('holdSessionNotice()')
    const call = onAbort.indexOf('abortOnboarding()')
    assert.ok(hold >= 0 && call > hold)
    const okBranch = onAbort.slice(onAbort.indexOf('if (result.ok) {'), onAbort.indexOf('}', onAbort.indexOf('if (result.ok) {')))
    assert.doesNotMatch(okBranch, /leaveToLogin\(|markSessionNotice\(|releaseSessionNotice\(/)
    assert.match(okBranch, /router\.replace\('\/'\)/)
  })

  it('onAbort: ok 以外の枝と例外の枝の頭で releaseSessionNotice()。unauthenticated は外してから leaveToLogin()', () => {
    const afterOk = onAbort.slice(onAbort.indexOf("if (result.reason === 'unauthenticated')") - 60)
    assert.match(onAbort, /\}\s*releaseSessionNotice\(\)\s*if \(result\.reason === 'unauthenticated'\)/)
    assert.match(afterOk, /releaseSessionNotice\(\)/)
    assert.match(onAbort, /catch \{\s*releaseSessionNotice\(\)\s*setAbortFailed\(true\)/)
    assert.match(onAbort, /releaseSessionNotice\(\)\s*if \(result\.reason === 'unauthenticated'\) \{\s*leaveToLogin\(\)/)
  })

  it('onRegister(登録の送信)は holdSessionNotice() を呼ばない(送信の無効は合図を置く)', () => {
    const reg = onboarding.slice(onboarding.indexOf('const onRegister'), onboarding.indexOf('const onAbort'))
    assert.doesNotMatch(reg, /holdSessionNotice/)
    assert.match(reg, /leaveToLogin\(\)/)
  })

  it('drawer.tsx・use-logout.ts(ログアウト)と consent-notice-dialog.tsx は合図を置かない(session-ended から使うのは leaveToTop だけ)', () => {
    for (const file of ['account/drawer.tsx', 'account/use-logout.ts', 'map/consent-notice-dialog.tsx']) {
      const src = stripComments(read(`../../../app/${file}`)).replace("import { leaveToTop } from '@/lib/session-ended'", '')
      assert.doesNotMatch(src, /session-notice|session-ended|leaveToLogin|markSessionNotice/, file)
    }
  })

  it('withdraw-dialog.tsx の done の枝に leaveToLogin( が無い(LP の合図だけ)', () => {
    const src = stripComments(read('../../../app/account/withdraw-dialog.tsx'))
    const done = src.slice(src.indexOf("outcome.kind === 'done'"), src.indexOf("outcome.kind === 'unauthenticated'"))
    assert.doesNotMatch(done, /leaveToLogin\(|markSessionNotice\(/)
    assert.match(done, /markLpNotice\('withdraw'\)/)
  })
})

describe('W-8 認可の経路は変わらない', () => {
  it('getVerifiedUser() は getSessionState() の user を返すだけ。getSessionState() は resolveSessionState に同じ依存を渡す', () => {
    assert.match(sessionTs, /export async function getVerifiedUser\(\): Promise<VerifiedUser \| null> \{\s*return \(await getSessionState\(\)\)\.user\s*\}/)
    assert.match(sessionTs, /export async function getSessionState\(\): Promise<SessionStateResult>/)
    assert.match(sessionTs, /resolveSessionState\(store\.get\(SESSION_COOKIE_NAME\)\?\.value, \{/)
  })

  it('core.ts: resolveVerifiedUser は resolveSessionState の user だけ。clearCookie() を呼ぶ枝は 2 つだけ(開けない・rejected か session_invalid)', () => {
    assert.match(coreTs, /return \(await resolveSessionState\(raw, deps\)\)\.user/)
    const body = coreTs.slice(coreTs.indexOf('export async function resolveSessionState'), coreTs.indexOf('export async function resolveVerifiedUser'))
    assert.equal([...body.matchAll(/deps\.clearCookie\(\)/g)].length, 2)
    assert.match(body, /result\.reason === 'rejected' \|\| result\.reason === 'session_invalid'/)
  })

  it('状態(state)を使うのは /login だけ(ほかの server のファイルは getSessionState を呼ばない)', () => {
    // app 以下で getSessionState を import する物は /login の page だけ
    const users = []
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name === 'test') continue
          walk(full)
        } else if (/\.(ts|tsx)$/.test(entry.name) && /getSessionState/.test(stripComments(readFileSync(full, 'utf8')))) {
          users.push(full.replace(root, ''))
        }
      }
    }
    const root = fileURLToPath(new URL('../../../', import.meta.url))
    walk(root)
    assert.deepEqual(users.sort(), ['app/(app)/login/page.tsx', 'lib/auth/session.ts'])
  })

  it('合図の核: 保存領域に触るのは markSessionNotice・takeSessionNotice の 2 つだけ', () => {
    const lines = noticeCore.split('\n').filter((l) => /getStorage\(\)|sessionStorage|localStorage/.test(l))
    assert.ok(lines.every((l) => /getStorage\(\)|window\.sessionStorage/.test(l)))
    assert.doesNotMatch(noticeCore, /localStorage|document\.cookie/)
    const fnWithStorage = [...noticeCore.matchAll(/export function (\w+)[\s\S]*?\n\}\n/g)]
      .filter((m) => /getStorage\(\)/.test(m[0]))
      .map((m) => m[1])
    assert.deepEqual(fnWithStorage, ['markSessionNotice', 'takeSessionNotice'])
  })
})

describe('W-10 検索よけ', () => {
  for (const name of GUARD_PAGES) {
    it(`${name}/page.tsx に robots: { index: false } の metadata がある`, () => {
      assert.match(guardPage(name), /export const metadata: Metadata = \{ robots: \{ index: false \} \}/)
    })
  }

  it('/login と公開ページ(LP・規約)には付けない', () => {
    assert.doesNotMatch(loginPage, /robots/)
  })
})
