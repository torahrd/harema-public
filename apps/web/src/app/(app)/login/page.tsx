import type { Viewport } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { getLocale } from 'next-intl/server'
import { legalPath, messages, type Locale } from '@harema/shared/i18n'
import { getSessionState } from '@/lib/auth/session'
import { HOME_PATH } from '@/lib/home-path'
import { APP_VERSION } from '@/app/_public/content'
import { BackToTop } from '@/app/_public/back-to-top'
import { LangSwitch } from '@/app/_ui/lang-switch'
import { memoFontClass } from '@/app/memo/fonts'
import '@/app/_shell/entry.css'
import { localeCookieWritable, parseLoginLang } from '@/i18n/locale-cookie'
import { LoginForm } from '@/app/login/login-form'
import { LoginSessionGate } from '@/app/login/login-session-gate'

/** ブラウザのバーの色を、この画面の地にそろえる(トップページと同じ値。仕様 §7)。 */
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
}

/**
 * ログイン画面(spec §6.1)。静的クローム(head の wordmark + ABOUT、foot の版表記 + PRIVACY)を
 * Server Component で組み、中身(見出し / 同意 2 つ / Apple・Google のボタン)を
 * Client の <LoginForm> に委ねる。メールのログインと旧コールバックの `?error=` は撤去した
 * (login-replace)。ボタンの動作とログイン失敗の表示は login-form.tsx(popup → `POST /auth/session`)。
 * hareMa と戻るは / へ(所有者 2026-11-04・login-back)。
 * ログイン済みの人が新しいタブで LP の「ログイン」から来たとき、もう一度ログインさせず最初の画面(`HOME_PATH`)へ送る。
 * 判定は getSessionState()(getVerifiedUser() と同じ判定で、状態も返す・DB の失効まで見る)で行い、cookie の有無だけでは判定しない
 * (cookie だけで送ると、DB で失効した cookie が /memo → /login → /memo の輪を作る)。
 * 未ログイン・失効・確かめられないときは画面を出す。プロフィール未作成は最初の画面のガードが /onboarding へ送る。
 * 状態(`absent`・`ended`・`unknown`)は、「ログアウトされました。」を出してよいかの真偽 1 つ(`eligible`)にだけ使う(認可には使わない)。
 * 出すのは cookie 無しか確定した無効の時だけで、確かめられない時(通信・時間切れ・DB の一時の失敗)は出さない。
 * 合図(ガードと操作が置く sessionStorage の 1 回の合図)があるかは Client の LoginSessionGate が読む(単位 web-session-notice)。
 * 言語の切り替え(`?lang=ja|en`・localeSchema で確かめる)は、この画面の表示言語だけを替える。cookie は書かない(ログイン前の訪問者は、今の改定に同意していない)。
 * 選んだ言語は LoginForm がログインの受付(POST /auth/session)へ渡し、受付が同意の記録に成功した時だけ cookie に書く。
 * next-intl の要求の設定(i18n/request.ts)はクエリを読まないので、選んだ時だけ、この画面の中で辞書と言語を差し替える(NextIntlClientProvider と createTranslator)。
 * 見た目は LP とメモの画面にそろえる(_shell/entry.css)。`entry` が面の根。
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ lang?: string | string[] }> }) {
  const { user, state } = await getSessionState()
  if (user) redirect(HOME_PATH)
  const chosen = parseLoginLang((await searchParams).lang)
  const locale: Locale = chosen ?? ((await getLocale()) as Locale)
  const messagesForLocale = messages[locale]
  const t = createTranslator({ locale, messages: messagesForLocale, namespace: 'web.common' })

  return (
    <NextIntlClientProvider locale={locale} messages={messagesForLocale}>
    <main className={`entry entry-login ${memoFontClass}`} lang={locale}>
        <header className="e-head">
          <Link href="/" className="e-wm">
            hareMa
          </Link>
          <div className="e-nav">
            <Link href="/#about">
              ABOUT
            </Link>
            {/* 言語の切り替え(harema#150 の案 B)。幅 360 未満は CSS が「戻る」の行の右へ下ろす。 */}
            {/* 適用の日時(ポリシーの改定)より前は出さない。サーバの時刻で決める(言語の切り替えは改定で足した機能のため。差分レビュー D-系の処分・適用前は言語切替を出さない)。 */}
            {localeCookieWritable() && <LangSwitch variant="head" />}
          </div>
        </header>

        <LoginForm
          {...(chosen !== null ? { chosenLocale: chosen } : {})}
          back={<BackToTop label={t('backToTop')} />}
        />

        <footer className="e-foot">
          <span>v {APP_VERSION}</span>
          <Link href={legalPath(locale, 'privacy')}>
            PRIVACY
          </Link>
        </footer>
    </main>
    <LoginSessionGate eligible={state === 'absent' || state === 'ended'} />
    </NextIntlClientProvider>
  )
}
